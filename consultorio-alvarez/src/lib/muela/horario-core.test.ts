import { describe, it, expect } from 'vitest'
import { avisoFueraDeHorario, diaDeLaSemana, franjasDelHorario, horarioEfectivoDelDia, type HorarioDia } from './horario-core'
import { rangoTurno } from './slot-core'

// viernes 2026-12-11 → dia 5
const GENERAL: HorarioDia[] = [{ dia: 5, activo: true, activo_manana: true, apertura_manana: '09:00', cierre_manana: '13:00', activo_tarde: true, apertura_tarde: '15:00', cierre_tarde: '19:00' }]
const aviso = (h: HorarioDia[] | null, hora: string, min = 30, prof: any = { id: 'p1' }, fecha = '2026-12-11') => {
    const r = rangoTurno(fecha, hora, min)
    return avisoFueraDeHorario(h, prof, 'Laura Pérez', fecha, r.inicioMs, r.finMs)
}

describe('horario', () => {
    it('día de la semana', () => expect(diaDeLaSemana('2026-12-11')).toBe(5))
    it('adentro de una franja → sin aviso', () => {
        expect(aviso(GENERAL, '10:00')).toBeNull()
        expect(aviso(GENERAL, '18:30')).toBeNull()
    })
    it('fuera de franja (almuerzo / noche)', () => {
        expect(aviso(GENERAL, '14:00')).toMatch(/fuera del horario de atención de Laura Pérez/)
        expect(aviso(GENERAL, '21:00')).toMatch(/fuera del horario/)
    })
    it('arranca adentro pero termina después del cierre', () => expect(aviso(GENERAL, '12:45', 30)).toMatch(/termina después del cierre \(13:00\)/))
    it('día que no atiende', () => {
        expect(aviso(GENERAL, '10:00', 30, { id: 'p1' }, '2026-12-12')).toMatch(/no atiende ese día/) // sábado, sin fila
        expect(aviso([{ dia: 5, activo: false }], '10:00')).toMatch(/no atiende ese día/)
    })
    it('horario propio del profesional pisa al general', () => {
        const hs: HorarioDia[] = [...GENERAL, { dia: 5, profesional_id: 'p1', activo: true, activo_manana: true, apertura_manana: '08:00', cierre_manana: '10:00', activo_tarde: false }]
        expect(aviso(hs, '09:00', 30, { id: 'p1' })).toBeNull()
        expect(aviso(hs, '11:00', 30, { id: 'p1' })).toMatch(/fuera del horario/)
        expect(aviso(hs, '11:00', 30, { id: 'p2' })).toBeNull() // otro prof usa el general
    })
    it('sin horarios configurados no opina', () => {
        expect(aviso(null, '03:00')).toBeNull()
        expect(aviso([], '03:00')).toBeNull()
    })
    it('modo fechas: solo las fechas marcadas', () => {
        const p = { id: 'p1', modo_disponibilidad: 'fechas', fechas_atencion: ['2026-12-11'], fechas_horario: { activo: true, activo_manana: true, apertura_manana: '10:00', cierre_manana: '12:00', activo_tarde: false } }
        expect(aviso(null, '10:30', 30, p)).toBeNull()
        expect(aviso(null, '13:00', 30, p)).toMatch(/fuera del horario/)
        expect(aviso(null, '10:30', 30, p, '2026-12-14')).toMatch(/no atiende ese día/)
    })
    it('formato legacy apertura/cierre', () => {
        const hs: HorarioDia[] = [{ dia: 5, activo: true, apertura: '09:00', cierre: '17:00' }]
        expect(franjasDelHorario(hs[0])).toEqual([['09:00', '17:00']])
        expect(aviso(hs, '16:00')).toBeNull()
        expect(horarioEfectivoDelDia(hs, { id: 'x' }, '2026-12-11')).toBeTruthy()
    })
})
