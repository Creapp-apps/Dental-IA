// Núcleo puro del motor Gemini de Muela: arma el pedido y lee la respuesta. Sin red ni variables de entorno.
// El modelo solo INTERPRETA: devuelve una llamada a herramienta con texto (nombres, fechas dichas). El servidor
// valida, resuelve ids, chequea permisos y confirma con el usuario. Acá además se cierra todo lo que el modelo
// pueda devolver de más: herramientas inventadas, textos desmedidos, "sí" fabricados.

import { esNombreTool, type EntradaMotor, type Llamada, type RespuestaMotor } from './muela-core'

/** Modelo por defecto: el que mejor rindió en el spike (comprensión de audio es-AR + herramientas). Se cambia con MUELA_MODELO. */
export const MODELO_POR_DEFECTO = 'gemini-3.8-flash'

/** "minimal" no lo soportan los Flash 3.x. null = no mandar thinkingConfig. */
export type NivelPensamiento = 'low' | 'medium' | 'high'

const MAX_ARG = 200
const MAX_TRANSCRIPCION = 500
const MENSAJE_REPETIR = 'No pude interpretar el pedido. ¿Me lo repetís?'

const T = (description: string) => ({ type: 'STRING', description })
const conTranscripcion = (properties: Record<string, unknown>, required: string[] = []) => ({
    type: 'OBJECT',
    properties: { transcripcion: T('Lo que entendiste del pedido, textual'), ...properties },
    required: ['transcripcion', ...required],
})

/**
 * Herramientas que ve el modelo. Solo "transcripcion" (y "decision"/"texto") son obligatorios: si falta paciente,
 * fecha, hora o tratamiento se llama igual con lo que sí se entendió y el servidor pregunta lo que falta.
 * "responder" existe para que SIEMPRE haya una llamada (y por lo tanto una transcripción) incluso cuando toca
 * preguntar, rechazar o charlar.
 */
export const DECLARACIONES = [
    { name: 'agendar_turno', description: 'Propone agendar un turno NUEVO. Llamala aunque falten datos: completá lo que sí dijeron.', parameters: conTranscripcion({ paciente: T('Nombre y apellido tal como lo dijeron'), fecha: T('YYYY-MM-DD'), hora: T('HH:MM en 24 h'), tratamiento: T('Tratamiento dicho por el usuario; omitilo si no lo dijeron'), profesional: T('Profesional si lo dijeron') }) },
    { name: 'reprogramar_turno', description: 'Propone mover un turno existente de un paciente. fecha/hora son el horario NUEVO.', parameters: conTranscripcion({ paciente: T('Paciente'), fecha: T('Nueva fecha YYYY-MM-DD'), hora: T('Nueva hora HH:MM'), fecha_actual: T('Fecha del turno actual si la dijeron YYYY-MM-DD'), hora_actual: T('Hora del turno actual si la dijeron HH:MM') }) },
    { name: 'cancelar_turno', description: 'Propone cancelar el turno de un paciente.', parameters: conTranscripcion({ paciente: T('Paciente'), fecha: T('Fecha del turno a cancelar YYYY-MM-DD'), hora: T('Hora del turno si la dijeron HH:MM') }) },
    { name: 'ver_agenda', description: 'LEE los turnos de un día y los dice en la respuesta ("qué turnos tengo", "cómo viene la agenda"). Sin día = hoy.', parameters: conTranscripcion({ fecha: T('YYYY-MM-DD'), profesional: T('Profesional si lo dijeron') }) },
    { name: 'consultar_disponibilidad', description: 'Consulta los horarios de un día ("tenés lugar", "qué horarios hay"). No agenda nada.', parameters: conTranscripcion({ fecha: T('YYYY-MM-DD'), profesional: T('Profesional si lo dijeron') }) },
    { name: 'mostrar_paciente', description: 'Abre la ficha de un paciente en pantalla.', parameters: conTranscripcion({ paciente: T('Paciente') }) },
    { name: 'mostrar_agenda', description: 'NAVEGA la pantalla a la agenda de una fecha ("llevame a la agenda", "abrí la agenda del martes").', parameters: conTranscripcion({ fecha: T('YYYY-MM-DD') }) },
    { name: 'responder_propuesta', description: 'Responde sí o no a una propuesta pendiente de confirmar. Solo si hay una propuesta pendiente.', parameters: conTranscripcion({ decision: { type: 'STRING', enum: ['si', 'no'], description: 'si o no' } }, ['decision']) },
    { name: 'responder', description: 'Respondé en texto: pregunta de lo que falta, rechazo de lo que no podés hacer, saludo o charla. No ejecuta nada.', parameters: conTranscripcion({ texto: T('Respuesta breve en español rioplatense') }, ['texto']) },
]

