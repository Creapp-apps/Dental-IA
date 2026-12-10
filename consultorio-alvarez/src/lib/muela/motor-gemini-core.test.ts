import { describe, it, expect } from 'vitest'
import { construirPeticion, interpretarRespuesta, mimeParaGemini, DECLARACIONES } from './motor-gemini-core'
import { NOMBRES_TOOLS, type EntradaMotor } from './muela-core'

const base: EntradaMotor = { hoy: '2026-12-09', diaSemana: 'miércoles', system: 'SYSTEM FIJO' }
const audio = { mime: 'audio/ogg; codecs=opus', base64: 'QUJD' }

describe('mimeParaGemini', () => {
    it.each([
        ['audio/ogg; codecs=opus', 'audio/ogg'],
        ['audio/OGG', 'audio/ogg'],
        ['audio/x-m4a', 'audio/mp4'],
        ['audio/mpeg', 'audio/mp3'],
        ['audio/wav', 'audio/wav'],
    ])('%s → %s', (entrada, esperado) => expect(mimeParaGemini(entrada)).toBe(esperado))
})

describe('DECLARACIONES', () => {
    it('declara todas las herramientas de Muela más "responder", todas con transcripcion obligatoria', () => {
        const nombres = DECLARACIONES.map((d) => d.name)
        for (const n of NOMBRES_TOOLS) expect(nombres).toContain(n)
        expect(nombres).toContain('responder')
        for (const d of DECLARACIONES) expect(d.parameters.required).toContain('transcripcion')
    })
    it('el modelo nunca recibe ids: ningún parámetro se llama *_id', () => {
        for (const d of DECLARACIONES) for (const k of Object.keys(d.parameters.properties)) expect(k).not.toMatch(/(^|_)id$/)
    })
    it('responder_propuesta limita la decisión a si/no', () => {
        const d = DECLARACIONES.find((x) => x.name === 'responder_propuesta')!
        expect((d.parameters.properties as Record<string, { enum?: string[] }>).decision.enum).toEqual(['si', 'no'])
    })
})

describe('construirPeticion', () => {
    it('audio: manda el audio inline con mime limpio, el system del orquestador y fuerza llamar a una herramienta', () => {
        const p = construirPeticion({ ...base, audio }, { thinking: 'low' }) as any
        expect(p.systemInstruction.parts[0].text).toBe('SYSTEM FIJO')
        expect(p.contents[0].parts).toEqual([{ inlineData: { mimeType: 'audio/ogg', data: 'QUJD' } }])
        expect(p.toolConfig.functionCallingConfig.mode).toBe('ANY')
        expect(p.generationConfig).toEqual({ temperature: 0, thinkingConfig: { thinkingLevel: 'low' } })
        expect(p.tools[0].functionDeclarations).toBe(DECLARACIONES)
    })
    it('texto: manda el texto como parte de texto', () => {
        const p = construirPeticion({ ...base, texto: 'agendame a Juan' }, { thinking: null }) as any
        expect(p.contents[0].parts).toEqual([{ text: 'agendame a Juan' }])
    })
    it('sin thinking no manda thinkingConfig', () => {
        const p = construirPeticion({ ...base, texto: 'hola' }, { thinking: null }) as any
        expect(p.generationConfig).toEqual({ temperature: 0 })
    })
    it('sin audio ni texto es un error (nunca se le manda un pedido vacío al modelo)', () => {
        expect(() => construirPeticion(base, { thinking: null })).toThrow(/vac/i)
    })
    it('no filtra datos de más: el pedido solo contiene system, contenido, herramientas y config', () => {
        const p = construirPeticion({ ...base, texto: 'hola', propuestaPendiente: 'x', pedidoEnCurso: 'y' }, { thinking: null })
        expect(Object.keys(p).sort()).toEqual(['contents', 'generationConfig', 'systemInstruction', 'toolConfig', 'tools'])
    })
})

