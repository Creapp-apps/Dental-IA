import { describe, it, expect } from 'vitest'
import { evaluarLimites, MUELA_MAX_POR_MINUTO, MUELA_TOPE_DIARIO_DEFAULT, nivelUso, topeDiarioEfectivo, umbralAlcanzado, umbralAviso } from './limites-core'

describe('topeDiarioEfectivo', () => {
    it('usa el del consultorio si es válido', () => expect(topeDiarioEfectivo(120)).toBe(120))
    it.each([null, undefined, 0, -5, 1.5, NaN])('valor inválido (%s) → default', (v) => expect(topeDiarioEfectivo(v as number)).toBe(MUELA_TOPE_DIARIO_DEFAULT))
})

describe('evaluarLimites con tope por consultorio', () => {
    it('respeta el tope propio', () => {
        expect(evaluarLimites(0, 49, 50)).toBeNull()
        expect(evaluarLimites(0, 50, 50)).toMatch(/límite diario/)
    })
    it('el límite por minuto sigue valiendo', () => expect(evaluarLimites(MUELA_MAX_POR_MINUTO, 0, 9999)).toMatch(/rápido/))
    it('sin tope explícito usa el default', () => expect(evaluarLimites(0, MUELA_TOPE_DIARIO_DEFAULT)).toMatch(/límite diario/))
})

describe('umbrales', () => {
    it('el aviso está al 80 % redondeado hacia arriba', () => {
        expect(umbralAviso(500)).toBe(400)
        expect(umbralAviso(10)).toBe(8)
        expect(umbralAviso(7)).toBe(6)
    })
    it('nivelUso', () => {
        expect(nivelUso(399, 500)).toBe('normal')
        expect(nivelUso(400, 500)).toBe('aviso')
        expect(nivelUso(499, 500)).toBe('aviso')
        expect(nivelUso(500, 500)).toBe('limite')
        expect(nivelUso(900, 500)).toBe('limite')
    })
    it('umbralAlcanzado dispara UNA sola vez por umbral (igualdad exacta)', () => {
        const disparos = Array.from({ length: 12 }, (_, i) => umbralAlcanzado(i + 1, 10))
        expect(disparos.filter((d) => d === 'aviso')).toHaveLength(1)
        expect(disparos.filter((d) => d === 'limite')).toHaveLength(1)
        expect(disparos[7]).toBe('aviso') // comando 8 = 80 %
        expect(disparos[9]).toBe('limite') // comando 10 = 100 %
    })
    it('con un tope muy chico el aviso y el límite coinciden: gana el límite', () => {
        expect(umbralAlcanzado(1, 1)).toBe('limite')
        expect(umbralAlcanzado(2, 2)).toBe('limite')
    })
})