/** Gemini acepta ogg/mp3/wav/aac/flac/aiff: se limpia el "; codecs=opus" y se mapean los alias comunes. */
export function mimeParaGemini(mime: string): string {
    const base = mime.split(';')[0].trim().toLowerCase()
    if (base === 'audio/x-m4a') return 'audio/mp4'
    if (base === 'audio/mpeg') return 'audio/mp3'
    return base
}

export function construirPeticion(entrada: EntradaMotor, opciones: { thinking: NivelPensamiento | null }): object {
    const parts: object[] = []
    if (entrada.audio) parts.push({ inlineData: { mimeType: mimeParaGemini(entrada.audio.mime), data: entrada.audio.base64 } })
    if (entrada.texto) parts.push({ text: entrada.texto })
    if (parts.length === 0) throw new Error('El pedido llegó vacío: no hay audio ni texto')
    return {
        systemInstruction: { parts: [{ text: entrada.system }] },
        contents: [{ role: 'user', parts }],
        tools: [{ functionDeclarations: DECLARACIONES }],
        toolConfig: { functionCallingConfig: { mode: 'ANY' } },
        generationConfig: { temperature: 0, ...(opciones.thinking ? { thinkingConfig: { thinkingLevel: opciones.thinking } } : {}) },
    }
}

function aTextos(crudo: unknown): Record<string, string> {
    const out: Record<string, string> = {}
    if (!crudo || typeof crudo !== 'object') return out
    for (const [k, v] of Object.entries(crudo as Record<string, unknown>)) {
        if (typeof v === 'string' || typeof v === 'number') out[k] = String(v).slice(0, k === 'transcripcion' ? MAX_TRANSCRIPCION : MAX_ARG)
    }
    return out
}

/**
 * Lee la respuesta de generateContent. `textoEntrada` es lo que escribió el usuario (modo escribir): en ese caso
 * la transcripción es SU texto, no lo que diga el modelo, así el modelo no puede fabricar un "sí" ni alterar el pedido.
 */
export function interpretarRespuesta(json: any, textoEntrada?: string): RespuestaMotor {
    const uso = {
        tokensIn: json?.usageMetadata?.promptTokenCount as number | undefined,
        tokensOut: json?.usageMetadata ? (json.usageMetadata.candidatesTokenCount ?? 0) + (json.usageMetadata.thoughtsTokenCount ?? 0) : undefined,
    }
    const vacio = (): RespuestaMotor => ({ transcripcion: textoEntrada ?? '', texto: MENSAJE_REPETIR, llamadas: [], uso })

    const parts: any[] = json?.candidates?.[0]?.content?.parts
    if (!Array.isArray(parts) || parts.length === 0) return vacio()

    let transcripcion = ''
    let textoRespuesta = ''
    const llamadas: Llamada[] = []
    for (const p of parts) {
        const fc = p?.functionCall
        if (fc && typeof fc.name === 'string') {
            const args = aTextos(fc.args)
            if (!transcripcion && args.transcripcion) transcripcion = args.transcripcion
            if (fc.name === 'responder') {
                if (!textoRespuesta && args.texto) textoRespuesta = args.texto
            } else if (esNombreTool(fc.name)) {
                llamadas.push({ nombre: fc.name, args })
            }
        } else if (typeof p?.text === 'string' && !p.thought && !textoRespuesta) {
            textoRespuesta = p.text.trim()
        }
    }

    if (textoEntrada !== undefined) {
        transcripcion = textoEntrada
        for (const l of llamadas) l.args.transcripcion = textoEntrada.slice(0, MAX_TRANSCRIPCION)
    }
    if (llamadas.length > 0) return { transcripcion, llamadas, uso }
    return { transcripcion, texto: textoRespuesta || MENSAJE_REPETIR, llamadas: [], uso }
}
