// Escrituras de Muela (servidor): PROPONER → (usuario) CONFIRMAR → EJECUTAR → VERIFICAR.
//  - Proponer resuelve nombres → ids, chequea permisos, valida el horario y guarda la propuesta en muela_acciones.
//  - Confirmar ejecuta lo GUARDADO (nunca vuelve a preguntarle al modelo), revalida permisos y horario,
//    y VERIFICA en la base antes de decir "listo" (las actions viejas no verifican filas afectadas).
//  - Administración usa las server actions de siempre (crearTurno / moverTurno / cambiarEstadoTurno).
//    Un profesional (con el interruptor del consultorio activo) usa turnos-profesional.ts, acotado a SUS
//    pacientes y SU agenda.
// Diseño: docs/superpowers/specs/2026-12-09-muela-asistente-voz-design.md
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import type { ActorConTenant } from '@/lib/auth/actor'
import { crearTurno, moverTurno, cambiarEstadoTurno } from '@/lib/actions/turnos'
import { getProfesionales } from '@/lib/supabase/queries'
import { avisoFueraDeHorario, type HorarioDia } from './horario-core'
import { horaAR } from './lecturas-core'
import { diaSemanaES, resumenPropuesta, type NombreTool } from './muela-core'
import { permisoEscritura, type Permiso, type TipoEscritura } from './permisos-core'
import { aRango, rangoTurno, validarSlot } from './slot-core'
import { resolverPaciente, resolverProfesionalOpcional, resolverProfesionalParaAgendar, resolverTratamiento, etiquetaProf } from './resolvedores'
import { cancelarTurnoComoProfesional, crearTurnoComoProfesional, moverTurnoComoProfesional } from './turnos-profesional'
import type { RespuestaMuela } from './tipos'

export interface TenantMuela {
    agenda_sillon_compartido?: boolean | null
    receso_desde?: string | null
    receso_hasta?: string | null
    muela_profesionales_agendan?: boolean | null
    muela_tope_diario?: number | null
    horarios?: HorarioDia[] | null
}

export interface ContextoMuela {
    actor: ActorConTenant
    hoy: string
    tenant: TenantMuela
}

const ESTADOS_QUE_OCUPAN = ['PENDIENTE', 'CONFIRMADO', 'EN_SALA']
const ESTADOS_ACTIVOS = ['PENDIENTE', 'CONFIRMADO']

const fmtFecha = (f: string) => `${diaSemanaES(f)} ${f.slice(8)}/${f.slice(5, 7)}`
const fmtTurno = (iso: string) => {
    const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date(iso))
    return `${fmtFecha(f)} a las ${horaAR(iso)}`
}
const texto = (t: string): RespuestaMuela => ({ tipo: 'texto', texto: t })
const preguntaTurno = (t: string): RespuestaMuela => ({ tipo: 'pregunta', texto: t, faltante: 'turno' })

function permiso(ctx: ContextoMuela, tipo: TipoEscritura, extra: { pacienteProfesionalId?: string | null; turnoProfesionalId?: string | null } = {}): Permiso {
    return permisoEscritura({
        rol: ctx.actor.rol,
        esSuperadmin: ctx.actor.esSuperadmin,
        flagProfesionales: ctx.tenant.muela_profesionales_agendan === true,
        profesionalId: ctx.actor.profesionalId,
        tipo,
        ...extra,
    })
}

async function turnosQueOcupan(tenantId: string, fecha: string, excluirId?: string) {
    const admin = createAdminClient()
    const { data, error } = await admin
        .from('turnos')
        .select('id, profesional_id, fecha_inicio, fecha_fin')
        .eq('tenant_id', tenantId)
        .in('estado', ESTADOS_QUE_OCUPAN)
        .gte('fecha_fin', new Date(`${fecha}T00:00:00-03:00`).toISOString())
        .lte('fecha_inicio', new Date(`${fecha}T23:59:59-03:00`).toISOString())
    if (error) throw new Error(`No pude leer la agenda: ${error.message}`)
    return (data ?? []).filter((t: any) => t.id !== excluirId).map(aRango)
}

async function turnosDelPaciente(tenantId: string, pacienteId: string, desdeIso: string, hastaIso?: string) {
    const admin = createAdminClient()
    let q = admin
        .from('turnos')
        .select('id, profesional_id, fecha_inicio, fecha_fin, estado')
        .eq('tenant_id', tenantId)
        .eq('paciente_id', pacienteId)
        .in('estado', ESTADOS_ACTIVOS)
        .gte('fecha_inicio', desdeIso)
        .order('fecha_inicio')
        .limit(10)
    if (hastaIso) q = q.lte('fecha_inicio', hastaIso)
    const { data, error } = await q
    if (error) throw new Error(`No pude leer los turnos: ${error.message}`)
    return data ?? []
}

