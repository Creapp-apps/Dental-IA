// Formateo de lecturas para Muela (puro): agenda del día y ocupación. Devuelve texto hablable
// (para la voz) y datos estructurados (para la pantalla). Nunca incluye teléfono/DNI/notas.

import { diaSemanaES } from './muela-core'

export interface TurnoLectura {
    fecha_inicio: string
    fecha_fin: string
    estado?: string | null
    paciente?: { nombre?: string | null; apellido?: string | null } | null
    profesional?: { nombre?: string | null; apellido?: string | null } | null
    tipo_tratamiento?: { nombre?: string | null } | null
}

export interface ItemAgenda {
    hora: string
    horaFin: string
    paciente: string
    tratamiento: string
    profesional: string
    estado: string
}

const ESTADOS_OCULTOS = new Set(['CANCELADO', 'CANCELADA'])
const ESTADOS_OCUPAN = new Set(['PENDIENTE', 'CONFIRMADO', 'EN_SALA'])

export function horaAR(iso: string): string {
    return new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso))
}

const nombreCompleto = (p?: { nombre?: string | null; apellido?: string | null } | null) => [p?.nombre, p?.apellido].filter(Boolean).join(' ').trim()

export function aItemsAgenda(turnos: TurnoLectura[]): ItemAgenda[] {
    return [...turnos]
        .filter((t) => !ESTADOS_OCULTOS.has(String(t.estado ?? '').toUpperCase()))
        .sort((a, b) => a.fecha_inicio.localeCompare(b.fecha_inicio))
        .map((t) => ({
            hora: horaAR(t.fecha_inicio),
            horaFin: horaAR(t.fecha_fin),
            paciente: nombreCompleto(t.paciente) || 'Sin paciente',
            tratamiento: t.tipo_tratamiento?.nombre ?? '',
            profesional: nombreCompleto(t.profesional),
            estado: String(t.estado ?? ''),
        }))
}

export function encabezadoDia(fecha: string, hoy: string): string {
    const [, m, d] = fecha.split('-')
    const dia = `${diaSemanaES(fecha)} ${d}/${m}`
    return fecha === hoy ? `Hoy, ${dia}` : dia
}

const MAX_EN_VOZ = 8

export function textoAgenda(items: ItemAgenda[], fecha: string, hoy: string, profesional?: string): string {
    const cuando = encabezadoDia(fecha, hoy)
    const de = profesional ? ` de ${profesional}` : ''
    if (items.length === 0) return `${cuando}${de}: no hay turnos.`
    const lineas = items.slice(0, MAX_EN_VOZ).map((i) => `${i.hora} ${i.paciente}${i.tratamiento ? ` (${i.tratamiento})` : ''}`)
    const resto = items.length > MAX_EN_VOZ ? `, y ${items.length - MAX_EN_VOZ} más` : ''
    return `${cuando}${de}: ${items.length === 1 ? '1 turno' : `${items.length} turnos`}. ${lineas.join('; ')}${resto}.`
}

export interface Franja {
    desde: string
    hasta: string
    profesional: string
}

/** Franjas OCUPADAS del día (turnos que bloquean el sillón). Los huecos libres reales se calculan con disponibilidad-core en Fase 3. */
export function franjasOcupadas(turnos: TurnoLectura[]): Franja[] {
    return [...turnos]
        .filter((t) => ESTADOS_OCUPAN.has(String(t.estado ?? '').toUpperCase()))
        .sort((a, b) => a.fecha_inicio.localeCompare(b.fecha_inicio))
        .map((t) => ({ desde: horaAR(t.fecha_inicio), hasta: horaAR(t.fecha_fin), profesional: nombreCompleto(t.profesional) }))
}

export function textoOcupacion(franjas: Franja[], fecha: string, hoy: string, profesional?: string): string {
    const cuando = encabezadoDia(fecha, hoy)
    const de = profesional ? ` de ${profesional}` : ''
    if (franjas.length === 0) return `${cuando}${de}: no hay turnos ocupados, el día está libre.`
    return `${cuando}${de}, horarios ocupados: ${franjas.slice(0, MAX_EN_VOZ).map((f) => `${f.desde} a ${f.hasta}`).join('; ')}${franjas.length > MAX_EN_VOZ ? ', y más' : ''}.`
}
