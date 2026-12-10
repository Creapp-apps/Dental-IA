import { describe, it, expect } from 'vitest'
import { diasEntre, diaSemanaES, esFechaISO, esHoraHHMM, resumenPropuesta, sumarDias, validarArgs } from './muela-core'

const HOY = '2026-12-09' // miércoles

describe('fechas', () => {
    it('valida fechas reales', () => {
        expect(esFechaISO('2026-12-09')).toBe(true)
        expect(esFechaISO('2026-02-30')).toBe(false)
        expect(esFechaISO('09/12/2026')).toBe(false)
    })
    it('valida horas', () => {
        expect(esHoraHHMM('19:00')).toBe(true)
        expect(esHoraHHMM('24:00')).toBe(false)
        expect(esHoraHHMM('9:00')).toBe(false)
    })
    it('suma días y cruza meses', () => {
        expect(sumarDias('2026-12-30', 3)).toBe('2027-01-02')
        expect(diasEntre(HOY, '2026-12-16')).toBe(7)
        expect(diaSemanaES(HOY)).toBe('miércoles')
    })
})

describe('validarArgs', () => {
    it('acepta agendar completo', () => {
        const r = validarArgs('agendar_turno', { paciente: ' Juan Caserli ', fecha: '2026-12-11', hora: '19:00', tratamiento: 'limpieza', transcripcion: 'x' }, HOY)
        expect(r.ok).toBe(true)
        if (r.ok) expect(r.args.paciente).toBe('Juan Caserli')
    })
    it('rechaza agendar sin tratamiento (siempre se pregunta)', () => {
        const r = validarArgs('agendar_turno', { paciente: 'Juan', fecha: '2026-12-11', hora: '19:00' }, HOY)
        expect(r).toEqual({ ok: false, error: 'Falta tratamiento', campo: 'tratamiento' })
    })
    it('rechaza fecha pasada al agendar pero no al ver agenda', () => {
        expect(validarArgs('agendar_turno', { paciente: 'J', fecha: '2026-12-01', hora: '10:00', tratamiento: 'c' }, HOY).ok).toBe(false)
        expect(validarArgs('ver_agenda', { fecha: '2026-12-01' }, HOY).ok).toBe(true)
    })
    it('rechaza fecha imposible, hora mala y horizonte lejano', () => {
        expect(validarArgs('ver_agenda', { fecha: '2026-02-30' }, HOY).ok).toBe(false)
        expect(validarArgs('agendar_turno', { paciente: 'J', fecha: '2026-12-11', hora: '25:00', tratamiento: 'c' }, HOY).ok).toBe(false)
        expect(validarArgs('ver_agenda', { fecha: '2028-01-01' }, HOY).ok).toBe(false)
    })
    it('ignora args no-string (no confía en el modelo)', () => {
        const r = validarArgs('ver_agenda', { fecha: '2026-12-10', extra: { x: 1 } as unknown as string }, HOY)
        expect(r.ok).toBe(true)
        if (r.ok) expect(r.args).toEqual({ fecha: '2026-12-10' })
    })
})

describe('resumenPropuesta', () => {
    it('arma frases legibles', () => {
        expect(resumenPropuesta('agendar_turno', { paciente: 'Juan Caserli', fecha: '2026-12-11', hora: '19:00', tratamiento: 'limpieza' }))
            .toBe('Agendo a Juan Caserli el viernes 11/12 a las 19:00 para limpieza.')
        expect(resumenPropuesta('cancelar_turno', { paciente: 'Ana', fecha: '2026-12-10' })).toBe('Cancelo el turno de Ana del jueves 10/12.')
    })
})