/** Si dijeron la hora del turno ("el de las 10"), se queda con los que empiezan a esa hora. */
const filtrarPorHora = <T extends { fecha_inicio: string }>(turnos: T[], hora?: string) => (hora ? turnos.filter((t) => horaAR(t.fecha_inicio) === hora) : turnos)

async function profesionalDelPaciente(tenantId: string, pacienteId: string): Promise<string | null> {
    const admin = createAdminClient()
    const { data } = await admin.from('pacientes').select('profesional_id').eq('id', pacienteId).eq('tenant_id', tenantId).maybeSingle()
    return data?.profesional_id ?? null
}

/** Guarda la propuesta (descarta cualquier otra pendiente del usuario: una sola a la vez). */
async function guardarPropuesta(ctx: ContextoMuela, tipo: NombreTool, args: Record<string, unknown>, resumen: string): Promise<RespuestaMuela> {
    const supabase = await createClient()
    await supabase.from('muela_acciones').update({ estado: 'CANCELADA' }).eq('usuario_id', ctx.actor.userId).eq('estado', 'PROPUESTA')
    const { data, error } = await supabase
        .from('muela_acciones')
        .insert({ tenant_id: ctx.actor.tenantId, usuario_id: ctx.actor.userId, tipo, args, resumen })
        .select('id, expira_at')
        .single()
    if (error || !data?.id) {
        console.error('[muela] no se pudo guardar la propuesta:', error?.message)
        return { tipo: 'error', texto: 'No pude preparar la propuesta. Probá de nuevo.' }
    }
    return { tipo: 'propuesta', texto: `${resumen} ¿Confirmo?`, accionId: data.id, venceEn: data.expira_at }
}

