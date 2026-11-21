import { describe, test, expect } from 'vitest'
import { transicionValida } from '@/lib/marketing/funnel'

describe('transicionValida', () => {
    test('nuevo -> calificado válido', () => { expect(transicionValida('nuevo', 'calificado')).toBe(true) })
    test('nuevo -> venta válido (salto adelante)', () => { expect(transicionValida('nuevo', 'venta')).toBe(true) })
    test('venta -> nuevo inválido', () => { expect(transicionValida('venta', 'nuevo')).toBe(false) })
    test('cita -> calificado inválido', () => { expect(transicionValida('cita', 'calificado')).toBe(false) })
    test('cualquiera -> perdido válido', () => {
        for (const e of ['nuevo', 'calificado', 'cita', 'venta'] as const) expect(transicionValida(e, 'perdido')).toBe(true)
    })
    test('perdido -> cualquiera inválido', () => {
        for (const e of ['nuevo', 'calificado', 'cita', 'venta'] as const) expect(transicionValida('perdido', e)).toBe(false)
    })
    test('mismo estado inválido', () => { expect(transicionValida('cita', 'cita')).toBe(false) })
})
