'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireAdmin } from '@/lib/auth/actor'
import { revalidatePath } from 'next/cache'
import type { EstadoFunnel } from '@/lib/marketing/atribucion'
import { transicionValida } from '@/lib/marketing/funnel'

// ============================================================
// SERVER ACTIONS — Embudo de leads (add-on Google Ads)
// transicionValida vive en @/lib/marketing/funnel (un archivo 'use server'
// sólo puede exportar funciones async).
// ============================================================

const ESTADOS: EstadoFunnel[] = ['nuevo', 'calificado', 'cita', 'venta', 'perdido']

const ERROR_SIN_ADDON = 'Tu consultorio no tiene habilitado el módulo de Google Ads.'
const ERROR_SIN_LEAD = 'Este turno no tiene un lead de publicidad asociado.'

/** Lectura del flag del add-on del tenant (lectura acotada al tenant del actor). */
async function tenantTieneAddon(tenantId: string): Promise<boolean> {
    const { data } = await createAdminClient()
        .from('tenants')
        .select('addon_google_ads')
        .eq('id', tenantId)
        .maybeSingle()
    return data?.addon_google_ads === true
}

/** Para que un server component decida si muestra los controles. */
export async function tenantActualTieneAddonGoogleAds(): Promise<boolean> {
    const { ok, actor } = await requireAdmin()
    if (!ok) return false
    return tenantTieneAddon(actor.tenantId)
}

/** Estado actual del lead de un turno (null si no tiene fila de atribución o no hay add-on). */
export async function obtenerEstadoLead(turnoId: string) {
    const { ok, actor } = await requireAdmin()
    if (!ok || !(await tenantTieneAddon(actor.tenantId))) return null
    const supabase = await createClient()
    const { data } = await supabase
        .from('atribucion_leads')
        .select('estado_funnel, primera_respuesta_at')
        .eq('turno_id', turnoId)
        .eq('tenant_id', actor.tenantId)
        .maybeSingle()
    if (!data) return null
    return { estado: data.estado_funnel as EstadoFunnel, atendido: !!data.primera_respuesta_at }
}

export async function actualizarEstadoLead(turnoId: string, estado: EstadoFunnel) {
    const { ok, actor, error: denied } = await requireAdmin()
    if (!ok) return { error: denied }
    if (!ESTADOS.includes(estado)) return { error: 'Estado inválido.' }
    if (!(await tenantTieneAddon(actor.tenantId))) return { error: ERROR_SIN_ADDON }

    // Cliente autenticado (no service_role): RLS acota al tenant del usuario.
    const supabase = await createClient()
    const { data: lead, error: errLectura } = await supabase
        .from('atribucion_leads')
        .select('id, estado_funnel')
        .eq('turno_id', turnoId)
        .eq('tenant_id', actor.tenantId)
        .maybeSingle()
    if (errLectura) return { error: 'No se pudo leer el lead.' }
    // MVP: sin fila de atribución devolvemos error claro en vez de crearla.
    if (!lead) return { error: ERROR_SIN_LEAD }

    if (!transicionValida(lead.estado_funnel as EstadoFunnel, estado)) {
        return { error: `No se puede pasar el lead de "${lead.estado_funnel}" a "${estado}".` }
    }

    const { data: actualizado, error } = await supabase
        .from('atribucion_leads')
        .update({ estado_funnel: estado, updated_at: new Date().toISOString() })
        .eq('id', lead.id)
        .eq('tenant_id', actor.tenantId)
        // Compare-and-set: sólo si el estado sigue siendo el que validamos.
        .eq('estado_funnel', lead.estado_funnel)
        .select('id')
    if (error) return { error: 'No se pudo actualizar el estado del lead.' }
    if (!actualizado?.length) return { error: 'El estado del lead cambió, recargá y reintentá.' }

    revalidatePath('/agenda')
    return { success: true as const, estado }
}

export async function marcarLeadAtendido(turnoId: string) {
    const { ok, actor, error: denied } = await requireAdmin()
    if (!ok) return { error: denied }
    if (!(await tenantTieneAddon(actor.tenantId))) return { error: ERROR_SIN_ADDON }

    const supabase = await createClient()
    const { data: lead, error: errLectura } = await supabase
        .from('atribucion_leads')
        .select('id, primera_respuesta_at')
        .eq('turno_id', turnoId)
        .eq('tenant_id', actor.tenantId)
        .maybeSingle()
    if (errLectura) return { error: 'No se pudo leer el lead.' }
    if (!lead) return { error: ERROR_SIN_LEAD }
    if (lead.primera_respuesta_at) return { success: true as const, yaAtendido: true as const }

    // .is(null) hace el "sólo si todavía es null" atómico ante doble click.
    const ahora = new Date().toISOString()
    const { error } = await supabase
        .from('atribucion_leads')
        .update({ primera_respuesta_at: ahora, updated_at: ahora })
        .eq('id', lead.id)
        .eq('tenant_id', actor.tenantId)
        .is('primera_respuesta_at', null)
    if (error) return { error: 'No se pudo marcar el lead como atendido.' }

    revalidatePath('/agenda')
    return { success: true as const, yaAtendido: false as const }
}
