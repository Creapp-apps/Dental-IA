// Motor simulado de Muela: interpreta TEXTO con reglas, sin red ni API.
// Sirve para desarrollar y testear toda la cadena (rutas, tools, confirmación, pantalla,
// permisos) antes de enchufar el motor real (Gemini). También es el modo "escribir el
// comando" de la UI. No pretende entender lenguaje libre: cubre las frases típicas.

import { interpretarConfirmacion } from './confirmacion-core'
import { normHabla, resolverFecha, resolverHora } from './habla-core'
import { pareceAbuso } from './seguridad-core'
import { type EntradaMotor, type Llamada, type MotorMuela, type NombreTool, type RespuestaMotor } from './muela-core'

const norm = normHabla

// Compatibilidad: otros módulos y tests importaban estos parseadores desde acá.
export { resolverFecha, resolverHora }

const PALABRAS_CORTE = /\b(el|la|los|las|para|con|manana|pasado|hoy|lunes|martes|miercoles|jueves|viernes|sabado|domingo|a las|de la|que viene|una|un|turno|limpieza|consulta|extraccion|control|ortodoncia|endodoncia|blanqueamiento|urgencia|conducto|caries|arreglo|implante|protesis|radiografia)\b/
const DESPUES_DE_DE = /^(manana|hoy|pasado|lunes|martes|miercoles|jueves|viernes|sabado|domingo)$/

/** Nombre de paciente: lo que sigue a "a|para|de|paciente|señor|señora" hasta una palabra de corte. */
export function extraerPaciente(textoOriginal: string): string | null {
    const limpio = textoOriginal.replace(/[,.¿?¡!]/g, ' ').replace(/\s+/g, ' ').trim()
    const re = /\b(?:agend[aá]me?(?:\s+un\s+turno)?\s+(?:a|para)|agend[aá]|ponem[eo](?:\s+un\s+turno)?\s+(?:a|para)|turno\s+para|reserv[aá](?:\s+turno)?[^.]*?\bpara|reprogram[aá]\s+a|movele\s+el\s+turno\s+a|cancel[aá]me?\s+el\s+turno\s+d(?:el|e)|cancel[aá]\s+el\s+turno\s+d(?:el|e)|turno\s+d(?:el|e)|mostrame\s+la\s+ficha\s+d[ea]|abrime\s+(?:el\s+paciente)?|pas[aá]\s+el\s+turno\s+d[ea]|agend[aá]me\s+al|poneme\s+un\s+turno\s+a)\s+(?:(?:la|el)\s+)?(?:(?:se[ñn]or|se[ñn]ora|sr\.?|sra\.?|doctor|doctora)\s+)?(.+)$/i.exec(limpio)
    const resto = re?.[1]
    if (!resto) return null
    const palabras = resto.split(' ')
    if (norm(palabras[0] ?? '') === 'a' || norm(palabras[0] ?? '') === 'al') palabras.shift()
    const nombre: string[] = []
    if (palabras[0] && PALABRAS_CORTE.test(norm(palabras[0]))) return null
    for (let i = 0; i < palabras.length; i++) {
        const p = palabras[i]
        if (PALABRAS_CORTE.test(norm(p)) && nombre.length > 0) break
        // "Rodrigo Benítez de mañana": "de" corta solo si lo sigue una fecha
        if ((norm(p) === 'de' || norm(p) === 'del') && DESPUES_DE_DE.test(norm(palabras[i + 1] ?? ''))) break
        nombre.push(p)
    }
    const r = nombre.join(' ').trim()
    return r.length >= 3 ? r : null
}

const TRATAMIENTOS = ['urgencia', 'limpieza', 'extraccion', 'control', 'ortodoncia', 'endodoncia', 'blanqueamiento', 'consulta', 'conducto', 'caries', 'arreglo', 'implante', 'protesis', 'radiografia']

export function extraerTratamiento(textoNorm: string): string | null {
    for (const t of TRATAMIENTOS) if (new RegExp(`\\b${t}\\b`).test(textoNorm)) return t
    return null
}

export function extraerProfesional(textoNorm: string): string | null {
    const m = /\bcon (?:el|la) (?:doctor|doctora|dr|dra)\.?\s+([a-z]+)/.exec(textoNorm)
    return m ? m[1] : null
}


