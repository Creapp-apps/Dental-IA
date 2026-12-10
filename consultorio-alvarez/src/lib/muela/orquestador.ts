// Orquestador de Muela (servidor): gates → motor → validación → lecturas / propuestas de escritura.
// Las escrituras nunca se ejecutan acá: quedan como propuesta (acciones.ts) hasta que el usuario confirma.
// Diseño: docs/superpowers/specs/2026-12-09-muela-asistente-voz-design.md
import { requireActor, type ActorConTenant } from '@/lib/auth/actor'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { turnosDelDia } from './agenda-dia'
import { emitirPantalla, eventoPensando, publicarRespuesta } from './pantalla'
import { hoyEnAR } from '@/lib/receso/receso-core'
import { getMotor } from './motor'
import { evaluarLimites, topeDiarioEfectivo, umbralAlcanzado } from './limites-core'
import { aItemsAgenda, franjasOcupadas, textoAgenda, textoOcupacion } from './lecturas-core'
import { construirSystemPrompt, descripcionPropuestaPendiente, diaSemanaES, esEscritura, esNombreTool, validarArgs, type EntradaMotor, type Llamada, type RespuestaMotor } from './muela-core'
import { resolverPaciente, resolverProfesionalOpcional } from './resolvedores'
import { interpretarConfirmacion } from './confirmacion-core'
import { combinarArgs, completarBorrador, descripcionPedidoEnCurso, faltanteDe, preguntaAmbiguaOtraVez, preguntaFaltante, type Borrador, type Faltante } from './conversacion-core'
import { borrarBorrador, cargarBorrador, guardarBorrador } from './conversacion'
import { pareceAbuso } from './seguridad-core'
import { cancelarAccion, confirmarAccion, propuestaPendiente, proponerEscritura, type ContextoMuela } from './acciones'
import type { RespuestaMuela } from './tipos'

export type { Destino, RespuestaMuela } from './tipos'

export interface ResultadoComando {
    status: number
    respuesta: RespuestaMuela
    /** Lo que el motor entendió del audio/texto (para mostrarlo en pantalla). */
    transcripcion?: string
}

export interface ComandoEntrada {
    texto?: string
    audio?: { mime: string; base64: string }
}

const error = (status: number, texto: string): ResultadoComando => ({ status, respuesta: { tipo: 'error', texto } })

interface ResultadoEjecucion {
    respuesta: RespuestaMuela
    /** Pedido a medias para recordar (si la respuesta es una pregunta). Sin esto, la conversación pendiente se borra. */
    borrador?: Borrador
}

const FALTANTE_POR_CAMPO: Record<string, Faltante> = { paciente: 'paciente', tratamiento: 'tratamiento', fecha: 'fecha', hora: 'hora', fecha_actual: 'turno', hora_actual: 'turno' }

/** Ejecuta la llamada del modelo y, si termina en una pregunta, devuelve también el pedido a medias para recordarlo. */
async function ejecutarLlamada(llamada: Llamada, ctx: ContextoMuela, borrador: Borrador | null): Promise<ResultadoEjecucion> {
    const { respuesta, args } = await resolverLlamada(llamada, ctx, borrador)
    if (respuesta.tipo === 'pregunta' && respuesta.faltante && llamada.nombre !== 'responder_propuesta') {
        return { respuesta, borrador: { herramienta: llamada.nombre, args, faltante: respuesta.faltante, ...(respuesta.opciones?.length ? { opciones: respuesta.opciones } : {}) } }
    }
    // "Sí" con un pedido a medias pero sin propuesta pendiente: se vuelve a preguntar lo mismo y se conserva el pedido.
    if (respuesta.tipo === 'pregunta' && llamada.nombre === 'responder_propuesta' && borrador) return { respuesta, borrador }
    return { respuesta }
}

