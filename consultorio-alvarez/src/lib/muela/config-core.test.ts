import { describe, it, expect } from 'vitest'
import { esUuid, TOPE_MAXIMO, validarConfigMuela } from './config-core'

describe('validarConfigMuela', () => {
    it('acepta add-on con tope propio o vacío (default)', () => {
        expect(validarConfigMuela({ addon: true, topeDiario: 300 })).toEqual({ ok: true, addon: true, topeDiario: 300 })
        expect(validarConfigMuela({ addon: true, topeDiario: '300' })).toEqual({ ok: true, addon: true, topeDiario: 300 })
        for (const vacio of [null, undefined, '']) expect(validarConfigMuela({ addon: false, topeDiario: vacio })).toEqual({ ok: true, addon: false, topeDiario: null })
    })
    it.each([0, -1, 1.5, TOPE_MAXIMO + 1, 'abc', NaN, Infinity, {}, []])('rechaza un tope inválido (%s)', (t) => {
        expect(validarConfigMuela({ addon: true, topeDiario: t }).ok).toBe(false)
    })
    it('rechaza un add-on que no es booleano (no "true" como string)', () => {
        for (const a of ['true', 1, null, undefined]) expect(validarConfigMuela({ addon: a, topeDiario: null }).ok).toBe(false)
    })
    it('bordes: 1 y el máximo valen', () => {
        expect(validarConfigMuela({ addon: true, topeDiario: 1 }).ok).toBe(true)
        expect(validarConfigMuela({ addon: true, topeDiario: TOPE_MAXIMO }).ok).toBe(true)
    })
})

describe('esUuid', () => {
    it('valida formato', () => {
        expect(esUuid('11111111-1111-1111-1111-111111111111')).toBe(true)
        for (const x of ['x', '', null, "1' or '1'='1", '11111111-1111-1111-1111-11111111111']) expect(esUuid(x)).toBe(false)
    })
})
