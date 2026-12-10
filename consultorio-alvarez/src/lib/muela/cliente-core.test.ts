import { describe, it, expect } from 'vitest'
import { mensajeHttp, mensajeMicrofono, textoParaVoz, urlDestino } from './cliente-core'

describe('mensajeMicrofono', () => {
    const err = (name: string, message = '') => Object.assign(new Error(message), { name })
    it('permiso denegado: dice cómo habilitarlo', () => {
        expect(mensajeMicrofono(err('NotAllowedError'))).toMatch(/permiso/i)
        expect(mensajeMicrofono(err('SecurityError'))).toMatch(/permiso/i)
    })
    it('sin micrófono', () => {
        expect(mensajeMicrofono(err('NotFoundError'))).toMatch(/no encuentro un micr/i)
        expect(mensajeMicrofono(err('OverconstrainedError'))).toMatch(/no encuentro un micr/i)
    })
    it('micrófono ocupado por otra app', () => {
        expect(mensajeMicrofono(err('NotReadableError'))).toMatch(/otra app/i)
        expect(mensajeMicrofono(err('AbortError'))).toMatch(/otra app/i)
    })
    it('navegador sin soporte (típico de abrir el link dentro de otra app): indica abrirlo en Safari/Chrome', () => {
        expect(mensajeMicrofono(new Error('Tu navegador no permite grabar notas de voz'))).toMatch(/safari|chrome/i)
    })
    it('error desconocido: mensaje genérico con el nombre técnico para poder diagnosticar', () => {
        expect(mensajeMicrofono(err('RaroError'))).toMatch(/RaroError/)
        expect(mensajeMicrofono('algo')).toMatch(/escrib/i)
        expect(mensajeMicrofono(undefined)).toMatch(/escrib/i)
    })
    it.each(['NotAllowedError', 'NotFoundError', 'NotReadableError', 'RaroError'])('%s: siempre ofrece escribir el pedido', (n) => {
        expect(mensajeMicrofono(err(n))).toMatch(/escrib/i)
    })
})

describe('urlDestino', () => {
    it('agenda y paciente', () => {
        expect(urlDestino({ tipo: 'agenda', fecha: '2026-12-11' })).toBe('/agenda?fecha=2026-12-11&vista=dia')
        expect(urlDestino({ tipo: 'paciente', id: 'abc-123' })).toBe('/pacientes/abc-123')
    })
    it('escapa ids raros', () => expect(urlDestino({ tipo: 'paciente', id: 'a/b?c' })).toBe('/pacientes/a%2Fb%3Fc'))
})
describe('mensajeHttp', () => {
    it('usa el mensaje del servidor si existe en 403/429', () => {
        expect(mensajeHttp(429, 'Límite diario')).toBe('Límite diario')
        expect(mensajeHttp(401)).toMatch(/sesión/)
        expect(mensajeHttp(500)).toMatch(/problema/)
    })
})
describe('textoParaVoz', () => {
    it('limpia markdown y espacios', () => expect(textoParaVoz('**Hola**   mundo')).toBe('Hola mundo'))
    it('corta largo en un límite natural', () => {
        const largo = 'Uno dos tres. ' + 'x'.repeat(400)
        expect(textoParaVoz(largo, 50)).toBe('Uno dos tres.')
    })
})