async function resolverLlamada(llamada: Llamada, ctx: ContextoMuela, borrador: Borrador | null): Promise<{ respuesta: RespuestaMuela; args: Record<string, string> }> {
    const hoy = ctx.hoy
    const sinTranscripcion = (a: Record<string, string>) => Object.fromEntries(Object.entries(a).filter(([k]) => k !== 'transcripcion'))
    const R = (respuesta: RespuestaMuela, args: Record<string, string> = {}) => ({ respuesta, args: sinTranscripcion(args) })

    let crudo = llamada.args
    // Ver la agenda sin decir el día es la de hoy.
    if (llamada.nombre === 'ver_agenda' && !crudo.fecha?.trim()) crudo = { ...crudo, fecha: hoy }

    // ¿Falta un dato? El servidor pregunta y se acuerda del resto (no depende de que el modelo pregunte bien).
    const falta = faltanteDe(llamada.nombre, crudo)
    if (falta) return R({ tipo: 'pregunta', texto: preguntaFaltante(llamada.nombre, crudo, falta), faltante: falta }, crudo)

    const v = validarArgs(llamada.nombre, crudo, hoy)
    if (!v.ok) {
        const faltante = v.campo ? FALTANTE_POR_CAMPO[v.campo] : undefined
        if (!faltante) return R({ tipo: 'pregunta', texto: `${v.error}. ¿Me lo repetís?` })
        const sin = { ...crudo }
        delete sin[v.campo!]
        return R({ tipo: 'pregunta', texto: `${v.error}. ${preguntaFaltante(llamada.nombre, sin, faltante)}`, faltante }, sin)
    }
    const a = v.args
    const ok = (respuesta: RespuestaMuela) => R(respuesta, a)

    switch (llamada.nombre) {
        case 'ver_agenda': {
            const prof = await resolverProfesionalOpcional(a.profesional)
            if (prof.tipo === 'pregunta') return ok(prof)
            const items = aItemsAgenda(await turnosDelDia(a.fecha, prof.tipo === 'ok' ? prof.id : undefined))
            return ok({ tipo: 'agenda', texto: textoAgenda(items, a.fecha, hoy, prof.tipo === 'ok' ? prof.nombre : undefined), fecha: a.fecha, items })
        }
        case 'consultar_disponibilidad': {
            const prof = await resolverProfesionalOpcional(a.profesional)
            if (prof.tipo === 'pregunta') return ok(prof)
            const franjas = franjasOcupadas(await turnosDelDia(a.fecha, prof.tipo === 'ok' ? prof.id : undefined))
            return ok({ tipo: 'ocupacion', texto: textoOcupacion(franjas, a.fecha, hoy, prof.tipo === 'ok' ? prof.nombre : undefined), fecha: a.fecha, franjas })
        }
        case 'mostrar_agenda':
            return ok({ tipo: 'navegar', texto: `Te muestro la agenda del ${diaSemanaES(a.fecha)} ${a.fecha.slice(8)}/${a.fecha.slice(5, 7)}.`, destino: { tipo: 'agenda', fecha: a.fecha } })
        case 'mostrar_paciente': {
            const pac = await resolverPaciente(a.paciente)
            if (pac.tipo === 'pregunta') return ok(pac)
            return ok({ tipo: 'navegar', texto: `Abro la ficha de ${pac.nombre}.`, destino: { tipo: 'paciente', id: pac.id } })
        }
        case 'responder_propuesta': {
            const pend = await propuestaPendiente(ctx.actor)
            if (!pend) {
                if (borrador) {
                    // No hay propuesta, pero sí un pedido a medias esperando un dato.
                    if (a.decision === 'no') return ok({ tipo: 'texto', texto: 'Listo, lo dejamos así.' })
                    return ok({ tipo: 'pregunta', texto: `Todavía me falta un dato. ${preguntaFaltante(borrador.herramienta, borrador.args, borrador.faltante)}`, ...(borrador.opciones ? { opciones: borrador.opciones } : {}), faltante: borrador.faltante })
                }
                return ok({ tipo: 'texto', texto: 'No tengo nada pendiente para confirmar.' })
            }
            if (a.decision === 'si') {
                // Doble llave: el modelo dice que el usuario confirmó, pero el SERVIDOR verifica en la transcripción que
                // lo que se dijo era de verdad una confirmación corta. Así un modelo que alucina (o una inyección) no
                // puede ejecutar una escritura sin un "sí" real. Descartar ("no") es seguro y no se verifica.
                if (interpretarConfirmacion(a.transcripcion ?? '') !== 'si') {
                    return ok({ tipo: 'pregunta', texto: 'No me quedó claro si querés confirmar. Decime "sí" para confirmar o "no" para cancelar.' })
                }
                return ok(await confirmarAccion(pend.id, ctx))
            }
            return ok(await cancelarAccion(pend.id, ctx.actor))
        }
        default:
            if (esEscritura(llamada.nombre)) return ok(await proponerEscritura(llamada.nombre, a, ctx))
            return ok({ tipo: 'texto', texto: 'No sé hacer eso todavía.' })
    }
}