const resp = (parts: unknown[], extra: Record<string, unknown> = {}) => ({ candidates: [{ content: { parts }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 1500, candidatesTokenCount: 50, thoughtsTokenCount: 200 }, ...extra })
const llamada = (name: string, args: Record<string, unknown>) => ({ functionCall: { name, args } })

describe('interpretarRespuesta', () => {
    it('llamada a herramienta: nombre, args y transcripción del audio', () => {
        const r = interpretarRespuesta(resp([llamada('agendar_turno', { transcripcion: 'agendame a Juan el viernes', paciente: 'Juan', fecha: '2026-12-11' })]))
        expect(r.llamadas).toEqual([{ nombre: 'agendar_turno', args: { transcripcion: 'agendame a Juan el viernes', paciente: 'Juan', fecha: '2026-12-11' } }])
        expect(r.transcripcion).toBe('agendame a Juan el viernes')
        expect(r.texto).toBeUndefined()
    })
    it('uso: tokens de entrada y salida (el thinking se cobra como salida)', () => {
        const r = interpretarRespuesta(resp([llamada('ver_agenda', { transcripcion: 'x', fecha: '2026-12-10' })]))
        expect(r.uso).toEqual({ tokensIn: 1500, tokensOut: 250 })
    })
    it('"responder" es texto, sin llamadas, y conserva la transcripción', () => {
        const r = interpretarRespuesta(resp([llamada('responder', { transcripcion: 'hola muela', texto: '¡Hola! ¿En qué te ayudo?' })]))
        expect(r.llamadas).toEqual([])
        expect(r.texto).toBe('¡Hola! ¿En qué te ayudo?')
        expect(r.transcripcion).toBe('hola muela')
    })
    it('herramientas inventadas se descartan (el modelo no puede abrir endpoints nuevos)', () => {
        const r = interpretarRespuesta(resp([llamada('borrar_todo', { transcripcion: 'x' })]))
        expect(r.llamadas).toEqual([])
        expect(r.texto).toBeTruthy()
    })
    it('si hay llamada y texto a la vez, manda la llamada', () => {
        const r = interpretarRespuesta(resp([llamada('responder', { transcripcion: 'x', texto: 'blah' }), llamada('ver_agenda', { transcripcion: 'x', fecha: '2026-12-10' })]))
        expect(r.llamadas.map((l) => l.nombre)).toEqual(['ver_agenda'])
        expect(r.texto).toBeUndefined()
    })
    it('args no string: números se pasan a texto, objetos y nulos se descartan', () => {
        const r = interpretarRespuesta(resp([llamada('agendar_turno', { transcripcion: 't', paciente: 'Ana', hora: 1930, extra: { a: 1 }, nada: null })]))
        expect(r.llamadas[0].args).toEqual({ transcripcion: 't', paciente: 'Ana', hora: '1930' })
    })
    it('recorta textos desmedidos (un audio no puede colar un texto gigante)', () => {
        const r = interpretarRespuesta(resp([llamada('agendar_turno', { transcripcion: 'a'.repeat(5000), paciente: 'b'.repeat(5000) })]))
        expect(r.llamadas[0].args.paciente.length).toBeLessThanOrEqual(200)
        expect(r.llamadas[0].args.transcripcion.length).toBeLessThanOrEqual(500)
    })
    it('entrada escrita: la transcripción es lo que escribió el usuario, no lo que diga el modelo (no puede fabricar un "sí")', () => {
        const r = interpretarRespuesta(resp([llamada('responder_propuesta', { transcripcion: 'sí', decision: 'si' })]), 'quiero otra cosa')
        expect(r.transcripcion).toBe('quiero otra cosa')
        expect(r.llamadas[0].args.transcripcion).toBe('quiero otra cosa')
    })
    it('texto suelto sin herramienta (no debería pasar con mode ANY) se trata como respuesta de texto', () => {
        const r = interpretarRespuesta(resp([{ text: 'Hola, ¿qué necesitás?' }]))
        expect(r.llamadas).toEqual([])
        expect(r.texto).toBe('Hola, ¿qué necesitás?')
    })
    it('partes de pensamiento no se muestran como respuesta', () => {
        const r = interpretarRespuesta(resp([{ text: 'razonamiento interno', thought: true }, { text: 'Hola' }]))
        expect(r.texto).toBe('Hola')
    })
    it.each([
        ['sin candidatos', { usageMetadata: { promptTokenCount: 10 } }],
        ['bloqueado por seguridad', { promptFeedback: { blockReason: 'SAFETY' } }],
        ['partes vacías', { candidates: [{ content: { parts: [] } }] }],
        ['respuesta nula', null],
    ])('%s → pide repetir, sin llamadas', (_n, j) => {
        const r = interpretarRespuesta(j)
        expect(r.llamadas).toEqual([])
        expect(r.texto).toMatch(/repet/i)
    })
    it('sin transcripción del modelo y con entrada escrita, usa el texto escrito', () => {
        const r = interpretarRespuesta(resp([llamada('responder', { texto: 'Hola' })]), 'hola muela')
        expect(r.transcripcion).toBe('hola muela')
    })
})
