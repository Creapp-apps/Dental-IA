// Máquina de estados de la TV (pura): evento del canal → qué se ve. El componente solo dibuja.
import type { EventoPantalla, ItemPublico } from './pantalla-core'

export type ModoPantalla = 'reposo' | 'escuchando' | 'pensando' | 'respuesta' | 'agenda' | 'ocupacion' | 'paciente' | 'propuesta' | 'ejecutado'

export interface VistaPantalla {
    modo: ModoPantalla
    kind?: 'texto' | 'pregunta' | 'error'
    texto?: string
    transcripcion?: string
    opciones?: string[]
    fecha?: string
    items?: ItemPublico[]
    /** Paciente cuya ficha resumida se muestra (la TV la pide por /api/muela/ficha). */
    pacienteId?: string
    franjas?: Array<{ desde: string; hasta: string; profesional: string }>
    /** Instante (ms) en que se pasó a este modo; sirve para el regreso automático a reposo. */
    desde: number
    /** Último `seq` aplicado: los eventos viejos o repetidos se ignoran. */
    ultimoSeq: number
}

export const REPOSO: VistaPantalla = { modo: 'reposo', desde: 0, ultimoSeq: 0 }

/** Cuánto dura cada vista antes de volver a reposo (ms). Escuchar/propuesta duran más: hay una persona decidiendo. */
export const DURACION_MS: Record<Exclude<ModoPantalla, 'reposo'>, number> = {
    escuchando: 45_000,
    pensando: 20_000,
    respuesta: 14_000,
    agenda: 30_000,
    ocupacion: 30_000,
    paciente: 12_000,
    propuesta: 130_000, // la propuesta vence a los 2 min
    ejecutado: 15_000,
}

/** La ficha del paciente se mira mientras se lo atiende: queda mucho más que un aviso. Un comando nuevo la reemplaza. */
export const DURACION_FICHA_MS = 120_000

export type EventoConSeq = EventoPantalla & { seq: number }

export function reducirPantalla(v: VistaPantalla, e: EventoConSeq, ahoraMs: number): VistaPantalla {
    if (e.seq <= v.ultimoSeq) return v
    const base = { desde: ahoraMs, ultimoSeq: e.seq }
    switch (e.tipo) {
        case 'escuchando':
            return { ...base, modo: 'escuchando' }
        case 'cancelado':
            return { ...base, modo: 'reposo' }
        case 'pensando':
            return { ...base, modo: 'pensando', transcripcion: e.transcripcion }
        case 'respuesta':
            return { ...base, modo: 'respuesta', kind: e.kind, texto: e.texto, opciones: e.opciones, transcripcion: v.transcripcion }
        case 'agenda':
            return { ...base, modo: 'agenda', texto: e.texto, fecha: e.fecha, items: e.items, transcripcion: v.transcripcion }
        case 'ocupacion':
            return { ...base, modo: 'ocupacion', texto: e.texto, fecha: e.fecha, franjas: e.franjas, transcripcion: v.transcripcion }
        case 'paciente':
            return { ...base, modo: 'paciente', texto: e.texto, pacienteId: e.pacienteId, transcripcion: v.transcripcion }
        case 'propuesta':
            return { ...base, modo: 'propuesta', texto: e.texto, transcripcion: v.transcripcion }
        case 'ejecutado':
            return { ...base, modo: 'ejecutado', texto: e.texto, fecha: e.agenda?.fecha, items: e.agenda?.items, transcripcion: v.transcripcion }
        default:
            // Un evento de una versión más nueva que no conocemos: no rompe la pantalla.
            return v
    }
}

/** Si la vista actual ya cumplió su tiempo, vuelve a reposo (conservando el último seq). */
export function conVencimiento(v: VistaPantalla, ahoraMs: number): VistaPantalla {
    if (v.modo === 'reposo') return v
    const duracion = v.modo === 'paciente' && v.pacienteId ? DURACION_FICHA_MS : DURACION_MS[v.modo]
    return ahoraMs - v.desde >= duracion ? { ...REPOSO, desde: ahoraMs, ultimoSeq: v.ultimoSeq } : v
}