function clasificar(r: RespuestaMuela): string {
    if (r.tipo === 'error') return 'error'
    if (r.tipo === 'pregunta') return 'pregunta'
    if (r.tipo === 'texto') return 'rechazado'
    if (r.tipo === 'propuesta') return 'propuesta'
    return 'ok'
}

const TENANT_COLUMNAS = 'addon_muela, agenda_sillon_compartido, receso_desde, receso_hasta, muela_profesionales_agendan, muela_tope_diario, horarios'

/** Gates comunes: sesión y add-on habilitado. Devuelve el contexto o la respuesta de rechazo. */
async function abrirContexto(): Promise<{ ctx: ContextoMuela } | { fallo: ResultadoComando }> {
    const guard = await requireActor()
    if (!guard.ok) return { fallo: error(401, guard.error) }
    const actor: ActorConTenant = guard.actor

    const admin = createAdminClient()
    const { data: tenant } = await admin.from('tenants').select(TENANT_COLUMNAS).eq('id', actor.tenantId).maybeSingle()
    if (!tenant?.addon_muela) return { fallo: error(403, 'Muela no está habilitado en este consultorio.') }
    return { ctx: { actor, hoy: hoyEnAR(), tenant } }
}

/** Botones Confirmar / Cancelar de la propuesta (mismos gates, sin motor). */
export async function responderAccion(accionId: string, decision: 'si' | 'no'): Promise<ResultadoComando> {
    const abierto = await abrirContexto()
    if ('fallo' in abierto) return abierto.fallo
    const respuesta = decision === 'si' ? await confirmarAccion(accionId, abierto.ctx) : await cancelarAccion(accionId, abierto.ctx.actor)
    await publicarRespuesta(abierto.ctx.actor.tenantId, respuesta).catch((e) => console.warn('[muela] publicarRespuesta falló:', e))
    return { status: respuesta.tipo === 'error' ? 500 : 200, respuesta }
}

/** Alerta en el Centro de Alertas del consultorio. Best-effort: un fallo acá no afecta al comando. */
async function avisarUsoMuela(tenantId: string, umbral: 'aviso' | 'limite', tope: number): Promise<void> {
    try {
        const admin = createAdminClient()
        const limite = umbral === 'limite'
        console.warn(`[muela][uso] consultorio ${tenantId} llegó al ${limite ? '100' : '80'} % del tope diario (${tope})`)
        await admin.from('notificaciones').insert({
            tenant_id: tenantId,
            titulo: limite ? 'Muela llegó al límite de hoy' : 'Muela está cerca del límite de hoy',
            mensaje: limite
                ? `Se usaron los ${tope} comandos de Muela de hoy. Vuelve a estar disponible mañana. Si necesitás más, contactá a soporte.`
                : `Ya se usó el 80 % de los ${tope} comandos de Muela de hoy.`,
            tipo: 'alerta',
            prioridad: limite ? 'rojo' : 'amarillo',
            motivo: 'sistema',
            leida: false,
        })
    } catch (e) {
        console.warn('[muela] no se pudo crear la alerta de uso:', e)
    }
}

