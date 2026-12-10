// Helpers puros del lado cliente de Muela (testeables sin DOM).
import type { Destino } from './orquestador'

/** Ruta del panel a la que lleva un destino de navegación de Muela. */
export function urlDestino(d: Destino): string {
    if (d.tipo === 'agenda') return `/agenda?fecha=${encodeURIComponent(d.fecha)}&vista=dia`
    return `/pacientes/${encodeURIComponent(d.id)}`
}

/** Mensaje legible para un fallo HTTP de /api/muela. */
export function mensajeHttp(status: number, fallback?: string): string {
    if (status === 401) return 'Tu sesión venció. Volvé a iniciar sesión.'
    if (status === 403) return fallback || 'Muela no está habilitado en este consultorio.'
    if (status === 413) return 'El pedido es demasiado largo. Probá con algo más corto.'
    if (status === 415) return 'Tu navegador grabó un formato que no puedo leer. Escribí el pedido.'
    if (status === 429) return fallback || 'Vas muy rápido. Esperá un minuto y probá de nuevo.'
    return fallback || 'Tuve un problema procesando el pedido. Probá de nuevo.'
}

/** Mensaje legible según por qué falló el micrófono (para que el usuario sepa qué hacer, no solo que falló). */
export function mensajeMicrofono(e: unknown): string {
    const nombre = e && typeof e === 'object' && 'name' in e ? String((e as { name: unknown }).name) : ''
    const mensaje = e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : ''
    if (nombre === 'NotAllowedError' || nombre === 'SecurityError') return 'No tengo permiso para usar el micrófono. Habilitalo en el navegador (ícono del candado) o escribí el pedido.'
    if (nombre === 'NotFoundError' || nombre === 'OverconstrainedError') return 'No encuentro un micrófono en este dispositivo. Escribí el pedido.'
    if (nombre === 'NotReadableError' || nombre === 'AbortError') return 'Otra app está usando el micrófono. Cerrala o escribí el pedido.'
    if (/no permite grabar/i.test(mensaje)) return 'Este navegador no deja grabar audio. Abrí Muela directo en Safari o Chrome (no desde otra app) o escribí el pedido.'
    return `No pude usar el micrófono${nombre && nombre !== 'Error' ? ` (${nombre})` : ''}. Escribí el pedido.`
}

/** Texto a leer en voz alta: sin símbolos raros y acotado para no hablar un minuto. */
export function textoParaVoz(texto: string, max = 280): string {
    const limpio = texto.replace(/[*_`#]/g, '').replace(/\s+/g, ' ').trim()
    if (limpio.length <= max) return limpio
    const corte = limpio.slice(0, max)
    return corte.slice(0, Math.max(corte.lastIndexOf('.'), corte.lastIndexOf(';'), corte.lastIndexOf(',')) + 1 || max).trim()
}
