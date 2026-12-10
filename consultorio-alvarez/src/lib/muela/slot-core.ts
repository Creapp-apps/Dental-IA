// Validación pura de horarios para las escrituras de Muela.
// crearTurno/moverTurno NO validan choques (lo hace la UI); Muela sí, antes de proponer
// y de nuevo al confirmar (otra persona puede haber tomado el horario entremedio).
import { enReceso } from '@/lib/receso/receso-core'
import { slotColisiona, type TurnoRango } from '@/lib/disponibilidad/disponibilidad-core'

export const DURACION_DEFAULT_MIN = 20

/** Inicio/fin ISO de un turno dicho como fecha + hora argentina (UTC-3) + duración. */
export function rangoTurno(fecha: string, hora: string, duracionMin: number | null | undefined) {
    const min = duracionMin && duracionMin > 0 ? duracionMin : DURACION_DEFAULT_MIN
    const inicio = new Date(`${fecha}T${hora}:00-03:00`)
    const fin = new Date(inicio.getTime() + min * 60_000)
    return { inicio: inicio.toISOString(), fin: fin.toISOString(), inicioMs: inicio.getTime(), finMs: fin.getTime(), duracionMin: min }
}

export interface ChequeoSlot {
    fecha: string
    inicioMs: number
    finMs: number
    profesionalId: string
    sillonCompartido: boolean
    /** Turnos que ocupan agenda ese día (PENDIENTE/CONFIRMADO/EN_SALA), sin el que se está moviendo. */
    turnosExistentes: TurnoRango[]
    receso: { desde?: string | null; hasta?: string | null }
    ahoraMs: number
}

/** null si el horario es válido; si no, el motivo para decírselo al usuario. */
export function validarSlot(c: ChequeoSlot): string | null {
    if (enReceso(c.receso, c.fecha)) return 'El consultorio está en receso ese día.'
    if (c.inicioMs <= c.ahoraMs) return 'Ese horario ya pasó.'
    if (slotColisiona(c.turnosExistentes, c.inicioMs, c.finMs, c.profesionalId, c.sillonCompartido)) {
        return c.sillonCompartido ? 'Ese horario ya está ocupado en la agenda.' : 'Ese profesional ya tiene un turno en ese horario.'
    }
    return null
}

/** Turno de la base (con fechas ISO) → rango en ms para la colisión. */
export function aRango(t: { profesional_id: string | null; fecha_inicio: string; fecha_fin: string | null }): TurnoRango {
    const startMs = new Date(t.fecha_inicio).getTime()
    let endMs = t.fecha_fin ? new Date(t.fecha_fin).getTime() : startMs + DURACION_DEFAULT_MIN * 60_000
    if (endMs <= startMs) endMs = startMs + DURACION_DEFAULT_MIN * 60_000
    return { profesional_id: t.profesional_id, startMs, endMs }
}
