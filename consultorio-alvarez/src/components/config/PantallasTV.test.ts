import { describe, it, expect, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('@/lib/actions/muela-tv', () => ({ listarPantallasTV: vi.fn(), vincularPantallaTV: vi.fn(), desvincularPantallaTV: vi.fn() }))
vi.mock('@/components/ui/glass-alert', () => ({ glassAlert: { error: vi.fn(), success: vi.fn() } }))

import { PantallasTV } from './PantallasTV'

const hace = (ms: number) => new Date(Date.now() - ms).toISOString()
const pantallas = [
    { id: '11111111-2222-4333-8444-555555555551', nombre: 'Sala 1', ultimoVisto: hace(5 * 60_000 + 1000), creada: hace(86_400_000) },
    { id: '11111111-2222-4333-8444-555555555552', nombre: 'Sala 2', ultimoVisto: null, creada: hace(3_600_000) },
]
const html = (props: Record<string, unknown> = {}) => renderToStaticMarkup(createElement(PantallasTV as never, { host: 'www.dentalva.ar', pantallasIniciales: pantallas, ...props }))

describe('PantallasTV (Configuración → Muela)', () => {
    it('muestra la dirección EXACTA para escribir en la tele (el host de la sesión del administrador)', () => {
        const h = html()
        expect(h).toContain('www.dentalva.ar/tv')
        expect(h).toContain('Pantallas de la sala')
    })
    it('lista cada pantalla con su nombre y cuándo se vio, y un botón Desvincular por cada una', () => {
        const h = html()
        expect(h).toContain('Sala 1')
        expect(h).toContain('Sala 2')
        expect(h).toContain('hace 5 min')
        expect(h).toContain('nunca')
        expect(h.split('Desvincular').length - 1).toBe(2)
    })
    it('tiene el campo de código, el del nombre y el botón Vincular (respaldo si el QR no se puede escanear)', () => {
        const h = html()
        expect(h).toContain('name="codigo"')
        expect(h).toContain('name="nombre"')
        expect(h).toContain('Vincular')
    })
    it('sin pantallas: lo dice; sin cargar todavía: "Cargando"', () => {
        expect(html({ pantallasIniciales: [] })).toContain('Todavía no hay pantallas vinculadas.')
        expect(html({ pantallasIniciales: undefined })).toContain('Cargando')
    })
    it('sin host conocido (primer render) no se rompe', () => {
        expect(() => html({ host: null })).not.toThrow()
        expect(html({ host: null })).toContain('/tv')
    })
    it('un nombre de pantalla malicioso sale escapado', () => {
        const h = html({ pantallasIniciales: [{ ...pantallas[0], nombre: '<img src=x onerror=alert(1)>' }] })
        expect(h).not.toContain('<img src=x')
        expect(h).toContain('&lt;img')
    })
})
