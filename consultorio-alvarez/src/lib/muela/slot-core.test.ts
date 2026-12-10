import { describe, it, expect } from 'vitest'
import { aRango, rangoTurno, validarSlot } from './slot-core'

const AHORA = new Date('2026-12-09T15:00:00Z').getTime() // 12:00 AR

describe('rangoTurno', () => {
    it('hora argentina → UTC y duración', () => {
        const r = rangoTurno('2026-12-11', '19:00', 30)
        expect(r.inicio).toBe('2026-12-11T22:00:00.000Z')
        expect(r.fin).toBe('2026-12-11T22:30:00.000Z')
        expect(r.duracionMin).toBe(30)
    })
    it('sin duración usa 20 min', () => expect(rangoTurno('2026-12-11', '09:00', null).duracionMin).toBe(20))
})

const base = (r: ReturnType<typeof rangoTurno>, extra = {}) => ({
    fecha: '2026-12-11', inicioMs: r.inicioMs, finMs: r.finMs, profesionalId: 'p1', sillonCompartido: false,
    turnosExistentes: [], receso: {}, ahoraMs: AHORA, ...extra,
})

describe('validarSlot', () => {
    const r = rangoTurno('2026-12-11', '19:00', 30)
    it('libre → null', () => expect(validarSlot(base(r))).toBeNull())
    it('pasado', () => expect(validarSlot(base(rangoTurno('2026-12-09', '09:00', 30), { fecha: '2026-12-09' }))).toMatch(/pasó/))
    it('receso', () => expect(validarSlot(base(r, { receso: { desde: '2026-12-10', hasta: '2026-12-20' } }))).toMatch(/receso/))
    it('choca con el mismo profesional', () => {
        const t = aRango({ profesional_id: 'p1', fecha_inicio: '2026-12-11T22:15:00Z', fecha_fin: '2026-12-11T22:45:00Z' })
        expect(validarSlot(base(r, { turnosExistentes: [t] }))).toMatch(/profesional ya tiene/)
    })
    it('otro profesional no choca sin sillón compartido, sí con sillón compartido', () => {
        const t = aRango({ profesional_id: 'p2', fecha_inicio: '2026-12-11T22:00:00Z', fecha_fin: '2026-12-11T22:30:00Z' })
        expect(validarSlot(base(r, { turnosExistentes: [t] }))).toBeNull()
        expect(validarSlot(base(r, { turnosExistentes: [t], sillonCompartido: true }))).toMatch(/ocupado en la agenda/)
    })
    it('turnos pegados (fin = inicio) no chocan', () => {
        const t = aRango({ profesional_id: 'p1', fecha_inicio: '2026-12-11T21:30:00Z', fecha_fin: '2026-12-11T22:00:00Z' })
        expect(validarSlot(base(r, { turnosExistentes: [t] }))).toBeNull()
    })
})

describe('aRango', () => {
    it('sin fin o fin inválido usa 20 min', () => {
        expect(aRango({ profesional_id: null, fecha_inicio: '2026-12-11T22:00:00Z', fecha_fin: null }).endMs - new Date('2026-12-11T22:00:00Z').getTime()).toBe(20 * 60_000)
    })
})
