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

/** Texto a leer en voz alta: sin símbolos raros y acotado para no hablar un minuto. */
export function textoParaVoz(texto: string, max = 280): string {
    const limpio = texto.replace(/[*_`#]/g, '').replace(/\s+/g, ' ').trim()
    if (limpio.length <= max) return limpio
    const corte = limpio.slice(0, max)
    return corte.slice(0, Math.max(corte.lastIndexOf('.'), corte.lastIndexOf(';'), corte.lastIndexOf(',')) + 1 || max).trim()
}
