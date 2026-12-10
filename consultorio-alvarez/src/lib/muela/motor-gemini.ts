// Motor Gemini de Muela (audio o texto → llamada a herramienta). La lógica pura vive en motor-gemini-core.ts;
// acá solo hay red, reintentos y lectura de variables de entorno. Nunca se loguea el audio ni la key.
//   MUELA_MOTOR=gemini
//   MUELA_GEMINI_API_KEY  (o GEMINI_API_KEY como respaldo; conviene la propia para separar costos del OCR)
//   MUELA_MODELO          (default gemini-3.8-flash)
//   MUELA_THINKING        (low | medium | high | none; default low)

import type { MotorMuela, RespuestaMotor, EntradaMotor } from './muela-core'
import { construirPeticion, interpretarRespuesta, MODELO_POR_DEFECTO, type NivelPensamiento } from './motor-gemini-core'

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models'

export interface OpcionesGemini {
    apiKey: string
    modelo?: string
    thinking?: NivelPensamiento | null
    fetchFn?: typeof fetch
    /** Tope por intento (default 9 s). Con un reintento el peor caso es ~18 s, dentro del maxDuration de 30 s de la ruta. */
    timeoutMs?: number
    reintentoMs?: number
}

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function crearMotorGemini(op: OpcionesGemini): MotorMuela {
    const modelo = op.modelo ?? MODELO_POR_DEFECTO
    const f = op.fetchFn ?? fetch
    const timeoutMs = op.timeoutMs ?? 9_000
    const reintentoMs = op.reintentoMs ?? 400
    const url = `${BASE}/${encodeURIComponent(modelo)}:generateContent`

    async function llamar(cuerpo: object): Promise<{ ok: boolean; status: number; json: any; timeout?: boolean }> {
        let res: Response
        try {
            res = await f(url, {
                method: 'POST',
                headers: { 'content-type': 'application/json', 'x-goog-api-key': op.apiKey },
                body: JSON.stringify(cuerpo),
                signal: AbortSignal.timeout(timeoutMs),
            })
        } catch (e: any) {
            if (e?.name === 'TimeoutError' || e?.name === 'AbortError') return { ok: false, status: 0, json: null, timeout: true }
            throw new Error('No se pudo contactar a Gemini')
        }
        const json = await res.json().catch(() => null)
        return { ok: res.ok, status: res.status, json }
    }

    return {
        nombre: `gemini:${modelo}`,
        async interpretar(entrada: EntradaMotor): Promise<RespuestaMotor> {
            let thinking = op.thinking === undefined ? ('low' as NivelPensamiento) : op.thinking
            let reintentado = false
            for (;;) {
                const r = await llamar(construirPeticion(entrada, { thinking }))
                if (r.ok) return interpretarRespuesta(r.json, entrada.audio ? undefined : entrada.texto)

                // Gemini a veces tarda 10–20 s en un pedido que normalmente responde en 3–4 s (picos al azar del lado de
                // Google, medidos en el spike). Un segundo intento casi siempre entra rápido: un solo reintento por timeout.
                if (r.timeout) {
                    if (!reintentado) {
                        reintentado = true
                        continue
                    }
                    throw new Error('Gemini tardó demasiado en responder')
                }

                const mensaje = String(r.json?.error?.message ?? '').replaceAll(op.apiKey, '[key]').slice(0, 200)
                // El modelo elegido puede no soportar el nivel de thinking: se reintenta una vez sin él.
                if (r.status === 400 && thinking && /thinking/i.test(mensaje)) {
                    thinking = null
                    continue
                }
                // Sobrecarga momentánea: un reintento corto; después, error.
                if ((r.status === 429 || r.status >= 500) && !reintentado) {
                    reintentado = true
                    await dormir(reintentoMs)
                    continue
                }
                throw new Error(`Gemini respondió ${r.status}: ${mensaje}`)
            }
        },
    }
}

const NIVELES: readonly string[] = ['low', 'medium', 'high']

export function motorGeminiDesdeEnv(env: Record<string, string | undefined> = process.env, fetchFn?: typeof fetch): MotorMuela {
    const apiKey = env.MUELA_GEMINI_API_KEY || env.GEMINI_API_KEY
    if (!apiKey) throw new Error('Falta MUELA_GEMINI_API_KEY (o GEMINI_API_KEY) para el motor Gemini.')
    const t = env.MUELA_THINKING
    const thinking: NivelPensamiento | null = t === undefined ? 'low' : t === '' || t.toLowerCase() === 'none' ? null : NIVELES.includes(t) ? (t as NivelPensamiento) : 'low'
    return crearMotorGemini({ apiKey, modelo: env.MUELA_MODELO || MODELO_POR_DEFECTO, thinking, fetchFn })
}