function llamada(nombre: NombreTool, args: Record<string, string | null | undefined>, transcripcion: string): Llamada {
    const limpio: Record<string, string> = { transcripcion }
    for (const [k, v] of Object.entries(args)) if (v) limpio[k] = v
    return { nombre, args: limpio }
}

export function interpretarTexto(texto: string, hoy: string): RespuestaMotor {
    const t = norm(texto)
    const transcripcion = texto.trim()
    const sin = (txt: string): RespuestaMotor => ({ transcripcion, texto: txt, llamadas: [] })

    if (pareceAbuso(texto)) return sin('Eso no lo puedo hacer. Solo agendo, reprogramo o cancelo turnos de a uno, y consulto la agenda.')

    // "sí" / "no" a una propuesta pendiente (el servidor decide si hay una).
    const decision = interpretarConfirmacion(texto)
    if (decision) return { transcripcion, llamadas: [llamada('responder_propuesta', { decision }, transcripcion)] }

    const fecha = resolverFecha(t, hoy)
    const hora = resolverHora(t)
    const paciente = extraerPaciente(texto)
    const tratamiento = extraerTratamiento(t)
    const profesional = extraerProfesional(t)

    if (/\bcancel[a-z]*\b|\bdar de baja\b|dado de baja/.test(t)) {
        // Pedido parcial: el SERVIDOR pregunta lo que falta y se acuerda del resto.
        return { transcripcion, llamadas: [llamada('cancelar_turno', { paciente, fecha, hora }, transcripcion)] }
    }
    if (/\b(reprogram|movel|mover|pasa el turno|pasame el turno)[a-z]*\b|\bpasa el turno\b/.test(t)) {
        // "pasá el turno de X del viernes PARA el lunes a las 18": antes de "para" = turno actual, después = nuevo horario.
        const corte = t.lastIndexOf(' para ')
        const antes = corte > -1 ? t.slice(0, corte) : ''
        const despues = corte > -1 ? t.slice(corte + 6) : t
        const fechaActual = antes ? resolverFecha(antes, hoy) : null
        const horaActual = antes ? resolverHora(antes) : null
        const fechaNueva = resolverFecha(despues, hoy)
        const horaNueva = resolverHora(despues)
        return { transcripcion, llamadas: [llamada('reprogramar_turno', { paciente, fecha: fechaNueva, hora: horaNueva, fecha_actual: fechaActual, hora_actual: horaActual }, transcripcion)] }
    }
    if (/\bagend(ame|ale|ar)\b|\bagenda (a|al|un|el|la|para)\b|\bponem[a-z]*\b|\breserv[a-z]*\b|\bturno para\b|\bun turno\b/.test(t) && !/\bque turnos\b/.test(t)) {
        return { transcripcion, llamadas: [llamada('agendar_turno', { paciente, fecha, hora, tratamiento, profesional }, transcripcion)] }
    }
    if (/\b(horarios? libres?|lugar|disponibilidad|libre)\b/.test(t)) {
        return { transcripcion, llamadas: [llamada('consultar_disponibilidad', { fecha, profesional }, transcripcion)] }
    }
    if (/\b(ficha|abrime|paciente)\b/.test(t) && paciente) {
        return { transcripcion, llamadas: [llamada('mostrar_paciente', { paciente }, transcripcion)] }
    }
    if (/\b(llevame|ir a)\b.*\bagenda\b/.test(t)) {
        return { transcripcion, llamadas: [llamada('mostrar_agenda', { fecha }, transcripcion)] }
    }
    if (/\b(turnos|agenda)\b/.test(t)) {
        const f = fecha ?? hoy
        return { transcripcion, llamadas: [llamada('ver_agenda', { fecha: f, profesional }, transcripcion)] }
    }
    if (/\b(hola|gracias|buen[oa]s?|como estas)\b/.test(t)) return sin('¡Hola! Soy Muela. Decime qué necesitás: agendar, reprogramar, cancelar o ver la agenda.')
    return sin('No te entendí. Probá con, por ejemplo: "agendame a Juan Pérez el viernes a las 19 para una limpieza".')
}

export const motorSimulado: MotorMuela = {
    nombre: 'simulado',
    async interpretar(entrada: EntradaMotor): Promise<RespuestaMotor> {
        if (entrada.audio && !entrada.texto) {
            return { transcripcion: '', texto: 'El motor simulado no entiende audio todavía. Escribí el comando.', llamadas: [] }
        }
        return interpretarTexto(entrada.texto ?? '', entrada.hoy)
    },
}
