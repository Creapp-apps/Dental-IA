// Emisión de eventos a la pantalla espejo (servidor). Canal privado `muela:{tenant_id}`.
// Se emite con `public.muela_emitir` (migración 060): service_role → realtime.send(private => true).
// Es BEST-EFFORT: si la TV no está conectada o Realtime falla, el comando de voz sigue andando igual.
import { createAdminClient } from '@/lib/supabase/admin'
import { aItemsAgenda } from './lecturas-core'
import { turnosDelDia } from './agenda-dia'
import { aEventoPantalla, redactarTranscripcion, type EventoPantalla } from './pantalla-core'
import type { RespuestaMuela } from './tipos'
import { guardarEventoTV } from './tv-eventos'

const TIMEOUT_MS = 2000
let ultimoSeq = 0

/** Orden estrictamente creciente dentro de la misma instancia; la TV descarta lo viejo. */
const siguienteSeq = () => (ultimoSeq = Math.max(Date.now(), ultimoSeq + 1))

/** Realtime hacia `/pantalla` (pantalla moderna). Best-effort con tope de 2 s. */
async function emitirRealtime(tenantId: string, evento: EventoPantalla): Promise<void> {
    try {
        const admin = createAdminClient()
        const envio = Promise.resolve(admin.rpc('muela_emitir', {
            p_topic: `muela:${tenantId}`,
            p_event: 'muela',
            p_payload: { ...evento, seq: siguienteSeq() },
        }))
        const vencido = new Promise<{ error: { message: string } }>((resolve) => setTimeout(() => resolve({ error: { message: 'timeout' } }), TIMEOUT_MS))
        const { error } = await Promise.race([envio, vencido])
        if (error) console.warn('[muela] no se pudo emitir a la pantalla:', error.message)
    } catch (e) {
        console.warn('[muela] emitirPantalla falló:', e)
    }
}

/**
 * Emite el evento por las dos vías, en paralelo y cada una tolerante a fallas: Realtime para `/pantalla` y la tabla
 * `muela_tv_eventos` para el modo TV (`/tv`). Que una falle no afecta a la otra ni al comando de voz.
 */
export async function emitirPantalla(tenantId: string, evento: EventoPantalla): Promise<void> {
    await Promise.allSettled([emitirRealtime(tenantId, evento), guardarEventoTV(tenantId, evento)])
}

export function eventoPensando(transcripcion?: string | null): EventoPantalla {
    const t = redactarTranscripcion(transcripcion)
    return { tipo: 'pensando', ...(t ? { transcripcion: t } : {}) }
}

/**
 * Publica la respuesta final. Si hay que mostrar la agenda de un día (navegar o tras agendar/mover),
 * trae los turnos de ese día; si eso falla igual se avisa el resultado, sin la lista.
 */
export async function publicarRespuesta(tenantId: string, respuesta: RespuestaMuela): Promise<void> {
    let agenda: ReturnType<typeof aItemsAgenda> | undefined
    const fecha =
        respuesta.tipo === 'navegar' && respuesta.destino.tipo === 'agenda' ? respuesta.destino.fecha
        : respuesta.tipo === 'ejecutado' && respuesta.destino?.tipo === 'agenda' ? respuesta.destino.fecha
        : undefined
    if (fecha) {
        try {
            agenda = aItemsAgenda(await turnosDelDia(fecha))
        } catch (e) {
            console.warn('[muela] no pude cargar la agenda para la pantalla:', e)
        }
    }
    await emitirPantalla(tenantId, aEventoPantalla(respuesta, agenda))
}
