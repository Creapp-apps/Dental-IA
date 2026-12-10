// Validación de la configuración de Muela que fija el SUPERADMIN por consultorio (pura).
import { MUELA_TOPE_DIARIO_DEFAULT } from './limites-core'

export const TOPE_MAXIMO = 100_000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const esUuid = (x: unknown): x is string => typeof x === 'string' && UUID.test(x)

export type ValidacionMuela = { ok: true; addon: boolean; topeDiario: number | null } | { ok: false; error: string }

/** `topeDiario` null/vacío = "usar el default". Si viene, entero entre 1 y 100.000. */
export function validarConfigMuela(entrada: { addon: unknown; topeDiario: unknown }): ValidacionMuela {
    if (typeof entrada.addon !== 'boolean') return { ok: false, error: 'El estado del add-on no es válido.' }
    const t = entrada.topeDiario
    if (t === null || t === undefined || t === '') return { ok: true, addon: entrada.addon, topeDiario: null }
    const n = typeof t === 'number' ? t : typeof t === 'string' ? Number(t) : NaN
    if (!Number.isInteger(n) || n < 1 || n > TOPE_MAXIMO) {
        return { ok: false, error: `El tope diario tiene que ser un número entero entre 1 y ${TOPE_MAXIMO.toLocaleString('es-AR')} (o vacío para usar el estándar de ${MUELA_TOPE_DIARIO_DEFAULT}).` }
    }
    return { ok: true, addon: entrada.addon, topeDiario: n }
}
