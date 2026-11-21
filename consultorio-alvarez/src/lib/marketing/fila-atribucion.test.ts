import { describe, test, expect } from 'vitest'
import { parseAtribucion } from './atribucion'
import { construirFilaAtribucion, sanitizarAtribucion } from './fila-atribucion'

describe('construirFilaAtribucion', () => {
    test('construirFilaAtribucion con gclid -> web_ads', () => {
        const fila = construirFilaAtribucion({ tenantId: 't', turnoId: 'tu', pacienteId: 'p', atribucion: parseAtribucion('?gclid=g'), landingUrl: '/reservar' })
        expect(fila).toMatchObject({ tenant_id: 't', turno_id: 'tu', gclid: 'g', fuente: 'web_ads', estado_funnel: 'nuevo' })
    })
    test('construirFilaAtribucion sin señales -> directo, campos null', () => {
        const fila = construirFilaAtribucion({ tenantId: 't', turnoId: 'tu', pacienteId: 'p', atribucion: parseAtribucion(''), landingUrl: null })
        expect(fila.fuente).toBe('directo')
        expect(fila.gclid).toBeNull()
    })
    test('fuenteOverride whatsapp con atribución vacía -> whatsapp', () => {
        const fila = construirFilaAtribucion({ tenantId: 't', turnoId: 'tu', pacienteId: 'p', atribucion: parseAtribucion(''), landingUrl: null }, 'whatsapp')
        expect(fila.fuente).toBe('whatsapp')
        expect(fila.tenant_id).toBe('t')
    })
    test('sanitiza input no confiable: ignora claves ajenas y tipos no string', () => {
        const sucio = { gclid: 'g', utmSource: 123, keyword: { x: 1 }, tenant_id: 'evil', fuente: 'whatsapp' } as unknown
        const fila = construirFilaAtribucion({ tenantId: 't', turnoId: 'tu', pacienteId: null, atribucion: sucio as never, landingUrl: null })
        expect(fila.tenant_id).toBe('t')
        expect(fila.utm_source).toBeNull()
        expect(fila.keyword).toBeNull()
        expect(fila.fuente).toBe('web_ads')
        expect(fila).not.toHaveProperty('evil')
    })
    test('null/basura -> directo', () => {
        expect(sanitizarAtribucion(null).gclid).toBeNull()
        expect(sanitizarAtribucion('x').gclid).toBeNull()
    })
    test('recorta strings largos', () => {
        expect(sanitizarAtribucion({ gclid: 'a'.repeat(1000) }).gclid).toHaveLength(256)
    })
})
