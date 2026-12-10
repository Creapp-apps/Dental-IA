import { describe, it, expect } from 'vitest'
import { resumirUso, type FilaUso } from './uso-core'

const HOY = '2026-12-09'
// 15:00Z = 12:00 AR del mismo día
const fila = (diaISO: string, extra: Partial<FilaUso> = {}): FilaUso => ({ created_at: `${diaISO}T15:00:00Z`, resultado: 'ok', entrada: 'texto', latencia_ms: 1000, tokens_in: 100, tokens_out: 20, ...extra })

describe('resumirUso', () => {
    it('cuenta hoy, 7 y 30 días (en hora Argentina)', () => {
        const filas = [fila('2026-12-09'), fila('2026-12-09'), fila('2026-12-05'), fila('2026-11-20'), fila('2026-10-01')]
        const r = resumirUso(filas, HOY, 500)
        expect(r.hoy).toBe(2)
        expect(r.ultimos7).toBe(3) // 12/03 .. 12/09
        expect(r.ultimos30).toBe(4) // desde 11/10
    })
    it('un comando a las 23:30 AR cuenta en ese día aunque en UTC ya sea el siguiente', () => {
        const r = resumirUso([{ ...fila('2026-12-09'), created_at: '2026-12-10T02:30:00Z' }], HOY, 500)
        expect(r.hoy).toBe(1)
    })
    it('ignora filas futuras y anteriores a 30 días', () => {
        const r = resumirUso([fila('2026-12-12'), fila('2026-01-01')], HOY, 500)
        expect(r.ultimos30).toBe(0)
    })
    it('desglosa resultados y entradas; lo desconocido va a "otros"', () => {
        const r = resumirUso([fila(HOY, { resultado: 'ok' }), fila(HOY, { resultado: 'propuesta', entrada: 'audio' }), fila(HOY, { resultado: 'pregunta' }), fila(HOY, { resultado: 'rechazado' }), fila(HOY, { resultado: 'error' }), fila(HOY, { resultado: 'raro' }), fila(HOY, { resultado: null })], HOY, 500)
        expect(r.resultados).toEqual({ ok: 1, propuesta: 1, pregunta: 1, rechazado: 1, error: 1, otros: 2 })
        expect(r.entradas).toEqual({ audio: 1, texto: 6 })
    })
    it('latencia p50/p95 y tokens; sin datos → null', () => {
        const r = resumirUso([100, 200, 300, 400, 5000].map((ms) => fila(HOY, { latencia_ms: ms })), HOY, 500)
        expect(r.latenciaP50).toBe(300)
        expect(r.latenciaP95).toBe(5000)
        expect(r.tokensIn).toBe(500)
        expect(r.tokensOut).toBe(100)
        expect(resumirUso([], HOY, 500).latenciaP50).toBeNull()
        expect(resumirUso([fila(HOY, { latencia_ms: null, tokens_in: null, tokens_out: null })], HOY, 500)).toMatchObject({ latenciaP50: null, tokensIn: 0, tokensOut: 0 })
    })
    it('nivel y porcentaje contra el tope', () => {
        const filas = (n: number) => Array.from({ length: n }, () => fila(HOY))
        expect(resumirUso(filas(3), HOY, 10)).toMatchObject({ nivel: 'normal', porcentajeHoy: 30 })
        expect(resumirUso(filas(8), HOY, 10)).toMatchObject({ nivel: 'aviso', porcentajeHoy: 80 })
        expect(resumirUso(filas(10), HOY, 10)).toMatchObject({ nivel: 'limite', porcentajeHoy: 100 })
        expect(resumirUso(filas(15), HOY, 10).porcentajeHoy).toBe(100)
    })
    it('porDia: 14 días corridos, del más viejo al más nuevo, con ceros', () => {
        const r = resumirUso([fila(HOY), fila('2026-12-08'), fila('2026-12-08')], HOY, 500)
        expect(r.porDia).toHaveLength(14)
        expect(r.porDia[0].fecha).toBe('2026-11-26')
        expect(r.porDia[13]).toEqual({ fecha: HOY, total: 1 })
        expect(r.porDia[12]).toEqual({ fecha: '2026-12-08', total: 2 })
        expect(r.porDia[5].total).toBe(0)
    })
})
