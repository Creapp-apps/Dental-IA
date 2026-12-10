import { describe, it, expect } from 'vitest'
import { armarFichaTV, edadAR, esUuid, etiquetaFecha, fechaAR, type CrudoFicha } from './ficha-tv-core'

// "Ahora" fijo: jueves 2026-12-10 14:00 hora Argentina (17:00Z).
const AHORA = '2026-12-10T17:00:00Z'

const crudo = (extra: Partial<CrudoFicha> = {}): CrudoFicha => ({
    paciente: { nombre: 'Juan Sebastian', apellido: 'Maza', fecha_nacimiento: '1990-12-11', nro_historia_clinica: 1234, odontograma_tipo: 'ADULTO' },
    turnos: [],
    historial: [],
    piezas: [],
    ...extra,
})

describe('fechaAR / edadAR', () => {
    it('fechaAR usa la hora de Argentina (a las 01:00Z del 11 todavía es 10 en AR)', () => {
        expect(fechaAR('2026-12-11T01:00:00Z')).toBe('2026-12-10')
        expect(fechaAR('2026-12-11T04:00:00Z')).toBe('2026-12-11')
    })
    it('edad: todavía no cumplió años este año → resta uno', () => {
        expect(edadAR('1990-12-11', '2026-12-10')).toBe(35)
        expect(edadAR('1990-12-10', '2026-12-10')).toBe(36)
    })
    it('sin fecha de nacimiento o inválida → null', () => {
        expect(edadAR(null, '2026-12-10')).toBeNull()
        expect(edadAR('basura', '2026-12-10')).toBeNull()
    })
})

