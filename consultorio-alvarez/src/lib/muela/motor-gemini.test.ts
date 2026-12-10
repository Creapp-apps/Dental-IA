import { describe, it, expect, vi } from 'vitest'
import { crearMotorGemini, motorGeminiDesdeEnv } from './motor-gemini'
import type { EntradaMotor } from './muela-core'

const KEY = 'clave-secreta-de-prueba-123'
const entrada: EntradaMotor = { hoy: '2026-12-09', diaSemana: 'miércoles', system: 'SYS', audio: { mime: 'audio/ogg', base64: 'QUJD' } }
const ok = (parts: unknown[]) => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts } }], usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 40 } }) })
const falla = (status: number, message: string) => ({ ok: false, status, json: async () => ({ error: { message } }) })
const llamadaVerAgenda = ok([{ functionCall: { name: 'ver_agenda', args: { transcripcion: 'qué turnos hay mañana', fecha: '2026-12-10' } } }])

const motor = (fetchFn: unknown, extra = {}) => crearMotorGemini({ apiKey: KEY, fetchFn: fetchFn as typeof fetch, reintentoMs: 0, ...extra })

describe('crearMotorGemini', () => {
    it('llama al modelo configurado con la key en el header (nunca en la URL) y devuelve la interpretación', async () => {
        const f = vi.fn().mockResolvedValue(llamadaVerAgenda)
        const m = motor(f, { modelo: 'gemini-3.5-flash' })
        const r = await m.interpretar(entrada)
        const [url, init] = f.mock.calls[0]
        expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent')
        expect(String(url)).not.toContain(KEY)
        expect(init.headers['x-goog-api-key']).toBe(KEY)
        expect(init.method).toBe('POST')
        expect(r.llamadas).toEqual([{ nombre: 'ver_agenda', args: { transcripcion: 'qué turnos hay mañana', fecha: '2026-12-10' } }])
        expect(r.uso).toEqual({ tokensIn: 1000, tokensOut: 40 })
        expect(m.nombre).toBe('gemini:gemini-3.5-flash')
    })
    it('manda el pedido con herramientas, mode ANY y el system del orquestador', async () => {
        const f = vi.fn().mockResolvedValue(llamadaVerAgenda)
        await motor(f).interpretar(entrada)
        const body = JSON.parse(f.mock.calls[0][1].body)
        expect(body.systemInstruction.parts[0].text).toBe('SYS')
        expect(body.toolConfig.functionCallingConfig.mode).toBe('ANY')
        expect(body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'low' })
    })
    it('un error de Google se informa con estado y mensaje, sin filtrar la key', async () => {
        const f = vi.fn().mockResolvedValue(falla(403, `API key not valid ${KEY}`))
        const e = await motor(f).interpretar(entrada).catch((x) => x as Error)
        expect(e).toBeInstanceOf(Error)
        expect((e as Error).message).toMatch(/403/)
        expect((e as Error).message).not.toContain(KEY)
    })
    it('reintenta UNA vez ante 503/429 y sigue si la segunda sale bien', async () => {
        const f = vi.fn().mockResolvedValueOnce(falla(503, 'overloaded')).mockResolvedValueOnce(llamadaVerAgenda)
        const r = await motor(f).interpretar(entrada)
        expect(f).toHaveBeenCalledTimes(2)
        expect(r.llamadas).toHaveLength(1)
    })
    it('si falla las dos veces con 5xx, error (no reintenta sin fin)', async () => {
        const f = vi.fn().mockResolvedValue(falla(500, 'boom'))
        await expect(motor(f).interpretar(entrada)).rejects.toThrow(/500/)
        expect(f).toHaveBeenCalledTimes(2)
    })
    it('un 400/403 no se reintenta', async () => {
        const f = vi.fn().mockResolvedValue(falla(400, 'pedido inválido'))
        await expect(motor(f).interpretar(entrada)).rejects.toThrow(/400/)
        expect(f).toHaveBeenCalledTimes(1)
    })
    it('si el modelo no soporta el nivel de thinking, reintenta una vez sin thinkingConfig', async () => {
        const f = vi.fn().mockResolvedValueOnce(falla(400, 'Thinking level LOW is not supported for this model')).mockResolvedValueOnce(llamadaVerAgenda)
        const r = await motor(f).interpretar(entrada)
        expect(f).toHaveBeenCalledTimes(2)
        expect(JSON.parse(f.mock.calls[1][1].body).generationConfig.thinkingConfig).toBeUndefined()
        expect(r.llamadas).toHaveLength(1)
    })
    it('timeout dos veces seguidas → error claro (un solo reintento)', async () => {
        const f = vi.fn().mockRejectedValue(Object.assign(new Error('timeout'), { name: 'TimeoutError' }))
        await expect(motor(f).interpretar(entrada)).rejects.toThrow(/tard/i)
        expect(f).toHaveBeenCalledTimes(2)
    })
    it('un pico de latencia (timeout) se rescata con el reintento', async () => {
        const f = vi.fn().mockRejectedValueOnce(Object.assign(new Error('timeout'), { name: 'TimeoutError' })).mockResolvedValueOnce(llamadaVerAgenda)
        const r = await motor(f).interpretar(entrada)
        expect(f).toHaveBeenCalledTimes(2)
        expect(r.llamadas).toHaveLength(1)
    })
    it('timeout seguido de 503 no reintenta más de una vez en total', async () => {
        const f = vi.fn().mockRejectedValueOnce(Object.assign(new Error('timeout'), { name: 'TimeoutError' })).mockResolvedValue(falla(503, 'overloaded'))
        await expect(motor(f).interpretar(entrada)).rejects.toThrow(/503/)
        expect(f).toHaveBeenCalledTimes(2)
    })
    it('falla de red → error claro sin detalles internos', async () => {
        const f = vi.fn().mockRejectedValue(new TypeError(`fetch failed ${KEY}`))
        const e = await motor(f).interpretar(entrada).catch((x) => x as Error)
        expect((e as Error).message).not.toContain(KEY)
    })
    it('respuesta de texto: transcripción de lo escrito, sin llamadas', async () => {
        const f = vi.fn().mockResolvedValue(ok([{ functionCall: { name: 'responder', args: { transcripcion: 'hola', texto: '¡Hola!' } } }]))
        const r = await motor(f).interpretar({ hoy: '2026-12-09', diaSemana: 'miércoles', system: 'SYS', texto: 'hola' })
        expect(r).toMatchObject({ transcripcion: 'hola', texto: '¡Hola!', llamadas: [] })
    })
})

