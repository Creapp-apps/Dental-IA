import { describe, it, expect } from 'vitest'
import { promoVigente, rangoPromoTexto, validarLeadPromo, claveSesionPromo } from './promo-core'

describe('promoVigente', () => {
  const base = { activa: true, desde: '2026-12-01', hasta: '2026-12-31' }
  it('vigente dentro del rango (primer día, medio, último)', () => {
    expect(promoVigente(base, '2026-12-01')).toBe(true)
    expect(promoVigente(base, '2026-12-15')).toBe(true)
    expect(promoVigente(base, '2026-12-31')).toBe(true)
  })
  it('no vigente fuera del rango', () => {
    expect(promoVigente(base, '2026-11-30')).toBe(false)
    expect(promoVigente(base, '2027-01-01')).toBe(false)
  })
  it('no vigente si no está activa, aunque las fechas coincidan', () => {
    expect(promoVigente({ ...base, activa: false }, '2026-12-15')).toBe(false)
    expect(promoVigente({ ...base, activa: null }, '2026-12-15')).toBe(false)
  })
  it('rango incompleto = no vigente (nunca queda abierta sin fin)', () => {
    expect(promoVigente({ activa: true, desde: '2026-12-01', hasta: null }, '2026-12-15')).toBe(false)
    expect(promoVigente({ activa: true, desde: null, hasta: '2026-12-31' }, '2026-12-15')).toBe(false)
  })
})

describe('rangoPromoTexto', () => {
  it('formatea DD/MM sin pasar por Date', () => {
    expect(rangoPromoTexto('2026-12-01', '2026-12-31')).toBe('Del 01/12 al 31/12')
  })
  it('devuelve vacío si falta una fecha o es inválida', () => {
    expect(rangoPromoTexto(null, '2026-12-31')).toBe('')
    expect(rangoPromoTexto('2026-12-01', 'x')).toBe('')
  })
})

describe('validarLeadPromo', () => {
  it('acepta nombre y teléfono argentino válido y normaliza', () => {
    const r = validarLeadPromo({ nombre: '  Ana Pérez ', telefono: '341 555 1234' })
    expect(r).toEqual({ ok: true, nombre: 'Ana Pérez', telefono: '543415551234' })
  })
  it('rechaza nombre vacío o demasiado corto', () => {
    expect(validarLeadPromo({ nombre: ' ', telefono: '3415551234' }).ok).toBe(false)
    expect(validarLeadPromo({ nombre: 'A', telefono: '3415551234' }).ok).toBe(false)
  })
  it('rechaza teléfono basura', () => {
    expect(validarLeadPromo({ nombre: 'Ana', telefono: '1' }).ok).toBe(false)
    expect(validarLeadPromo({ nombre: 'Ana', telefono: '' }).ok).toBe(false)
  })
  it('recorta nombres larguísimos', () => {
    const r = validarLeadPromo({ nombre: 'x'.repeat(300), telefono: '3415551234' })
    expect(r.ok && r.nombre.length).toBe(80)
  })
})

describe('claveSesionPromo', () => {
  it('cambia si cambia la promo, así una promo nueva vuelve a mostrarse', () => {
    const a = claveSesionPromo('Blanqueamiento', '2026-12-01', '2026-12-31')
    const b = claveSesionPromo('Brackets', '2026-12-01', '2026-12-31')
    expect(a).not.toBe(b)
    expect(a).toBe(claveSesionPromo('Blanqueamiento', '2026-12-01', '2026-12-31'))
  })
})
