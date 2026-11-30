import { createAdminClient } from '@/lib/supabase/admin'

export type RecesoTenant = {
    desde: string | null
    hasta: string | null
    titulo: string | null
    mensaje: string | null
}

/** Lee el receso configurado de un tenant (admin client). No lanza si falta la fila. */
export async function getRecesoByTenantId(tenantId: string): Promise<RecesoTenant> {
    try {
        const admin = createAdminClient()
        const { data } = await admin
            .from('tenants')
            .select('receso_desde, receso_hasta, receso_titulo, receso_mensaje')
            .eq('id', tenantId)
            .maybeSingle()
        const row = data as Record<string, string | null> | null
        return {
            desde: row?.receso_desde ?? null,
            hasta: row?.receso_hasta ?? null,
            titulo: row?.receso_titulo ?? null,
            mensaje: row?.receso_mensaje ?? null,
        }
    } catch (err) {
        console.error('[receso] getRecesoByTenantId falló:', err)
        return { desde: null, hasta: null, titulo: null, mensaje: null }
    }
}
