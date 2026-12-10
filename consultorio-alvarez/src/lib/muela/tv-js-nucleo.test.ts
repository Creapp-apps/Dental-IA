import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'
import { conVencimiento as conVencimientoTS, DURACION_FICHA_MS as FICHA_TS, DURACION_MS as DURACION_TS, REPOSO as REPOSO_TS, reducirPantalla, type EventoConSeq } from './pantalla-estado-core'
import { etiquetaFecha as etiquetaFechaTS } from './ficha-tv-core'

// tv.js es un archivo suelto en ES2015 (corre en la tele, sin compilar): acá se carga tal cual con require.
const TV = createRequire(import.meta.url)('../../../public/tv/tv.js')

const item = (hora: string, paciente: string, resaltado = false) => ({ hora, horaFin: '11:00', paciente, tratamiento: 'Limpieza', profesional: 'Laura Pérez', ...(resaltado ? { resaltado } : {}) })

// Una conversación típica y varios casos raros, con seq creciente salvo los "viejos/repetidos" a propósito.
const EVENTOS = [
    { seq: 1, tipo: 'escuchando' },
    { seq: 2, tipo: 'pensando', transcripcion: 'qué turnos hay mañana' },
    { seq: 3, tipo: 'respuesta', kind: 'pregunta', texto: '¿Cuál Juan Pablo?', opciones: ['Juan Pablo Caserli', 'Juan Pablo Casermeiro'] },
    { seq: 4, tipo: 'agenda', texto: 'Mañana tenés 2 turnos.', fecha: '2026-12-11', items: [item('10:00', 'Rosa D.'), item('19:00', 'Juan C.')] },
    { seq: 5, tipo: 'ocupacion', texto: 't', fecha: '2026-12-11', franjas: [{ desde: '10:00', hasta: '10:30', profesional: 'Laura Pérez' }] },
    { seq: 6, tipo: 'paciente', texto: 'Abro la ficha de Ana.', pacienteId: 'p1' },
    { seq: 7, tipo: 'propuesta', texto: 'Agendo a Juan… ¿Confirmo?' },
    { seq: 8, tipo: 'ejecutado', texto: 'Listo.', agenda: { fecha: '2026-12-11', items: [item('19:00', 'Juan Pablo Caserli', true)] } },
    { seq: 9, tipo: 'tipo-del-futuro', cosa: 1 },
    { seq: 5, tipo: 'cancelado' }, // viejo: se ignora
    { seq: 8, tipo: 'escuchando' }, // repetido: se ignora
    { seq: 10, tipo: 'paciente', texto: 'Abro la ficha.' }, // sin id: servidor viejo
    { seq: 11, tipo: 'cancelado' },
    { seq: 12, tipo: 'respuesta', kind: 'error', texto: 'Algo falló' },
]
const CAMPOS = ['modo', 'kind', 'texto', 'transcripcion', 'opciones', 'fecha', 'items', 'franjas', 'pacienteId', 'desde', 'ultimoSeq'] as const
const vista = (v: object) => Object.fromEntries(CAMPOS.map((c) => [c, (v as Record<string, unknown>)[c]]))

describe('tv.js — constantes', () => {
    it('mismas duraciones que la pantalla de React (pantalla-estado-core)', () => {
        expect(TV.DURACION_MS).toEqual(DURACION_TS)
        expect(TV.DURACION_FICHA_MS).toBe(FICHA_TS)
        expect(TV.REPOSO).toEqual(REPOSO_TS)
    })
})

describe('tv.js — paridad del reductor con pantalla-estado-core.ts', () => {
    it('cada evento de la lista (incluidos desconocidos, viejos y repetidos) deja la misma vista en las dos implementaciones', () => {
        let ts = REPOSO_TS as unknown as Record<string, unknown>
        let js = TV.REPOSO as Record<string, unknown>
        EVENTOS.forEach((e, i) => {
            ts = reducirPantalla(ts as never, e as EventoConSeq, 1000 * (i + 1)) as unknown as Record<string, unknown>
            js = TV.reducir(js, e, 1000 * (i + 1))
            expect(vista(js), `evento #${i} ${e.tipo}`).toEqual(vista(ts))
        })
    })
    it('un evento viejo o repetido devuelve LA MISMA vista (sin copiarla)', () => {
        const v = TV.reducir(TV.REPOSO, { seq: 5, tipo: 'escuchando' }, 1000)
        expect(TV.reducir(v, { seq: 4, tipo: 'cancelado' }, 2000)).toBe(v)
        expect(TV.reducir(v, { seq: 5, tipo: 'cancelado' }, 2000)).toBe(v)
    })
    it('el reductor no modifica la vista que recibe (inmutable)', () => {
        const v = Object.freeze(TV.reducir(TV.REPOSO, { seq: 1, tipo: 'escuchando' }, 1000))
        expect(() => TV.reducir(v, { seq: 2, tipo: 'pensando', transcripcion: 'x' }, 2000)).not.toThrow()
    })
})

