import type { EstadoFunnel } from './atribucion'

// Orden del embudo. `perdido` queda afuera: es terminal y alcanzable desde cualquiera.
const ORDEN: Record<Exclude<EstadoFunnel, 'perdido'>, number> = {
    nuevo: 0,
    calificado: 1,
    cita: 2,
    venta: 3,
}

/**
 * Avance válido del embudo: sólo hacia adelante, `perdido` desde cualquier
 * estado, y de `perdido` no se vuelve. Mismo estado -> inválido (no-op).
 * Vive acá y no en actions/ porque un archivo 'use server' sólo puede exportar
 * funciones async.
 */
export function transicionValida(desde: EstadoFunnel, hacia: EstadoFunnel): boolean {
    if (desde === hacia) return false
    if (desde === 'perdido') return false
    if (hacia === 'perdido') return true
    return ORDEN[hacia] > ORDEN[desde]
}
