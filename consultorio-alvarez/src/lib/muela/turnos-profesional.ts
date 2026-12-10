// Escrituras de un PROFESIONAL vía Muela, sobre SUS pacientes y SU agenda.
//
// Por qué existe: crearTurno/moverTurno son requireAdmin() y la RLS (migración 021) no deja que un
// profesional escriba en turnos. No se afloja nada de eso: esta capa usa service_role con chequeos
// explícitos (permisos-core + base) y verifica cada escritura leyendo filas afectadas.
//
// IMPORTANTE: este archivo NO lleva 'use server'. En un módulo 'use server' cada export pasa a ser un
// endpoint invocable desde el navegador; acá no queremos exponer una escritura sin guard.
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import type { ActorConTenant } from '@/lib/auth/actor'
import { notificarTurnoPorWhatsApp } from '@/lib/whatsapp-turnos'
import { permisoEscritura } from './permisos-core'

export type ResultadoProf = { ok: true; turnoId: string } | { ok: false; error: string }

interface TenantFlags {
    muela_profesionales_agendan?: boolean | null
}

const entradaPermiso = (actor: ActorConTenant, tenant: TenantFlags) => ({
    rol: actor.rol,
    esSuperadmin: actor.esSuperadmin,
    flagProfesionales: tenant.muela_profesionales_agendan === true,
    profesionalId: actor.profesionalId,
})

async function avisarPaciente(turnoId: string, plantilla: 'solicitud_turnos' | 'turno_reprogramado' | 'turno_cancelado') {
    // Mismo aviso que dispara la carga manual de recepción. Si falla, el turno ya está bien: no se deshace.
    try {
        await notificarTurnoPorWhatsApp(turnoId, plantilla)
    } catch (e) {
        console.error(`[muela] WhatsApp (${plantilla}) falló para el turno ${turnoId}:`, e)
    }
}

export async function crearTurnoComoProfesional(
    actor: ActorConTenant,
    tenant: TenantFlags,
    f: { paciente_id: string; profesional_id: string; tipo_tratamiento_id: string; fecha_inicio: string; fecha_fin: string },
): Promise<ResultadoProf> {
    const admin = createAdminClient()

    const { data: paciente } = await admin
        .from('pacientes')
        .select('id, profesional_id')
        .eq('id', f.paciente_id)
        .eq('tenant_id', actor.tenantId)
        .maybeSingle()
    if (!paciente) return { ok: false, error: 'No encontré al paciente.' }

    const permiso = permisoEscritura({ ...entradaPermiso(actor, tenant), tipo: 'agendar_turno', pacienteProfesionalId: paciente.profesional_id ?? null })
    if (!permiso.ok) return { ok: false, error: permiso.motivo }
    if (f.profesional_id !== actor.profesionalId) return { ok: false, error: 'Solo podés agendar en tu propia agenda.' }

    const { data: trat } = await admin.from('tipos_tratamiento').select('id').eq('id', f.tipo_tratamiento_id).eq('tenant_id', actor.tenantId).maybeSingle()
    if (!trat) return { ok: false, error: 'No encontré el tratamiento.' }

    const { data, error } = await admin
        .from('turnos')
        .insert({
            tenant_id: actor.tenantId,
            paciente_id: f.paciente_id,
            profesional_id: f.profesional_id,
            tipo_tratamiento_id: f.tipo_tratamiento_id,
            fecha_inicio: f.fecha_inicio,
            fecha_fin: f.fecha_fin,
            estado: 'PENDIENTE',
            origen: 'PROFESIONAL',
            es_sobreturno: false,
        })
        .select('id')
        .single()
    if (error || !data?.id) return { ok: false, error: error?.message || 'No se pudo crear el turno.' }

    await avisarPaciente(data.id, 'solicitud_turnos')
    revalidatePath('/agenda')
    revalidatePath('/dashboard')
    return { ok: true, turnoId: data.id }
}

/** Trae el turno y exige que sea de la agenda del profesional. */
async function turnoPropio(actor: ActorConTenant, tenant: TenantFlags, turnoId: string, tipo: 'reprogramar_turno' | 'cancelar_turno') {
    const admin = createAdminClient()
    const { data: turno } = await admin
        .from('turnos')
        .select('id, profesional_id')
        .eq('id', turnoId)
        .eq('tenant_id', actor.tenantId)
        .maybeSingle()
    if (!turno) return { ok: false as const, error: 'No encontré el turno.' }
    const permiso = permisoEscritura({ ...entradaPermiso(actor, tenant), tipo, turnoProfesionalId: turno.profesional_id ?? null })
    if (!permiso.ok) return { ok: false as const, error: permiso.motivo }
    return { ok: true as const, admin }
}

export async function moverTurnoComoProfesional(actor: ActorConTenant, tenant: TenantFlags, turnoId: string, inicio: string, fin: string): Promise<ResultadoProf> {
    const t = await turnoPropio(actor, tenant, turnoId, 'reprogramar_turno')
    if (!t.ok) return t
    const { data, error } = await t.admin
        .from('turnos')
        .update({ fecha_inicio: inicio, fecha_fin: fin })
        .eq('id', turnoId)
        .eq('tenant_id', actor.tenantId)
        .eq('profesional_id', actor.profesionalId!)
        .select('id')
    if (error) return { ok: false, error: error.message }
    if (!data?.length) return { ok: false, error: 'No se pudo mover el turno.' }

    await avisarPaciente(turnoId, 'turno_reprogramado')
    revalidatePath('/agenda')
    return { ok: true, turnoId }
}

export async function cancelarTurnoComoProfesional(actor: ActorConTenant, tenant: TenantFlags, turnoId: string): Promise<ResultadoProf> {
    const t = await turnoPropio(actor, tenant, turnoId, 'cancelar_turno')
    if (!t.ok) return t
    const { data, error } = await t.admin
        .from('turnos')
        .update({ estado: 'CANCELADO' })
        .eq('id', turnoId)
        .eq('tenant_id', actor.tenantId)
        .eq('profesional_id', actor.profesionalId!)
        .select('id')
    if (error) return { ok: false, error: error.message }
    if (!data?.length) return { ok: false, error: 'No se pudo cancelar el turno.' }

    revalidatePath('/agenda')
    return { ok: true, turnoId }
}
