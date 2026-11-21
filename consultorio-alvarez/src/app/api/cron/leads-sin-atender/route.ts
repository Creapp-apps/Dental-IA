import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { leadsSinAtender } from '@/lib/marketing/leads-sin-atender'

const UMBRAL_MIN = 30
const MOTIVO = 'lead_sin_atender'
const VENTANA_DIAS = 7

export async function GET(request: NextRequest) {
    return handleLeadsSinAtender(request)
}

export async function POST(request: NextRequest) {
    return handleLeadsSinAtender(request)
}

async function handleLeadsSinAtender(request: NextRequest) {
    try {
        const { searchParams } = new URL(request.url)
        const keyParam = searchParams.get('key')
        const authHeader = request.headers.get('Authorization')
        const cronSecret = process.env.CRON_SECRET || 'ALVAREZ_CRON_SECRET_KEY'
        if (keyParam !== cronSecret && authHeader !== `Bearer ${cronSecret}`) {
            return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
        }

        const admin = createAdminClient()
        const ahora = new Date()
        const desdeIso = new Date(ahora.getTime() - VENTANA_DIAS * 24 * 60 * 60_000).toISOString()

        const { data: tenants, error: errT } = await admin
            .from('tenants')
            .select('id')
            .eq('addon_google_ads', true)
        if (errT) throw new Error(`Error consultando tenants: ${errT.message}`)

        let alertados = 0
        for (const t of (tenants || []) as { id: string }[]) {
            const { data: rows, error: errL } = await admin
                .from('atribucion_leads')
                .select('id, estado_funnel, primera_respuesta_at, created_at')
                .eq('tenant_id', t.id)
                .eq('estado_funnel', 'nuevo')
                .is('primera_respuesta_at', null)
                .gte('created_at', desdeIso)
            if (errL) {
                console.error('leads-sin-atender: error leyendo leads', t.id, errL.message)
                continue
            }

            const pendientes = leadsSinAtender((rows || []) as any[], ahora, UMBRAL_MIN)
            if (pendientes.length === 0) continue

            // Dedup: notificaciones recientes del tenant (misma ventana), filtradas en memoria.
            const { data: previas, error: errP } = await admin
                .from('notificaciones')
                .select('referencia_id')
                .eq('tenant_id', t.id)
                .eq('motivo', MOTIVO)
                .gte('created_at', desdeIso)
            if (errP) {
                console.error('leads-sin-atender: error en dedup, se omite el tenant', t.id, errP.message)
                continue
            }
            const yaAlertados = new Set((previas || []).map((p: any) => p.referencia_id))

            for (const lead of pendientes) {
                if (yaAlertados.has(lead.id)) continue

                const minutos = Math.floor((ahora.getTime() - new Date(lead.created_at).getTime()) / 60_000)
                const titulo = 'Lead sin atender'
                const mensaje = `Hay un lead de Google Ads sin respuesta hace ${minutos} minutos. Contactalo cuanto antes.`

                const { error: errN } = await admin.from('notificaciones').insert({
                    tenant_id: t.id,
                    titulo,
                    mensaje,
                    tipo: 'alerta',
                    referencia_id: lead.id,
                    prioridad: 'amarillo',
                    motivo: MOTIVO,
                })
                if (errN) {
                    console.error('leads-sin-atender: insert notificación falló', errN.message)
                    continue
                }
                alertados++

                try {
                    const { sendPushToRole } = await import('@/lib/push-notifications/send-push')
                    await sendPushToRole('admin', t.id, titulo, mensaje, '/agenda')
                } catch (pushErr) {
                    console.error('leads-sin-atender: push falló', pushErr)
                }
            }
        }

        return NextResponse.json({ success: true, tenants: tenants?.length || 0, alertados })
    } catch (err: any) {
        console.error('leads-sin-atender cron error:', err)
        return NextResponse.json({ error: err.message }, { status: 500 })
    }
}
