// Persistencia de la memoria de conversación (servidor). Una fila por usuario en muela_conversacion (migración 062).
// Todo es best-effort: si falla la base, Muela sigue funcionando como antes (el usuario repite el pedido entero).
import { createClient } from '@/lib/supabase/server'
import type { ActorConTenant } from '@/lib/auth/actor'
import { BORRADOR_TTL_MS, type Borrador } from './conversacion-core'
import { esNombreTool } from './muela-core'

/** El pedido a medias vigente del usuario, o null. */
export async function cargarBorrador(actor: ActorConTenant): Promise<Borrador | null> {
    try {
        const supabase = await createClient()
        const { data } = await supabase
            .from('muela_conversacion')
            .select('herramienta, args, faltante, opciones, expira_at')
            .eq('usuario_id', actor.userId)
            .maybeSingle()
        if (!data || new Date(data.expira_at).getTime() <= Date.now() || !esNombreTool(data.herramienta)) return null
        const args: Record<string, string> = {}
        for (const [k, v] of Object.entries((data.args ?? {}) as Record<string, unknown>)) if (typeof v === 'string') args[k] = v
        const opciones = Array.isArray(data.opciones) ? (data.opciones as unknown[]).filter((o): o is string => typeof o === 'string') : undefined
        return { herramienta: data.herramienta, args, faltante: data.faltante, ...(opciones?.length ? { opciones } : {}) }
    } catch (e) {
        console.warn('[muela] no se pudo leer la conversación:', e)
        return null
    }
}

export async function guardarBorrador(actor: ActorConTenant, b: Borrador): Promise<void> {
    try {
        const supabase = await createClient()
        const { error } = await supabase.from('muela_conversacion').upsert(
            {
                usuario_id: actor.userId,
                tenant_id: actor.tenantId,
                herramienta: b.herramienta,
                args: b.args,
                faltante: b.faltante,
                opciones: b.opciones ?? null,
                expira_at: new Date(Date.now() + BORRADOR_TTL_MS).toISOString(),
                updated_at: new Date().toISOString(),
            },
            { onConflict: 'usuario_id' },
        )
        if (error) console.warn('[muela] no se pudo guardar la conversación:', error.message)
    } catch (e) {
        console.warn('[muela] guardarBorrador falló:', e)
    }
}

export async function borrarBorrador(actor: ActorConTenant): Promise<void> {
    try {
        const supabase = await createClient()
        const { error } = await supabase.from('muela_conversacion').delete().eq('usuario_id', actor.userId)
        if (error) console.warn('[muela] no se pudo borrar la conversación:', error.message)
    } catch (e) {
        console.warn('[muela] borrarBorrador falló:', e)
    }
}
