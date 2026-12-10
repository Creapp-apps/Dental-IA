import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const requireAdmin = vi.fn()
vi.mock('@/lib/auth/actor', () => ({ requireAdmin: () => requireAdmin(), ERROR_SIN_TENANT: 'Tenant no encontrado' }))
vi.mock('@/lib/actions/muela-tv', () => ({ vincularPantallaTV: vi.fn(), listarPantallasTV: vi.fn(), desvincularPantallaTV: vi.fn() }))

import Page from './page'

const pagina = async (c?: string | string[]) => renderToStaticMarkup(await Page({ searchParams: Promise.resolve(c === undefined ? {} : { c }) }))

beforeEach(() => { vi.clearAllMocks(); requireAdmin.mockResolvedValue({ ok: true, actor: { tenantId: 't1', rol: 'admin' } }) })

describe('/muela/vincular (la abre el celular al escanear el QR de la tele)', () => {
    it('con un código válido muestra el código en grande, el aviso de seguridad, el nombre por defecto y el botón', async () => {
        const h = await pagina('abcdefgh')
        expect(h).toContain('ABCD EFGH')
        expect(h).toContain('Solo vinculá pantallas que tengas frente a vos')
        expect(h).toContain('el código coincide con el de la tele')
        expect(h).toContain('value="Pantalla"')
        expect(h).toContain('Vincular')
    })
    it('acepta el código con minúsculas, espacios o guiones', async () => {
        expect(await pagina('abcd-efgh')).toContain('ABCD EFGH')
    })
    it.each([[undefined], ['ABC'], ['ABCDEFG0'], ['<script>alert(1)</script>']])('código ausente o inválido (%j): mensaje claro y sin formulario', async (c) => {
        const h = await pagina(c as never)
        expect(h).toContain('código')
        expect(h).not.toContain('value="Pantalla"')
        expect(h).not.toContain('<script>alert(1)')
    })
    it('si el código viene repetido en la dirección (?c=a&c=b) usa el primero', async () => {
        expect(await pagina(['abcdefgh', 'zzzzzzzz'])).toContain('ABCD EFGH')
    })
    it('quien no es administrador no ve el formulario', async () => {
        requireAdmin.mockResolvedValue({ ok: false, error: 'Acceso denegado. Esta operación es sólo para administradores del consultorio.' })
        const h = await pagina('abcdefgh')
        expect(h).toContain('administrador')
        expect(h).not.toContain('value="Pantalla"')
    })
    it('un superadmin sin consultorio recibe el mensaje de entrar al consultorio', async () => {
        requireAdmin.mockResolvedValue({ ok: false, error: 'Tenant no encontrado' })
        expect(await pagina('abcdefgh')).toContain('Entrá al consultorio')
    })
})
