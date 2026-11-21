import { describe, test, expect } from 'vitest'
import { leadsSinAtender } from './leads-sin-atender'

const base = { estado_funnel: 'nuevo', primera_respuesta_at: null }

describe('leadsSinAtender', () => {
    test('lead viejo sin atender entra', () => {
        const leads = [{ ...base, id: '1', created_at: '2026-11-21T10:00:00Z' }]
        expect(leadsSinAtender(leads as any, new Date('2026-11-21T10:31:00Z'), 30).map(l => l.id)).toEqual(['1'])
    })
    test('lead reciente no entra', () => {
        const leads = [{ ...base, id: '2', created_at: '2026-11-21T10:00:00Z' }]
        expect(leadsSinAtender(leads as any, new Date('2026-11-21T10:10:00Z'), 30)).toEqual([])
    })
    test('lead ya atendido no entra', () => {
        const leads = [{ ...base, id: '3', primera_respuesta_at: '2026-11-21T10:05:00Z', created_at: '2026-11-21T10:00:00Z' }]
        expect(leadsSinAtender(leads as any, new Date('2026-11-21T11:00:00Z'), 30)).toEqual([])
    })
    test('lead perdido no entra', () => {
        const leads = [{ id: '4', estado_funnel: 'perdido', primera_respuesta_at: null, created_at: '2026-11-21T10:00:00Z' }]
        expect(leadsSinAtender(leads as any, new Date('2026-11-21T11:00:00Z'), 30)).toEqual([])
    })
    test('lead exactamente en el umbral no entra', () => {
        const leads = [{ ...base, id: '5', created_at: '2026-11-21T10:00:00Z' }]
        expect(leadsSinAtender(leads as any, new Date('2026-11-21T10:30:00Z'), 30)).toEqual([])
    })
})
