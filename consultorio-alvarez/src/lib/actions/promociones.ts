'use server'

import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/auth/actor'
import { enReceso, hoyEnAR } from '@/lib/receso/receso-core'
import { promoVigente, validarLeadPromo } from '@/lib/promociones/promo-core'
import { sanitizarAtribucion } from '@/lib/marketing/fila-atribucion'
import type { Atribucion } from '@/lib/marketing/atribucion'

// ============================================================
// SERVER ACTIONS — Promociones (modal de bienvenida + leads)
// La lógica de vigencia vive en @/lib/promociones/promo-core (un archivo
// 'use server' sólo puede exportar funciones async).
// ============================================================

const VENTANA_DEDUPE_MIN = 10
const MAX_URL = 512

export type ResultadoLeadPromo = { ok: true } | { ok: false; error: string }

/**
 * Alta pública de un lead desde el modal de la promo.
 * No exige sesión: se revalida TODO del lado servidor (la promo tiene que estar
 * vigente ahora, el consultorio no puede estar en receso, teléfono válido).
 * `web` es un honeypot: un humano nunca lo completa.
 */
export async function crearLeadPromo(data: {
    tenantSlug: string
    nombre: string
    telefono: string
    web?: string
    atribucion?: Atribucion
    landingUrl?: string
}): Promise<ResultadoLeadPromo> {
    // Honeypot: se responde "ok" para no darle pistas al bot, pero no se guarda nada.
    if (data.web) return { ok: true }

    const validado = validarLeadPromo({ nombre: data.nombre, telefono: data.telefono })
    if (!validado.ok) return { ok: false, error: validado.error }

    const admin = createAdminClient()
    const { data: tenant } = await admin
        .from('tenants')
        .select('*')
        .eq('slug', data.tenantSlug)
        .maybeSingle()
    if (!tenant) return { ok: false, error: 'Consultorio no encontrado.' }

    const t = tenant as Record<string, any>
    if (enReceso({ desde: t.receso_desde, hasta: t.receso_hasta }, hoyEnAR())) {
        return { ok: false, error: 'El consultorio está en receso.' }
    }
    if (!promoVigente({ activa: t.promo_activa, desde: t.promo_desde, hasta: t.promo_hasta }, hoyEnAR())) {
        return { ok: false, error: 'La promoción ya no está vigente.' }
    }

    // Dedupe: mismo teléfono en los últimos minutos = doble envío, no un lead nuevo.
    const desdeIso = new Date(Date.now() - VENTANA_DEDUPE_MIN * 60_000).toISOString()
    const { data: reciente } = await admin
        .from('promo_leads')
        .select('id')
        .eq('tenant_id', t.id)
        .eq('telefono', validado.telefono)
        .gte('created_at', desdeIso)
        .limit(1)
    if (reciente && reciente.length > 0) return { ok: true }

    const a = sanitizarAtribucion(data.atribucion)
    const { data: lead, error } = await admin
        .from('promo_leads')
        .insert({
            tenant_id: t.id,
            nombre: validado.nombre,
            telefono: validado.telefono,
            promo_titulo: typeof t.promo_titulo === 'string' ? t.promo_titulo.slice(0, 120) : null,
            gclid: a.gclid,
            gbraid: a.gbraid,
            wbraid: a.wbraid,
            utm_source: a.utmSource,
            utm_medium: a.utmMedium,
            utm_campaign: a.utmCampaign,
            utm_term: a.utmTerm,
            utm_content: a.utmContent,
            landing_url: typeof data.landingUrl === 'string' ? data.landingUrl.slice(0, MAX_URL) : null,
        })
        .select('id')
        .single()
    if (error || !lead) {
        console.error('[promo] insert promo_leads falló:', error)
        return { ok: false, error: 'No pudimos registrar tu solicitud. Probá de nuevo en un momento.' }
    }

    // Avisos al admin: nunca deben tirar abajo el alta (el lead ya quedó guardado).
    try {
        await admin.from('notificaciones').insert({
            tenant_id: t.id,
            titulo: '🎁 Nuevo lead de promo',
            mensaje: `${validado.nombre} (${validado.telefono}) pidió info de la promo "${t.promo_titulo ?? ''}".`,
            tipo: 'sistema',
            referencia_id: lead.id,
            prioridad: 'verde',
            motivo: 'promo_lead',
        })
    } catch (e) {
        console.error('[promo] notificación falló (lead OK):', e)
    }
    try {
        const { sendPushToRole } = await import('@/lib/push-notifications/send-push')
        await sendPushToRole('admin', t.id, '🎁 Nuevo lead de promo', `${validado.nombre} pidió info de la promo.`, '/configuracion')
    } catch (e) {
        console.error('[promo] push falló (lead OK):', e)
    }

    return { ok: true }
}

export interface LeadPromoFila {
    id: string
    nombre: string
    telefono: string
    promo_titulo: string | null
    estado: 'nuevo' | 'contactado' | 'descartado'
    utm_campaign: string | null
    created_at: string
}

/** Últimos leads de promo del consultorio del admin (RLS acota al tenant). */
export async function listarLeadsPromo(): Promise<LeadPromoFila[]> {
    const { ok, actor } = await requireAdmin()
    if (!ok) return []
    const supabase = await createClient()
    const { data } = await supabase
        .from('promo_leads')
        .select('id, nombre, telefono, promo_titulo, estado, utm_campaign, created_at')
        .eq('tenant_id', actor.tenantId)
        .order('created_at', { ascending: false })
        .limit(30)
    return (data ?? []) as LeadPromoFila[]
}

export async function actualizarEstadoLeadPromo(id: string, estado: 'nuevo' | 'contactado' | 'descartado') {
    const { ok, actor, error: denied } = await requireAdmin()
    if (!ok) return { error: denied }
    if (!['nuevo', 'contactado', 'descartado'].includes(estado)) return { error: 'Estado inválido.' }
    const supabase = await createClient()
    // .select() para detectar falso éxito: un update que RLS filtra devuelve 0 filas sin error.
    const { data, error } = await supabase
        .from('promo_leads')
        .update({ estado })
        .eq('id', id)
        .eq('tenant_id', actor.tenantId)
        .select('id')
    if (error) return { error: error.message }
    if (!data || data.length === 0) return { error: 'No se encontró el lead.' }
    return { success: true }
}
