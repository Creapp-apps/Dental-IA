// Límites de uso de Muela (puro). El conteo real sale de muela_log.

export const MUELA_MAX_POR_MINUTO = 20
export const MUELA_TOPE_DIARIO_DEFAULT = 500
/** Compatibilidad: el tope diario por defecto. */
export const MUELA_MAX_POR_DIA_TENANT = MUELA_TOPE_DIARIO_DEFAULT
/** A partir de este porcentaje del tope diario se avisa al consultorio. */
export const MUELA_AVISO_PORCENTAJE = 0.8

export type NivelUso = 'normal' | 'aviso' | 'limite'

/** Tope diario del consultorio: el que fijó el superadmin, o el de la app si no hay uno válido. */
export function topeDiarioEfectivo(valorTenant: number | null | undefined): number {
    return typeof valorTenant === 'number' && Number.isInteger(valorTenant) && valorTenant > 0 ? valorTenant : MUELA_TOPE_DIARIO_DEFAULT
}

/** null si puede seguir; si no, el mensaje para mostrar. */
export function evaluarLimites(enUltimoMinuto: number, enElDiaTenant: number, topeDiario: number = MUELA_TOPE_DIARIO_DEFAULT): string | null {
    if (enUltimoMinuto >= MUELA_MAX_POR_MINUTO) return 'Vas muy rápido. Esperá un minuto y probá de nuevo.'
    if (enElDiaTenant >= topeDiario) return 'El consultorio llegó al límite diario de comandos de Muela. Mañana vuelve a estar disponible.'
    return null
}

export function umbralAviso(tope: number): number {
    return Math.ceil(tope * MUELA_AVISO_PORCENTAJE)
}

export function nivelUso(usadosHoy: number, tope: number): NivelUso {
    if (usadosHoy >= tope) return 'limite'
    if (usadosHoy >= umbralAviso(tope)) return 'aviso'
    return 'normal'
}

/**
 * ¿Este comando (el número `totalTrasComando` del día) cruzó un umbral justo ahora? Se compara por IGUALDAD:
 * como el contador solo sube, cada umbral se cruza una única vez por día y no hace falta guardar "ya avisé".
 */
export function umbralAlcanzado(totalTrasComando: number, tope: number): 'aviso' | 'limite' | null {
    if (totalTrasComando === tope) return 'limite'
    if (totalTrasComando === umbralAviso(tope)) return 'aviso'
    return null
}
