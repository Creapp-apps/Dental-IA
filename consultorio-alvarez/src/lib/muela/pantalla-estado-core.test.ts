import { describe, it, expect } from 'vitest'
import { conVencimiento, DURACION_FICHA_MS, DURACION_MS, REPOSO, reducirPantalla, type EventoConSeq } from './pantalla-estado-core'

const ev = (seq: number, e: object): EventoConSeq => ({ seq, ...e }) as EventoConSeq

describe('reducirPantalla', () => {
    it('flujo típico: escuchando → pensando → agenda', () => {
        let v = reducirPantalla(REPOSO, ev(1, { tipo: 'escuchando' }), 1000)
        expect(v.modo).toBe('escuchando')
        v = reducirPantalla(v, ev(2, { tipo: 'pensando', transcripcion: 'qué turnos hay mañana' }), 2000)
        expect(v).toMatchObject({ modo: 'pensando', transcripcion: 'qué turnos hay mañana' })
        v = reducirPantalla(v, ev(3, { tipo: 'agenda', texto: 't', fecha: '2026-12-10', items: [] }), 3000)
        expect(v).toMatchObject({ modo: 'agenda', fecha: '2026-12-10', transcripcion: 'qué turnos hay mañana', desde: 3000 })
    })
    it('ignora eventos viejos o repetidos (llegan desordenados por la red)', () => {
        const v = reducirPantalla(REPOSO, ev(5, { tipo: 'escuchando' }), 1000)
        expect(reducirPantalla(v, ev(4, { tipo: 'cancelado' }), 2000)).toBe(v)
        expect(reducirPantalla(v, ev(5, { tipo: 'cancelado' }), 2000)).toBe(v)
        expect(reducirPantalla(v, ev(6, { tipo: 'cancelado' }), 2000).modo).toBe('reposo')
    })
    it('propuesta → ejecutado conserva la transcripción y muestra la agenda con el turno nuevo', () => {
        let v = reducirPantalla(REPOSO, ev(1, { tipo: 'pensando', transcripcion: 'agendame a Juan' }), 0)
        v = reducirPantalla(v, ev(2, { tipo: 'propuesta', texto: 'Agendo… ¿Confirmo?' }), 1)
        expect(v.modo).toBe('propuesta')
        v = reducirPantalla(v, ev(3, { tipo: 'ejecutado', texto: 'Listo', agenda: { fecha: '2026-12-11', items: [{ hora: '19:00', horaFin: '19:30', paciente: 'Juan', tratamiento: '', profesional: '', resaltado: true }] } }), 2)
        expect(v).toMatchObject({ modo: 'ejecutado', fecha: '2026-12-11', transcripcion: 'agendame a Juan' })
        expect(v.items).toHaveLength(1)
    })
    it('"cancelado" (soltaron el micrófono) vuelve a reposo', () => {
        const v = reducirPantalla(REPOSO, ev(1, { tipo: 'escuchando' }), 0)
        expect(reducirPantalla(v, ev(2, { tipo: 'cancelado' }), 1).modo).toBe('reposo')
    })
})

describe('conVencimiento', () => {
    it('vuelve a reposo cuando se cumple el tiempo de la vista y conserva el seq', () => {
        const v = reducirPantalla(REPOSO, ev(7, { tipo: 'respuesta', kind: 'texto', texto: 'hola' }), 1000)
        expect(conVencimiento(v, 1000 + DURACION_MS.respuesta - 1)).toBe(v)
        const r = conVencimiento(v, 1000 + DURACION_MS.respuesta)
        expect(r.modo).toBe('reposo')
        expect(r.ultimoSeq).toBe(7)
    })
    it('ficha de paciente: se queda a la vista mucho más que un aviso (se mira mientras se atiende) y se cierra sola', () => {
        const v = reducirPantalla(REPOSO, ev(1, { tipo: 'paciente', texto: 'Abro la ficha de Ana.', pacienteId: 'p1' }), 1000)
        expect(v).toMatchObject({ modo: 'paciente', pacienteId: 'p1', texto: 'Abro la ficha de Ana.' })
        expect(conVencimiento(v, 1000 + DURACION_MS.paciente)).toBe(v) // el aviso corto no la cierra
        expect(conVencimiento(v, 1000 + DURACION_FICHA_MS - 1)).toBe(v)
        expect(conVencimiento(v, 1000 + DURACION_FICHA_MS).modo).toBe('reposo')
    })
    it('paciente sin id (versión vieja del servidor): dura lo de un aviso', () => {
        const v = reducirPantalla(REPOSO, ev(1, { tipo: 'paciente', texto: 'Abro la ficha.' }), 0)
        expect(v.pacienteId).toBeUndefined()
        expect(conVencimiento(v, DURACION_MS.paciente).modo).toBe('reposo')
    })
    it('un comando nuevo reemplaza la ficha enseguida', () => {
        let v = reducirPantalla(REPOSO, ev(1, { tipo: 'paciente', texto: 'x', pacienteId: 'p1' }), 0)
        v = reducirPantalla(v, ev(2, { tipo: 'escuchando' }), 1)
        expect(v.modo).toBe('escuchando')
        expect(v.pacienteId).toBeUndefined()
    })
    it('reposo no cambia; la propuesta dura más que una respuesta', () => {
        expect(conVencimiento(REPOSO, 9e9)).toBe(REPOSO)
        expect(DURACION_MS.propuesta).toBeGreaterThan(DURACION_MS.respuesta)
    })
    it('después de volver a reposo, un evento nuevo igual se aplica', () => {
        const r = conVencimiento(reducirPantalla(REPOSO, ev(7, { tipo: 'escuchando' }), 0), 9e9)
        expect(reducirPantalla(r, ev(8, { tipo: 'escuchando' }), 9e9 + 1).modo).toBe('escuchando')
    })
})