describe('armarFichaTV', () => {
    it('datos básicos: nombre completo, edad y número de historia como texto', () => {
        const f = armarFichaTV(crudo(), AHORA)
        expect(f).toMatchObject({ nombre: 'Juan Sebastian Maza', edad: 35, nroHistoria: '1234', odontogramaTipo: 'ADULTO' })
    })

    it('PRIVACIDAD: aunque el origen traiga DNI, teléfono, email, dirección o notas, no salen en la ficha', () => {
        const sucio = crudo({
            paciente: { nombre: 'Ana', apellido: 'Paz', fecha_nacimiento: '2000-01-01', nro_historia_clinica: 7, odontograma_tipo: 'ADULTO', dni: '30111222', telefono: '2235551234', email: 'ana@x.com', direccion: 'Calle 1', notas_internas: 'secreto', obra_social: 'OSDE' } as never,
            piezas: [{ pieza: '11', estado: 'CARIES', cara: 'top', notas: 'nota privada', updated_by: 'x' } as never],
            historial: [{ fecha: '2026-11-01', observaciones: 'ok', procedimiento_realizado: 'Limpieza', piezas_tratadas: ['11'], presupuesto: 99999, profesional: { nombre: 'Laura', apellido: 'Pérez', matricula: 'MP1' } } as never],
            turnos: [{ fecha_inicio: '2026-12-12T13:00:00Z', fecha_fin: '2026-12-12T13:30:00Z', estado: 'CONFIRMADO', paciente_id: 'p', notas: 'x', profesional: { nombre: 'Laura', apellido: 'Pérez' }, tipo_tratamiento: { nombre: 'Control', color: '#fff' } } as never],
        })
        const texto = JSON.stringify(armarFichaTV(sucio, AHORA))
        for (const prohibido of ['30111222', '2235551234', 'ana@x.com', 'Calle 1', 'secreto', 'OSDE', 'nota privada', '99999', 'MP1', 'paciente_id']) {
            expect(texto).not.toContain(prohibido)
        }
    })

    it('próximos turnos: solo futuros, sin cancelados, ordenados, máximo 3', () => {
        const t = (inicio: string, estado: string, trat = 'Control') => ({ fecha_inicio: inicio, fecha_fin: inicio, estado, profesional: { nombre: 'Laura', apellido: 'Pérez' }, tipo_tratamiento: { nombre: trat } })
        const f = armarFichaTV(crudo({ turnos: [
            t('2026-12-20T13:00:00Z', 'CONFIRMADO', 'D'),
            t('2026-12-11T13:00:00Z', 'PENDIENTE', 'A'),
            t('2026-12-15T13:00:00Z', 'CANCELADO', 'X'),
            t('2026-12-12T13:00:00Z', 'CONFIRMADO', 'B'),
            t('2026-12-13T13:00:00Z', 'CONFIRMADO', 'C'),
            t('2026-12-01T13:00:00Z', 'ATENDIDO', 'Pasado'),
        ] }), AHORA)
        expect(f.proximosTurnos.map((x) => x.tratamiento)).toEqual(['A', 'B', 'C'])
        expect(f.proximosTurnos[0]).toEqual({ fecha: '2026-12-11', hora: '10:00', tratamiento: 'A', profesional: 'Laura Pérez' })
    })

    it('último turno: el atendido más reciente en el pasado', () => {
        const t = (inicio: string, estado: string, trat: string) => ({ fecha_inicio: inicio, fecha_fin: inicio, estado, tipo_tratamiento: { nombre: trat } })
        const f = armarFichaTV(crudo({ turnos: [
            t('2026-11-01T13:00:00Z', 'ATENDIDO', 'Viejo'),
            t('2026-12-03T13:00:00Z', 'ATENDIDO', 'Reciente'),
            t('2026-12-05T13:00:00Z', 'AUSENTE', 'No vino'),
            t('2026-12-20T13:00:00Z', 'CONFIRMADO', 'Futuro'),
        ] }), AHORA)
        expect(f.ultimoTurno?.tratamiento).toBe('Reciente')
        expect(armarFichaTV(crudo(), AHORA).ultimoTurno).toBeNull()
    })

    it('historia clínica: la más reciente primero, máximo 5, textos recortados', () => {
        const h = (fecha: string, n: number) => ({ fecha, observaciones: 'o'.repeat(n), procedimiento_realizado: 'P'.repeat(n), piezas_tratadas: ['11', '12'], profesional: { nombre: 'Laura', apellido: 'Pérez' } })
        const f = armarFichaTV(crudo({ historial: [
            h('2026-01-01', 10), h('2026-06-01', 10), h('2026-03-01', 10), h('2026-12-01', 1000), h('2026-09-01', 10), h('2026-10-01', 10), h('2026-02-01', 10),
        ] }), AHORA)
        expect(f.historial).toHaveLength(5)
        expect(f.historial.map((x) => x.fecha)).toEqual(['2026-12-01', '2026-10-01', '2026-09-01', '2026-06-01', '2026-03-01'])
        expect(f.historial[0].observaciones.length).toBeLessThanOrEqual(240)
        expect(f.historial[0].procedimiento.length).toBeLessThanOrEqual(120)
        expect(f.historial[0]).toMatchObject({ profesional: 'Laura Pérez', piezas: ['11', '12'] })
    })

    it('historia con campos vacíos no rompe', () => {
        const f = armarFichaTV(crudo({ historial: [{ fecha: '2026-11-01', observaciones: null, procedimiento_realizado: null, piezas_tratadas: null, profesional: null }] }), AHORA)
        expect(f.historial[0]).toEqual({ fecha: '2026-11-01', procedimiento: '', observaciones: '', piezas: [], profesional: '' })
    })

    it('odontograma: solo pieza/estado/cara; un tipo raro cae en ADULTO', () => {
        const f = armarFichaTV(crudo({
            paciente: { nombre: 'A', apellido: 'B', fecha_nacimiento: null, nro_historia_clinica: null, odontograma_tipo: 'RARO' },
            piezas: [{ pieza: '11', estado: 'CARIES', cara: 'top' }, { pieza: '12', estado: 'AUSENTE', cara: null }],
        }), AHORA)
        expect(f.odontogramaTipo).toBe('ADULTO')
        expect(f.piezas).toEqual([{ pieza: '11', estado: 'CARIES', cara: 'top' }, { pieza: '12', estado: 'AUSENTE', cara: null }])
        expect(f.edad).toBeNull()
        expect(f.nroHistoria).toBeNull()
    })
})

describe('etiquetaFecha', () => {
    it('día abreviado y día/mes', () => {
        expect(etiquetaFecha('2026-12-11')).toBe('vie 11/12')
        expect(etiquetaFecha('2026-12-10')).toBe('jue 10/12')
    })
    it('algo que no es fecha se devuelve igual (no rompe la TV)', () => {
        expect(etiquetaFecha('mañana')).toBe('mañana')
    })
})

describe('esUuid', () => {
    it('acepta un UUID (mayúsculas o minúsculas) y rechaza todo lo demás', () => {
        expect(esUuid('11111111-2222-4333-8444-555555555555')).toBe(true)
        expect(esUuid('AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE')).toBe(true)
        for (const mal of ['', 'no-es-uuid', '11111111-2222-4333-8444-55555555555', "11111111-2222-4333-8444-555555555555'; drop", ' 11111111-2222-4333-8444-555555555555']) expect(esUuid(mal)).toBe(false)
    })
})