/** Una respuesta a una pregunta es corta: una frase larga es otro pedido o charla, no el dato que faltaba. */
const esRespuestaCorta = (t: string | null | undefined) => !!t && t.trim().split(/\s+/).length <= 12

/** Completa el pedido a medias con la respuesta corta del usuario y lo vuelve a correr (puede terminar en otra pregunta). */
async function completarPedido(borrador: Borrador, transcripcion: string, ctx: ContextoMuela): Promise<ResultadoEjecucion> {
    const c = completarBorrador(borrador, transcripcion, ctx.hoy)
    if (c.ok) return ejecutarLlamada({ nombre: borrador.herramienta, args: c.args }, ctx, borrador)
    if (c.motivo === 'ambiguo') {
        return { respuesta: { tipo: 'pregunta', texto: preguntaAmbiguaOtraVez(c.opciones), opciones: c.opciones, faltante: borrador.faltante }, borrador: { ...borrador, opciones: c.opciones } }
    }
    return {
        respuesta: { tipo: 'pregunta', texto: `No te entendí. ${preguntaFaltante(borrador.herramienta, borrador.args, borrador.faltante)}`, ...(borrador.opciones ? { opciones: borrador.opciones } : {}), faltante: borrador.faltante },
        borrador,
    }
}

/** El celular avisa que empezó/cortó la grabación, para que la TV muestre "escuchando". */
export async function emitirEstadoMicrofono(tipo: 'escuchando' | 'cancelado'): Promise<ResultadoComando> {
    const abierto = await abrirContexto()
    if ('fallo' in abierto) return abierto.fallo
    await emitirPantalla(abierto.ctx.actor.tenantId, { tipo })
    return { status: 200, respuesta: { tipo: 'texto', texto: 'ok' } }
}

