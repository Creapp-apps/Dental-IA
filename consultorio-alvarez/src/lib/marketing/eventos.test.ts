import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { pushEvento } from './eventos'

describe('pushEvento', () => {
    const g = globalThis as any
    let original: unknown
    let tenia: boolean

    beforeEach(() => {
        tenia = 'window' in g
        original = g.window
    })
    afterEach(() => {
        if (tenia) g.window = original
        else delete g.window
    })

    test('pushEvento empuja al dataLayer', () => {
        const dl: any[] = []
        g.window = { dataLayer: dl }
        pushEvento('reserva_enviada', { tenant: 't1' })
        expect(dl[0]).toMatchObject({ event: 'reserva_enviada', tenant: 't1' })
    })

    test('pushEvento no rompe sin window', () => {
        delete g.window
        expect(() => pushEvento('click_whatsapp')).not.toThrow()
    })
})
