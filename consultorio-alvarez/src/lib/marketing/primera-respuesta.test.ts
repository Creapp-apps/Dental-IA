import { describe, test, expect } from 'vitest'
import { ultimos8, mismoTelefono } from './primera-respuesta'

describe('teléfono', () => {
    test('ultimos8 ignora separadores y prefijos', () => {
        expect(ultimos8('+54 9 11 2345-6789')).toBe('23456789')
    })
    test('mismoTelefono con formatos distintos', () => {
        expect(mismoTelefono('5491123456789', '011 2345-6789')).toBe(true)
    })
    test('distinto o corto -> false', () => {
        expect(mismoTelefono('5491123456789', '5491123456780')).toBe(false)
        expect(mismoTelefono('123', '123')).toBe(false)
        expect(mismoTelefono(null, '5491123456789')).toBe(false)
    })
})
