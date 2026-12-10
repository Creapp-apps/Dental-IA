import { describe, it, expect } from 'vitest'
import { mensajeHttp, textoParaVoz, urlDestino } from './cliente-core'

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