describe('motorGeminiDesdeEnv', () => {
    it('sin ninguna key → error claro (nunca cae a otro motor)', () => {
        expect(() => motorGeminiDesdeEnv({})).toThrow(/MUELA_GEMINI_API_KEY/)
    })
    it('prefiere MUELA_GEMINI_API_KEY y cae a GEMINI_API_KEY', async () => {
        const f = vi.fn().mockResolvedValue(llamadaVerAgenda)
        await motorGeminiDesdeEnv({ MUELA_GEMINI_API_KEY: 'propia', GEMINI_API_KEY: 'otra' }, f as unknown as typeof fetch).interpretar(entrada)
        expect(f.mock.calls[0][1].headers['x-goog-api-key']).toBe('propia')
        const g = vi.fn().mockResolvedValue(llamadaVerAgenda)
        await motorGeminiDesdeEnv({ GEMINI_API_KEY: 'otra' }, g as unknown as typeof fetch).interpretar(entrada)
        expect(g.mock.calls[0][1].headers['x-goog-api-key']).toBe('otra')
    })
    it('modelo por defecto gemini-3.8-flash y configurable con MUELA_MODELO', () => {
        expect(motorGeminiDesdeEnv({ MUELA_GEMINI_API_KEY: 'k' }).nombre).toBe('gemini:gemini-3.8-flash')
        expect(motorGeminiDesdeEnv({ MUELA_GEMINI_API_KEY: 'k', MUELA_MODELO: 'gemini-3.5-flash-lite' }).nombre).toBe('gemini:gemini-3.5-flash-lite')
    })
    it.each([
        [undefined, 'low'],
        ['medium', 'medium'],
        ['none', undefined],
        ['', undefined],
        ['basura', 'low'],
    ])('MUELA_THINKING=%s → %s', async (valor, esperado) => {
        const f = vi.fn().mockResolvedValue(llamadaVerAgenda)
        const env: Record<string, string> = { MUELA_GEMINI_API_KEY: 'k' }
        if (valor !== undefined) env.MUELA_THINKING = valor
        await motorGeminiDesdeEnv(env, f as unknown as typeof fetch).interpretar(entrada)
        const cfg = JSON.parse(f.mock.calls[0][1].body).generationConfig.thinkingConfig
        expect(cfg?.thinkingLevel).toBe(esperado)
    })
})