describe('tv.js — paridad de conVencimiento', () => {
    const MODOS = ['escuchando', 'pensando', 'respuesta', 'agenda', 'ocupacion', 'paciente', 'propuesta', 'ejecutado'] as const
    it.each(MODOS)('%s: sigue visible 1 ms antes de cumplir su tiempo y vuelve a reposo al cumplirlo, igual que en TS', (modo) => {
        const e = EVENTOS.find((x) => x.tipo === modo)!
        const ts = reducirPantalla(REPOSO_TS, e as EventoConSeq, 1000)
        const js = TV.reducir(TV.REPOSO, e, 1000)
        const dur = modo === 'paciente' ? FICHA_TS : DURACION_TS[modo]
        expect(vista(TV.conVencimiento(js, 1000 + dur - 1))).toEqual(vista(conVencimientoTS(ts, 1000 + dur - 1)))
        const fin = TV.conVencimiento(js, 1000 + dur)
        expect(fin.modo).toBe('reposo')
        expect(vista(fin)).toEqual(vista(conVencimientoTS(ts, 1000 + dur)))
        expect(fin.ultimoSeq).toBe(js.ultimoSeq)
    })
    it('la ficha (paciente con id) dura más que el aviso; sin id dura lo de un aviso', () => {
        const conId = TV.reducir(TV.REPOSO, { seq: 1, tipo: 'paciente', texto: 'x', pacienteId: 'p1' }, 0)
        const sinId = TV.reducir(TV.REPOSO, { seq: 1, tipo: 'paciente', texto: 'x' }, 0)
        expect(TV.conVencimiento(conId, TV.DURACION_MS.paciente)).toBe(conId)
        expect(TV.conVencimiento(sinId, TV.DURACION_MS.paciente).modo).toBe('reposo')
    })
    it('reposo no cambia', () => expect(TV.conVencimiento(TV.REPOSO, 9e9)).toBe(TV.REPOSO))
})

describe('tv.js — formateo', () => {
    it('esc escapa & < > " \' (todo texto dinámico pasa por acá)', () => {
        expect(TV.esc('<img src=x onerror="alert(\'1\')">&')).toBe('&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt;&amp;')
        expect(TV.esc(null)).toBe('')
        expect(TV.esc(undefined)).toBe('')
        expect(TV.esc(5)).toBe('5')
    })
    it('horaAR: hora de Argentina (UTC−3) calculada a mano', () => {
        expect(TV.horaAR(Date.UTC(2026, 11, 10, 13, 30))).toBe('10:30')
        expect(TV.horaAR(Date.UTC(2026, 11, 10, 2, 5))).toBe('23:05')
        expect(TV.horaAR(Date.UTC(2026, 11, 10, 3, 0))).toBe('00:00')
    })
    it('diaLargoAR: día de la semana y fecha en Argentina (a las 02:00Z todavía es el día anterior)', () => {
        expect(TV.diaLargoAR(Date.UTC(2026, 11, 10, 13, 30))).toBe('Jueves 10 de diciembre')
        expect(TV.diaLargoAR(Date.UTC(2026, 11, 10, 2, 0))).toBe('Miércoles 9 de diciembre')
    })
    it('fechaLarga', () => {
        expect(TV.fechaLarga('2026-12-11')).toBe('Viernes 11 de diciembre')
        expect(TV.fechaLarga('2026-01-01')).toBe('Jueves 1 de enero')
        expect(TV.fechaLarga('mañana')).toBe('')
        expect(TV.fechaLarga(undefined)).toBe('')
    })
    it('etiquetaFecha coincide con la de ficha-tv-core en todos los días de 2026', () => {
        for (let d = 0; d < 365; d++) {
            const iso = new Date(Date.UTC(2026, 0, 1 + d, 12)).toISOString().slice(0, 10)
            expect(TV.etiquetaFecha(iso), iso).toBe(etiquetaFechaTS(iso))
        }
        expect(TV.etiquetaFecha('2026-12-11')).toBe('vie 11/12')
        expect(TV.etiquetaFecha('raro')).toBe('raro')
    })
})