export async function proponerEscritura(nombre: NombreTool, a: Record<string, string>, ctx: ContextoMuela): Promise<RespuestaMuela> {
    const tipo = nombre as TipoEscritura
    const base = permiso(ctx, tipo)
    if (!base.ok) return texto(base.motivo)
    const modoProfesional = base.modo === 'profesional'

    const sillon = ctx.tenant.agenda_sillon_compartido === true
    const receso = { desde: ctx.tenant.receso_desde, hasta: ctx.tenant.receso_hasta }
    const ahoraMs = Date.now()

    if (nombre === 'agendar_turno') {
        const pac = await resolverPaciente(a.paciente)
        if (pac.tipo === 'pregunta') return pac
        if (modoProfesional) {
            const dePaciente = await profesionalDelPaciente(ctx.actor.tenantId, pac.id)
            const p = permiso(ctx, tipo, { pacienteProfesionalId: dePaciente })
            if (!p.ok) return texto(p.motivo)
        }
        const trat = await resolverTratamiento(a.tratamiento)
        if (trat.tipo === 'pregunta') return trat

        let prof
        if (modoProfesional) {
            // Un profesional solo agenda en SU agenda; si nombra a otro, se lo decimos en vez de cambiarlo en silencio.
            const propio = (await getProfesionales(true)).find((p: any) => p.id === ctx.actor.profesionalId)
            if (!propio) return texto('Tu profesional no está activo, así que no puedo agendar.')
            if (a.profesional) {
                const dicho = await resolverProfesionalOpcional(a.profesional)
                if (dicho.tipo === 'ok' && dicho.id !== propio.id) return texto('Solo podés agendar en tu propia agenda.')
            }
            prof = { id: propio.id as string, nombre: etiquetaProf(propio), item: propio }
        } else {
            const r = await resolverProfesionalParaAgendar(a.profesional)
            if (r.tipo === 'pregunta') return r
            prof = r
        }

        const r = rangoTurno(a.fecha, a.hora, trat.item.duracion_minutos)
        const motivo = validarSlot({
            fecha: a.fecha, inicioMs: r.inicioMs, finMs: r.finMs, profesionalId: prof.id, sillonCompartido: sillon, receso, ahoraMs,
            turnosExistentes: await turnosQueOcupan(ctx.actor.tenantId, a.fecha),
        })
        if (motivo) return texto(`No puedo agendarlo: ${motivo}`)

        const aviso = avisoFueraDeHorario(ctx.tenant.horarios, prof.item, prof.nombre, a.fecha, r.inicioMs, r.finMs)
        const resumen = resumenPropuesta('agendar_turno', { paciente: pac.nombre, fecha: a.fecha, hora: a.hora, tratamiento: trat.nombre, profesional: prof.nombre }) + (aviso ? ` Ojo: ${aviso}` : '')
        return guardarPropuesta(ctx, 'agendar_turno', {
            paciente_id: pac.id, profesional_id: prof.id, tipo_tratamiento_id: trat.id,
            fecha: a.fecha, fecha_inicio: r.inicio, fecha_fin: r.fin,
        }, resumen)
    }

    // reprogramar / cancelar: hay que encontrar el turno existente del paciente.
    const pac = await resolverPaciente(a.paciente)
    if (pac.tipo === 'pregunta') return pac

    if (nombre === 'cancelar_turno') {
        const delDia = await turnosDelPaciente(ctx.actor.tenantId, pac.id, new Date(`${a.fecha}T00:00:00-03:00`).toISOString(), new Date(`${a.fecha}T23:59:59-03:00`).toISOString())
        const turnos = filtrarPorHora(delDia, a.hora)
        if (turnos.length === 0) {
            return a.hora && delDia.length
                ? preguntaTurno(`${pac.nombre} no tiene un turno a las ${a.hora} el ${fmtFecha(a.fecha)} (tiene a las ${delDia.map((t: any) => horaAR(t.fecha_inicio)).join(', ')}). ¿A qué hora es?`)
                : texto(`No encontré un turno activo de ${pac.nombre} el ${fmtFecha(a.fecha)}.`)
        }
        if (turnos.length > 1) {
            const horas = turnos.map((t: any) => horaAR(t.fecha_inicio))
            return preguntaTurno(`${pac.nombre} tiene ${turnos.length} turnos ese día (${horas.join(', ')}). ¿A qué hora es el que querés cancelar?`)
        }
        const t = turnos[0]
        const p = permiso(ctx, tipo, { turnoProfesionalId: t.profesional_id ?? null })
        if (!p.ok) return texto(p.motivo)
        return guardarPropuesta(ctx, 'cancelar_turno', { turno_id: t.id, paciente_id: pac.id }, `Cancelo el turno de ${pac.nombre} del ${fmtTurno(t.fecha_inicio)}.`)
    }

    // reprogramar_turno
    const desde = a.fecha_actual ? new Date(`${a.fecha_actual}T00:00:00-03:00`).toISOString() : new Date(ahoraMs).toISOString()
    const hasta = a.fecha_actual ? new Date(`${a.fecha_actual}T23:59:59-03:00`).toISOString() : undefined
    const candidatos = await turnosDelPaciente(ctx.actor.tenantId, pac.id, desde, hasta)
    const turnos = filtrarPorHora(candidatos, a.hora_actual)
    if (turnos.length === 0) {
        return texto(`No encontré un turno próximo de ${pac.nombre}${a.fecha_actual ? ` el ${fmtFecha(a.fecha_actual)}` : ''}${a.hora_actual ? ` a las ${a.hora_actual}` : ''}.`)
    }
    if (turnos.length > 1) {
        return preguntaTurno(`${pac.nombre} tiene ${turnos.length} turnos próximos (${turnos.slice(0, 4).map((t: any) => fmtTurno(t.fecha_inicio)).join('; ')}). ¿De qué día y hora es el que querés mover?`)
    }
    const t = turnos[0]
    const p = permiso(ctx, tipo, { turnoProfesionalId: t.profesional_id ?? null })
    if (!p.ok) return texto(p.motivo)

    const duracionMin = Math.max(1, Math.round((new Date(t.fecha_fin).getTime() - new Date(t.fecha_inicio).getTime()) / 60_000))
    const r = rangoTurno(a.fecha, a.hora, duracionMin)
    const motivo = validarSlot({
        fecha: a.fecha, inicioMs: r.inicioMs, finMs: r.finMs, profesionalId: t.profesional_id ?? '', sillonCompartido: sillon, receso, ahoraMs,
        turnosExistentes: await turnosQueOcupan(ctx.actor.tenantId, a.fecha, t.id),
    })
    if (motivo) return texto(`No puedo moverlo: ${motivo}`)

    const profDelTurno = (await getProfesionales(true)).find((x: any) => x.id === t.profesional_id)
    const aviso = profDelTurno ? avisoFueraDeHorario(ctx.tenant.horarios, profDelTurno, etiquetaProf(profDelTurno), a.fecha, r.inicioMs, r.finMs) : null
    const resumen = `Muevo el turno de ${pac.nombre} del ${fmtTurno(t.fecha_inicio)} al ${fmtFecha(a.fecha)} a las ${a.hora}.${aviso ? ` Ojo: ${aviso}` : ''}`
    return guardarPropuesta(ctx, 'reprogramar_turno', { turno_id: t.id, paciente_id: pac.id, profesional_id: t.profesional_id, fecha: a.fecha, fecha_inicio: r.inicio, fecha_fin: r.fin }, resumen)
}

