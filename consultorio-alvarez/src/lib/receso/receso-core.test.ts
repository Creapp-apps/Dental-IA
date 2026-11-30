import { describe, it, expect } from 'vitest'
import { enReceso, hoyEnAR, fechaReaperturaAR } from './receso-core'

describe('enReceso', () => {
  const r = { desde: '2026-12-18', hasta: '2027-01-03' }
  it('dentro del rango = true (primer día, día medio, último día)', () => {
    expect(enReceso(r, '2026-12-18')).toBe(true)
    expect(enReceso(r, '2026-12-25')).toBe(true)
    expect(enReceso(r, '2027-01-03')).toBe(true)
  })
  it('fuera del rango = false (día previo y día de reapertura)', () => {
    expect(enReceso(r, '2026-12-17')).toBe(false)
    expect(enReceso(r, '2027-01-04')).toBe(false)
  })
  it('rango parcial o vacío = false', () => {
    expect(enReceso({ desde: '2026-12-18', hasta: null }, '2026-12-20')).toBe(false)
    expect(enReceso({ desde: null, hasta: '2027-01-03' }, '2026-12-20')).toBe(false)
    expect(enReceso({ desde: null, hasta: null }, '2026-12-20')).toBe(false)
  })
})

describe('hoyEnAR', () => {
  it('23:30 UTC del 3 ene sigue siendo 2027-01-03 en AR (UTC-3 → 20:30)', () => {
    expect(hoyEnAR(new Date('2027-01-03T23:30:00Z'))).toBe('2027-01-03')
  })
  it('02:30 UTC del 4 ene es todavía 2027-01-03 en AR (23:30 del 3)', () => {
    expect(hoyEnAR(new Date('2027-01-04T02:30:00Z'))).toBe('2027-01-03')
  })
})

describe('fechaReaperturaAR', () => {
  it('formatea el día siguiente a hasta en es-AR', () => {
    expect(fechaReaperturaAR('2027-01-03')).toBe('lunes 4 de enero')
  })
  it('cruza límite de mes/año', () => {
    expect(fechaReaperturaAR('2026-12-31')).toBe('viernes 1 de enero')
  })
  it('null / malformado = null', () => {
    expect(fechaReaperturaAR(null)).toBeNull()
    expect(fechaReaperturaAR(undefined)).toBeNull()
    expect(fechaReaperturaAR('')).toBeNull()
    expect(fechaReaperturaAR('03/01/2027')).toBeNull()
    expect(fechaReaperturaAR('2027-13-45')).toBeNull()
  })
})
