import { createAdminClient } from '@/lib/supabase/admin'

/** Últimos 8 dígitos de un teléfono (ignora prefijo país/área y separadores). */
export function ultimos8(tel: string | null | undefined): string {
    return (tel || '').replace(/\D/g, '').slice(-8)
}

/** Mismo teléfono si coinciden los últimos 8 dígitos (y hay 8). */
export function mismoTelefono(a: string | null | undefined, b: string | null | undefined): boolean {
    const x = ultimos8(a)
    return x.length === 8 && x === ultimos8(b)
}

/**
 * Tras un saliente MANUAL (agente) de WhatsApp, setea primera_respuesta_at en el
 * lead de atribución de ese paciente si todavía es null. Best-effort: nunca lanza.
 * Resuelve el paciente por paciente_id de la conversación o, si es null, por teléfono.
 */
export async function marcarPrimeraRespuestaPorConversacion(
    admin: ReturnType<typeof createAdminClient>,
    tenantId: string,
    conv: { paciente_id: string | null; telefono: string | null }
): Promise<void> {
    try {
        const { data: leads } = await admin
            .from('atribucion_leads')
            .select('id, paciente_id')
            .eq('tenant_id', tenantId)
            .is('primera_respuesta_at', null)
            .not('paciente_id', 'is', null)
            .in('estado_funnel', ['nuevo', 'calificado'])
        if (!leads?.length) return

        let ids: string[]
        if (conv.paciente_id) {
            ids = [conv.paciente_id]
        } else {
            const { data: pacs } = await admin
                .from('pacientes')
                .select('id, telefono')
                .eq('tenant_id', tenantId)
                .in('id', leads.map(l => l.paciente_id as string))
            ids = (pacs || []).filter(p => mismoTelefono(p.telefono, conv.telefono)).map(p => p.id)
        }
        const objetivo = leads.filter(l => ids.includes(l.paciente_id as string)).map(l => l.id)
        if (!objetivo.length) return

        const ahora = new Date().toISOString()
        const { error } = await admin
            .from('atribucion_leads')
            .update({ primera_respuesta_at: ahora, updated_at: ahora })
            .in('id', objetivo)
            .eq('tenant_id', tenantId)
            .is('primera_respuesta_at', null)
        if (error) console.error('[WA CHAT] primera_respuesta_at:', error.message)
    } catch (err: any) {
        console.error('[WA CHAT] primera_respuesta_at excepción:', err?.message || err)
    }
}