/** Propuesta vigente del usuario (la más reciente, no vencida). */
export async function propuestaPendiente(actor: ActorConTenant): Promise<{ id: string; resumen: string; tipo: string } | null> {
    const supabase = await createClient()
    const { data } = await supabase
        .from('muela_acciones')
        .select('id, resumen, tipo')
        .eq('usuario_id', actor.userId)
        .eq('estado', 'PROPUESTA')
        .gt('expira_at', new Date().toISOString())
        .order('created_at', { ascending: false })
        .limit(1)
    return data?.[0] ?? null
}

export async function cancelarAccion(accionId: string, actor: ActorConTenant): Promise<RespuestaMuela> {
    const supabase = await createClient()
    const { data, error } = await supabase
        .from('muela_acciones')
        .update({ estado: 'CANCELADA' })
        .eq('id', accionId)
        .eq('usuario_id', actor.userId)
        .eq('estado', 'PROPUESTA')
        .select('id')
    if (error) return { tipo: 'error', texto: 'No pude descartar la propuesta.' }
    if (!data?.length) return texto('Esa propuesta ya no estaba pendiente.')
    return texto('Listo, no hice ningún cambio.')
}

export async function confirmarAccion(accionId: string, ctx: ContextoMuela): Promise<RespuestaMuela> {
    const supabase = await createClient()
    const { data: accion } = await supabase
        .from('muela_acciones')
        .select('id, tipo, args, resumen, estado, expira_at')
        .eq('id', accionId)
        .eq('usuario_id', ctx.actor.userId)
        .maybeSingle()
    if (!accion) return texto('No encontré esa propuesta.')
    if (accion.estado !== 'PROPUESTA') return texto(accion.estado === 'EJECUTADA' ? 'Eso ya estaba hecho.' : 'Esa propuesta ya no está vigente.')
    if (new Date(accion.expira_at).getTime() < Date.now()) {
        await supabase.from('muela_acciones').update({ estado: 'EXPIRADA' }).eq('id', accion.id).eq('estado', 'PROPUESTA').select('id')
        return texto('Esa propuesta venció. Pedímelo de nuevo.')
    }

    // Los permisos se revalidan al confirmar: el interruptor del consultorio o el rol pudieron cambiar.
    const perm = permiso(ctx, accion.tipo as TipoEscritura)
    if (!perm.ok) return texto(perm.motivo)
    const esProfesional = perm.modo === 'profesional'

    // Se "reclama" la propuesta con una actualización condicional: si dos confirmaciones llegan a la vez, solo una gana.
    const { data: reclamo } = await supabase
        .from('muela_acciones')
        .update({ estado: 'EJECUTADA' })
        .eq('id', accion.id)
        .eq('usuario_id', ctx.actor.userId)
        .eq('estado', 'PROPUESTA')
        .select('id')
    if (!reclamo?.length) return texto('Eso ya se estaba procesando.')

    const fallar = async (t: string): Promise<RespuestaMuela> => {
        await supabase.from('muela_acciones').update({ estado: 'CANCELADA', resultado: { error: t } }).eq('id', accion.id).select('id')
        return { tipo: 'error', texto: t }
    }
    const registrarOk = async (turnoId: string) => {
        await supabase.from('muela_acciones').update({ resultado: { ok: true, turno_id: turnoId, por: esProfesional ? 'profesional' : 'admin' } }).eq('id', accion.id).select('id')
    }

    try {
        const a = accion.args as Record<string, any>
        const sillon = ctx.tenant.agenda_sillon_compartido === true
        const receso = { desde: ctx.tenant.receso_desde, hasta: ctx.tenant.receso_hasta }
        const admin = createAdminClient()
        const { actor, tenant } = ctx

        if (accion.tipo === 'agendar_turno') {
            // Revalidar: alguien pudo tomar el horario entre la propuesta y el "sí".
            const motivo = validarSlot({
                fecha: a.fecha, inicioMs: new Date(a.fecha_inicio).getTime(), finMs: new Date(a.fecha_fin).getTime(),
                profesionalId: a.profesional_id, sillonCompartido: sillon, receso, ahoraMs: Date.now(),
                turnosExistentes: await turnosQueOcupan(actor.tenantId, a.fecha),
            })
            if (motivo) return fallar(`Ya no se puede agendar: ${motivo}`)

            const form = { paciente_id: a.paciente_id, profesional_id: a.profesional_id, tipo_tratamiento_id: a.tipo_tratamiento_id, fecha_inicio: a.fecha_inicio, fecha_fin: a.fecha_fin }
            let turnoId: string | undefined
            if (esProfesional) {
                const r = await crearTurnoComoProfesional(actor, tenant, form)
                if (!r.ok) return fallar(`No pude agendarlo: ${r.error}`)
                turnoId = r.turnoId
            } else {
                const r = await crearTurno(form)
                if ('error' in r && r.error) return fallar(`No pude agendarlo: ${r.error}`)
                turnoId = (r as any).data?.id as string | undefined
            }
            if (!turnoId) return fallar('No pude confirmar que el turno quedó agendado.')
            const { data: verif } = await admin.from('turnos').select('id').eq('id', turnoId).eq('tenant_id', actor.tenantId).maybeSingle()
            if (!verif) return fallar('No pude confirmar que el turno quedó agendado.')
            await registrarOk(turnoId)
            return { tipo: 'ejecutado', texto: 'Listo, el turno quedó agendado.', destino: { tipo: 'agenda', fecha: a.fecha }, resaltarHora: horaAR(a.fecha_inicio) }
        }

        if (accion.tipo === 'reprogramar_turno') {
            const motivo = validarSlot({
                fecha: a.fecha, inicioMs: new Date(a.fecha_inicio).getTime(), finMs: new Date(a.fecha_fin).getTime(),
                profesionalId: a.profesional_id ?? '', sillonCompartido: sillon, receso, ahoraMs: Date.now(),
                turnosExistentes: await turnosQueOcupan(actor.tenantId, a.fecha, a.turno_id),
            })
            if (motivo) return fallar(`Ya no se puede mover: ${motivo}`)
            if (esProfesional) {
                const r = await moverTurnoComoProfesional(actor, tenant, a.turno_id, a.fecha_inicio, a.fecha_fin)
                if (!r.ok) return fallar(`No pude moverlo: ${r.error}`)
            } else {
                const r = await moverTurno(a.turno_id, a.fecha_inicio, a.fecha_fin)
                if ('error' in r && r.error) return fallar(`No pude moverlo: ${r.error}`)
            }
            const { data: verif } = await admin.from('turnos').select('fecha_inicio').eq('id', a.turno_id).eq('tenant_id', actor.tenantId).maybeSingle()
            if (!verif || new Date(verif.fecha_inicio).getTime() !== new Date(a.fecha_inicio).getTime()) return fallar('No pude confirmar que el turno se movió.')
            await registrarOk(a.turno_id)
            return { tipo: 'ejecutado', texto: 'Listo, el turno quedó movido.', destino: { tipo: 'agenda', fecha: a.fecha }, resaltarHora: horaAR(a.fecha_inicio) }
        }

        if (accion.tipo === 'cancelar_turno') {
            if (esProfesional) {
                const r = await cancelarTurnoComoProfesional(actor, tenant, a.turno_id)
                if (!r.ok) return fallar(`No pude cancelarlo: ${r.error}`)
            } else {
                const r = await cambiarEstadoTurno(a.turno_id, 'CANCELADO')
                if ('error' in r && r.error) return fallar(`No pude cancelarlo: ${r.error}`)
            }
            const { data: verif } = await admin.from('turnos').select('estado').eq('id', a.turno_id).eq('tenant_id', actor.tenantId).maybeSingle()
            if (verif?.estado !== 'CANCELADO') return fallar('No pude confirmar que el turno se canceló.')
            await registrarOk(a.turno_id)
            return { tipo: 'ejecutado', texto: 'Listo, el turno quedó cancelado.' }
        }

        return fallar('No sé ejecutar esa acción.')
    } catch (e: any) {
        console.error('[muela] error ejecutando acción:', e)
        return fallar('Tuve un problema ejecutándolo. Revisá la agenda antes de repetirlo.')
    }
}
