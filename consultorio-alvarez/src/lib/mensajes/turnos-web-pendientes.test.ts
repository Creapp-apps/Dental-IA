import { describe, expect, test } from 'vitest'
import { filtrarTurnosWebPendientes } from './turnos-web-pendientes'

const desde = new Date('2026-12-22T00:00:00Z')
const n = (id: string, referencia_id: string | null) => ({ id, referencia_id })

describe('filtrarTurnosWebPendientes', () => {
    test('deja turnos de hoy en adelante y no cancelados, en el orden recibido', () => {
        const res = filtrarTurnosWebPendientes(
            [n('a', 't1'), n('b', 't2')],
            [
                { id: 't2', fecha_inicio: '2026-12-22T00:00:00Z', estado: 'PENDIENTE' },
                { id: 't1', fecha_inicio: '2027-01-05T13:00:00Z', estado: 'CONFIRMADO' },
            ],
            desde,
        )
        expect(res.map((x) => x.id)).toEqual(['a', 'b'])
    })

    test('descarta pasados, cancelados, borrados y sin referencia', () => {
        const res = filtrarTurnosWebPendientes(
            [n('pasado', 't1'), n('cancelado', 't2'), n('borrado', 't3'), n('sin-ref', null)],
            [
                { id: 't1', fecha_inicio: '2026-12-21T23:59:00Z', estado: 'PENDIENTE' },
                { id: 't2', fecha_inicio: '2027-01-05T13:00:00Z', estado: 'CANCELADO' },
            ],
            desde,
        )
        expect(res).toEqual([])
    })
})
