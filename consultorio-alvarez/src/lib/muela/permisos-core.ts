// Quién puede escribir (agendar / mover / cancelar) con Muela. Puro.
//  - admin / superadmin: siempre (usa las acciones de siempre).
//  - profesional: SOLO si el consultorio activó `muela_profesionales_agendan`, y solo sobre lo suyo:
//      · agendar    → paciente asignado a él (pacientes.profesional_id) y en SU agenda
//      · mover/cancelar → turno de SU agenda
//  El servidor revalida todo esto contra la base al proponer Y al confirmar; esto es solo la regla.
import type { NombreTool } from './muela-core'

export type TipoEscritura = Extract<NombreTool, 'agendar_turno' | 'reprogramar_turno' | 'cancelar_turno'>

export type Permiso = { ok: true; modo: 'admin' | 'profesional' } | { ok: false; motivo: string }

export interface EntradaPermiso {
    rol: string
    esSuperadmin: boolean
    flagProfesionales: boolean
    profesionalId: string | null
    tipo: TipoEscritura
    /** Si se pasa (aunque sea null), se evalúa. Undefined = todavía no se sabe, no se evalúa. */
    pacienteProfesionalId?: string | null
    turnoProfesionalId?: string | null
}

export function permisoEscritura(e: EntradaPermiso): Permiso {
    if (e.rol === 'admin' || e.esSuperadmin) return { ok: true, modo: 'admin' }
    if (e.rol !== 'profesional') return { ok: false, motivo: 'No tenés permiso para hacer cambios en la agenda.' }

    if (!e.flagProfesionales) return { ok: false, motivo: 'Tu consultorio no habilitó que los profesionales agenden por voz. Pedíselo a administración. Igual puedo mostrarte la agenda.' }
    if (!e.profesionalId) return { ok: false, motivo: 'Tu usuario no está vinculado a un profesional, así que no puedo tocar la agenda.' }

    if (e.tipo === 'agendar_turno' && e.pacienteProfesionalId !== undefined && e.pacienteProfesionalId !== e.profesionalId) {
        return { ok: false, motivo: 'Ese paciente no está entre tus pacientes asignados. Solo puedo agendar a los tuyos.' }
    }
    if (e.tipo !== 'agendar_turno' && e.turnoProfesionalId !== undefined && e.turnoProfesionalId !== e.profesionalId) {
        return { ok: false, motivo: 'Ese turno no es de tu agenda.' }
    }
    return { ok: true, modo: 'profesional' }
}