export async function procesarComando(entrada: ComandoEntrada): Promise<ResultadoComando> {
    const t0 = Date.now()

    // Gates 1 y 2: sesión y add-on habilitado.
    const abierto = await abrirContexto()
    if ('fallo' in abierto) return abierto.fallo
    const { ctx } = abierto
    const { actor } = ctx
    const admin = createAdminClient()

    // Gate 3: límites de uso (conteo sobre muela_log, con service role para ver todo el consultorio).
    const hace1m = new Date(Date.now() - 60_000).toISOString()
    const inicioDia = new Date(`${hoyEnAR()}T00:00:00-03:00`).toISOString()
    const [minuto, dia] = await Promise.all([
        admin.from('muela_log').select('id', { count: 'exact', head: true }).eq('usuario_id', actor.userId).gte('created_at', hace1m),
        admin.from('muela_log').select('id', { count: 'exact', head: true }).eq('tenant_id', actor.tenantId).gte('created_at', inicioDia),
    ])
    const tope = topeDiarioEfectivo(ctx.tenant.muela_tope_diario)
    const limite = evaluarLimites(minuto.count ?? 0, dia.count ?? 0, tope)
    if (limite) return error(429, limite)

    // La TV ya muestra "pensando" mientras el motor trabaja (la transcripción llega después).
    const pensandoYa = emitirPantalla(actor.tenantId, eventoPensando())

    // Motor
    const hoy = ctx.hoy
    const diaSemana = diaSemanaES(hoy)
    const [pendiente, borradorPrevio] = await Promise.all([propuestaPendiente(actor).catch(() => null), cargarBorrador(actor)])
    // Al modelo solo se le dice, con frases FIJAS y sin datos de nadie, que hay algo pendiente.
    const motorEntrada: EntradaMotor = {
        ...entrada, hoy, diaSemana,
        system: construirSystemPrompt(hoy, diaSemana, descripcionPropuestaPendiente(pendiente?.tipo), descripcionPedidoEnCurso(borradorPrevio)),
        propuestaPendiente: descripcionPropuestaPendiente(pendiente?.tipo),
        pedidoEnCurso: descripcionPedidoEnCurso(borradorPrevio),
    }
    let borradorNuevo: Borrador | undefined
    let motorNombre = 'desconocido'
    let salida: RespuestaMotor | null = null
    let respuesta: RespuestaMuela
    let msgError: string | undefined
    try {
        const motor = getMotor()
        motorNombre = motor.nombre
        salida = await motor.interpretar(motorEntrada)
        if (salida.transcripcion) await pensandoYa.then(() => emitirPantalla(actor.tenantId, eventoPensando(salida?.transcripcion)))

        const llamada = salida.llamadas.find((l) => esNombreTool(l.nombre))
        let resultado: ResultadoEjecucion
        if (llamada) {
            // Si es la misma herramienta del pedido a medias, se suma lo nuevo a lo recordado ("limpieza" completa el agendar).
            const mezclado = borradorPrevio && borradorPrevio.herramienta === llamada.nombre ? { ...combinarArgs(borradorPrevio.args, llamada.args), transcripcion: llamada.args.transcripcion ?? '' } : llamada.args
            resultado = await ejecutarLlamada({ nombre: llamada.nombre, args: mezclado }, ctx, borradorPrevio)
        } else if (borradorPrevio && !pareceAbuso(salida.transcripcion) && esRespuestaCorta(salida.transcripcion)) {
            // El modelo no vio una orden nueva: puede ser la respuesta corta a la pregunta que quedó pendiente.
            resultado = await completarPedido(borradorPrevio, salida.transcripcion, ctx)
        } else {
            resultado = { respuesta: { tipo: 'texto', texto: salida.texto || 'No te entendí. ¿Me lo repetís?' } }
        }
        respuesta = resultado.respuesta
        borradorNuevo = resultado.borrador
    } catch (e: any) {
        msgError = e?.message || String(e)
        console.error('[muela] error procesando comando:', e)
        respuesta = { tipo: 'error', texto: 'Tuve un problema procesando el pedido. Probá de nuevo.' }
    }

    // Memoria de conversación: si Muela quedó esperando un dato se guarda el pedido a medias; si no, se limpia el anterior.
    if (borradorNuevo) await guardarBorrador(actor, borradorNuevo)
    else if (borradorPrevio) await borrarBorrador(actor)

    // Pantalla espejo: respuesta final (best-effort, nunca rompe el comando).
    await pensandoYa
    await publicarRespuesta(actor.tenantId, respuesta).catch((e) => console.warn('[muela] publicarRespuesta falló:', e))

    // Bitácora (con la sesión del usuario: RLS valida tenant y usuario). Un fallo acá no rompe la respuesta.
    try {
        const supabase = await createClient()
        const { error: logErr } = await supabase.from('muela_log').insert({
            tenant_id: actor.tenantId,
            usuario_id: actor.userId,
            motor: motorNombre,
            entrada: entrada.audio ? 'audio' : 'texto',
            transcripcion: salida?.transcripcion ?? null,
            tools: salida?.llamadas?.length ? salida.llamadas : null,
            resultado: clasificar(respuesta),
            error: msgError ?? null,
            latencia_ms: Date.now() - t0,
            tokens_in: salida?.uso?.tokensIn ?? null,
            tokens_out: salida?.uso?.tokensOut ?? null,
        })
        if (logErr) console.error('[muela] no se pudo escribir muela_log:', logErr.message)
        else {
            // Aviso de uso: el consultorio recibe una alerta al 80 % y al 100 % del tope diario (una vez cada una por día).
            const umbral = umbralAlcanzado((dia.count ?? 0) + 1, tope)
            if (umbral) await avisarUsoMuela(actor.tenantId, umbral, tope)
        }
    } catch (e) {
        console.error('[muela] muela_log falló:', e)
    }

    return { status: respuesta.tipo === 'error' ? 500 : 200, respuesta, transcripcion: salida?.transcripcion || undefined }
}
