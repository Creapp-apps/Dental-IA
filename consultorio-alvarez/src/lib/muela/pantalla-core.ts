// Pantalla espejo de Muela (TV del consultorio): qué viaja por el canal y cómo se redacta. Puro.
//
// PRIVACIDAD — la TV la puede ver un paciente sentado en la sala:
//  * El canal NUNCA lleva teléfono, DNI, email, notas ni datos clínicos (los tipos de acá no tienen esos campos
//    y `itemsPublicos` elige explícitamente qué copiar). La ficha resumida del paciente que se está atendiendo
//    (TV dentro del consultorio, decisión del 2026-12-10) la pide la TV por /api/muela/ficha: por el canal solo viaja el id.
//  * En las listas de turnos los pacientes salen abreviados ("Juan C."): se ve que hay turnos, no de quién.
//    Solo se muestra completo el turno que se acaba de agendar/mover (el del paciente del que se habla).
//  * La transcripción es lo que el personal le dijo a Muela; se muestra a propósito (es parte de la demo),
//    pero se tapan secuencias largas de dígitos y emails por si dictan un DNI o un teléfono.
import type { ItemAgenda, Franja } from './lecturas-core'
import type { RespuestaMuela } from './tipos'

export interface ItemPublico {
    hora: string
    horaFin: string
    /** Abreviado ("Juan C.") salvo el turno resaltado. */
    paciente: string
    tratamiento: string
    profesional: string
    resaltado?: boolean
}

export type EventoPantalla =
    | { tipo: 'escuchando' }
    | { tipo: 'cancelado' }
    | { tipo: 'pensando'; transcripcion?: string }
    | { tipo: 'respuesta'; kind: 'texto' | 'pregunta' | 'error'; texto: string; opciones?: string[] }
    | { tipo: 'agenda'; texto: string; fecha: string; items: ItemPublico[] }
    | { tipo: 'ocupacion'; texto: string; fecha: string; franjas: Array<{ desde: string; hasta: string; profesional: string }> }
    /** `pacienteId`: la TV (dentro del consultorio) pide la ficha resumida por la ruta /api/muela/ficha; por el canal viaja solo el id. */
    | { tipo: 'paciente'; texto: string; pacienteId?: string }
    | { tipo: 'propuesta'; texto: string }
    | { tipo: 'ejecutado'; texto: string; agenda?: { fecha: string; items: ItemPublico[] } }

/** Nombre y apellido → "Nombre A.". Una sola palabra queda igual; vacío → "Paciente". */
export function abreviarNombre(completo: string | null | undefined): string {
    const partes = (completo ?? '').trim().split(/\s+/).filter(Boolean)
    if (partes.length === 0) return 'Paciente'
    if (partes.length === 1) return partes[0]
    const apellido = partes[partes.length - 1]
    return `${partes[0]} ${apellido[0].toUpperCase()}.`
}

/** Tapa números largos (DNI, teléfono) y emails de un texto dictado. */
export function redactarTranscripcion(t: string | null | undefined, max = 200): string {
    const limpio = (t ?? '')
        .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '•••')
        .replace(/\+?\d[\d\s().-]{5,}\d/g, (m) => (m.replace(/\D/g, '').length >= 6 ? '•••' : m))
        .replace(/\s+/g, ' ')
        .trim()
    return limpio.length > max ? `${limpio.slice(0, max - 1)}…` : limpio
}

/** Copia SOLO los campos mostrables y abrevia pacientes (salvo el turno resaltado). */
export function itemsPublicos(items: ItemAgenda[], resaltarHora?: string): ItemPublico[] {
    return items.map((i) => {
        const resaltado = !!resaltarHora && i.hora === resaltarHora
        return {
            hora: i.hora,
            horaFin: i.horaFin,
            paciente: resaltado ? i.paciente : abreviarNombre(i.paciente),
            tratamiento: i.tratamiento,
            profesional: i.profesional,
            ...(resaltado ? { resaltado: true } : {}),
        }
    })
}

/**
 * RespuestaMuela → evento para la TV. `agendaDelDia` son los turnos de la fecha de destino (el servidor los
 * trae cuando hace falta mostrar la agenda tras navegar o ejecutar).
 */
export function aEventoPantalla(r: RespuestaMuela, agendaDelDia?: ItemAgenda[]): EventoPantalla {
    switch (r.tipo) {
        case 'texto':
            return { tipo: 'respuesta', kind: 'texto', texto: r.texto }
        case 'pregunta':
            return { tipo: 'respuesta', kind: 'pregunta', texto: r.texto, ...(r.opciones?.length ? { opciones: r.opciones } : {}) }
        case 'error':
            return { tipo: 'respuesta', kind: 'error', texto: r.texto }
        case 'agenda':
            return { tipo: 'agenda', texto: r.texto, fecha: r.fecha, items: itemsPublicos(r.items) }
        case 'ocupacion':
            return { tipo: 'ocupacion', texto: r.texto, fecha: r.fecha, franjas: r.franjas.map((f: Franja) => ({ desde: f.desde, hasta: f.hasta, profesional: f.profesional })) }
        case 'propuesta':
            return { tipo: 'propuesta', texto: r.texto }
        case 'navegar':
            if (r.destino.tipo === 'agenda') {
                return { tipo: 'agenda', texto: r.texto, fecha: r.destino.fecha, items: itemsPublicos(agendaDelDia ?? []) }
            }
            // Por el canal viaja SOLO el id: los datos de la ficha los pide la TV (con su sesión) a /api/muela/ficha,
            // que valida consultorio y add-on y devuelve únicamente la ficha resumida (ver ficha-tv-core.ts).
            return { tipo: 'paciente', texto: r.texto, pacienteId: r.destino.id }
        case 'ejecutado': {
            const fecha = r.destino?.tipo === 'agenda' ? r.destino.fecha : undefined
            return {
                tipo: 'ejecutado',
                texto: r.texto,
                ...(fecha && agendaDelDia ? { agenda: { fecha, items: itemsPublicos(agendaDelDia, r.resaltarHora) } } : {}),
            }
        }
    }
}

/** Texto que la TV lee en voz alta (sin símbolos, acotado). */
export function textoParaVozTV(e: EventoPantalla): string | null {
    switch (e.tipo) {
        case 'respuesta':
        case 'agenda':
        case 'ocupacion':
        case 'paciente':
        case 'propuesta':
        case 'ejecutado':
            return e.texto.replace(/[*_`#]/g, '').replace(/\s+/g, ' ').trim().slice(0, 280)
        default:
            return null
    }
}
