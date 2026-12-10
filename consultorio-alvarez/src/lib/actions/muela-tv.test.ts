import { describe, it, expect, vi, beforeEach } from 'vitest'
import { crearBaseFalsa, type BaseFalsa } from '../muela/tv-db-falsa'

const ref = vi.hoisted(() => ({ base: null as unknown as BaseFalsa }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ref.base.admin }))
const requireAdmin = vi.fn()
vi.mock('@/lib/auth/actor', () => ({ requireAdmin: () => requireAdmin(), ERROR_SIN_TENANT: 'Tenant no encontrado' }))

import { desvincularPantallaTV, listarPantallasTV, vincularPantallaTV } from './muela-tv'

const actor = { userId: 'u-admin', email: 'a@x.com', tenantId: 't1', rol: 'admin', profesionalId: null, esSuperadmin: false }
const D1 = '11111111-2222-4333-8444-555555555551'
const D2 = '11111111-2222-4333-8444-555555555552'
const D_AJENO = '11111111-2222-4333-8444-555555555559'
const D_REVOCADO = '11111111-2222-4333-8444-555555555553'
const futuro = () => new Date(Date.now() + 600_000).toISOString()

beforeEach(() => {
    vi.clearAllMocks()
    ref.base = crearBaseFalsa({ muela_tv_vinculos: { defecto: { estado: 'pendiente', tenant_id: null, nombre: null, aprobado_por: null } }, muela_tv_dispositivos: { defecto: { ultimo_visto: null, revocado_at: null } } })
    ref.base.sembrar('tenants', [{ id: 't1', nombre: 'Álvarez', logo_url: null, color_primario: null, addon_muela: true }, { id: 't2', nombre: 'Otro', logo_url: null, color_primario: null, addon_muela: true }])
    ref.base.sembrar('muela_tv_dispositivos', [
        { id: D1, tenant_id: 't1', nombre: 'Sala 1', token_hash: 'h1', revocado_at: null, ultimo_visto: '2026-12-10T17:00:00.000Z', created_at: '2026-12-01T10:00:00.000Z' },
        { id: D2, tenant_id: 't1', nombre: 'Sala 2', token_hash: 'h2', revocado_at: null, ultimo_visto: null, created_at: '2026-12-05T10:00:00.000Z' },
        { id: D_REVOCADO, tenant_id: 't1', nombre: 'Vieja', token_hash: 'h3', revocado_at: '2026-12-09T10:00:00.000Z', created_at: '2026-11-01T10:00:00.000Z' },
        { id: D_AJENO, tenant_id: 't2', nombre: 'De otro consultorio', token_hash: 'h4', revocado_at: null, ultimo_visto: null, created_at: '2026-12-02T10:00:00.000Z' },
    ])
    ref.base.sembrar('muela_tv_vinculos', [{ id: 'v1', codigo: 'ABCDEFGH', secreto_hash: 's', ip_hash: 'i', estado: 'pendiente', tenant_id: null, nombre: null, aprobado_por: null, created_at: new Date().toISOString(), expira_at: futuro() }])
    requireAdmin.mockResolvedValue({ ok: true, actor })
})

describe('guard: solo administradores con consultorio en la sesión', () => {
    it.each([
        ['listarPantallasTV', () => listarPantallasTV()],
        ['vincularPantallaTV', () => vincularPantallaTV('ABCDEFGH', 'Sala')],
        ['desvincularPantallaTV', () => desvincularPantallaTV(D1)],
    ])('%s: sin sesión → error y no toca la base', async (_n, llamar) => {
        requireAdmin.mockResolvedValue({ ok: false, error: 'No autorizado. Sesión no encontrada.' })
        expect(await llamar()).toEqual({ error: 'No autorizado. Sesión no encontrada.' })
        expect(ref.base.consultas).toHaveLength(0)
    })
    it.each([
        ['listarPantallasTV', () => listarPantallasTV()],
        ['vincularPantallaTV', () => vincularPantallaTV('ABCDEFGH', 'Sala')],
        ['desvincularPantallaTV', () => desvincularPantallaTV(D1)],
    ])('%s: un rol que no es admin recibe el error del guard', async (_n, llamar) => {
        requireAdmin.mockResolvedValue({ ok: false, error: 'Acceso denegado. Esta operación es sólo para administradores del consultorio.' })
        expect(await llamar()).toMatchObject({ error: expect.stringContaining('administradores') })
        expect(ref.base.consultas).toHaveLength(0)
    })
    it('un superadmin sin consultorio en la sesión recibe un mensaje claro (no "Tenant no encontrado")', async () => {
        requireAdmin.mockResolvedValue({ ok: false, error: 'Tenant no encontrado' })
        expect(await vincularPantallaTV('ABCDEFGH', 'Sala')).toEqual({ error: 'Entrá al consultorio para vincular una pantalla.' })
        expect(await listarPantallasTV()).toEqual({ error: 'Entrá al consultorio para vincular una pantalla.' })
    })
})

describe('listarPantallasTV', () => {
    it('solo las del consultorio de la sesión, sin las revocadas, por orden de alta y sin datos internos', async () => {
        const r = await listarPantallasTV()
        expect(r).toEqual({ pantallas: [
            { id: D1, nombre: 'Sala 1', ultimoVisto: '2026-12-10T17:00:00.000Z', creada: '2026-12-01T10:00:00.000Z' },
            { id: D2, nombre: 'Sala 2', ultimoVisto: null, creada: '2026-12-05T10:00:00.000Z' },
        ] })
        expect(JSON.stringify(r)).not.toMatch(/h1|h2|token_hash|tenant/)
    })
})

describe('vincularPantallaTV', () => {
    it('aprueba el código para el consultorio de la SESIÓN (un tercer argumento con otro consultorio se ignora)', async () => {
        const r = await (vincularPantallaTV as unknown as (...a: unknown[]) => Promise<unknown>)('abcd efgh', 'Sala 1', 't2')
        expect(r).toEqual({ ok: true, nombre: 'Sala 1' })
        expect(ref.base.tablas.muela_tv_vinculos[0]).toMatchObject({ estado: 'aprobado', tenant_id: 't1', aprobado_por: 'u-admin', nombre: 'Sala 1' })
    })
    it('un código inválido devuelve el mensaje claro de la lógica', async () => {
        const r = await vincularPantallaTV('ABC', 'Sala')
        expect(r).toMatchObject({ error: expect.stringMatching(/código/i) })
    })
    it.each([[5, 'x'], ['ABCDEFGH', 7], [undefined, undefined], [null, null]])('argumentos que no son texto (%j, %j) → error sin tocar la base', async (codigo, nombre) => {
        const r = await vincularPantallaTV(codigo as never, nombre as never)
        expect(r).toHaveProperty('error')
        expect(ref.base.consultas).toHaveLength(0)
    })
})

describe('desvincularPantallaTV', () => {
    const revocado = (id: string) => ref.base.tablas.muela_tv_dispositivos.find((d) => d.id === id)!.revocado_at
    it('revoca una pantalla propia', async () => {
        expect(await desvincularPantallaTV(D1)).toEqual({ ok: true })
        expect(revocado(D1)).toBeTruthy()
        expect(revocado(D2)).toBeNull()
    })
    it('una pantalla de OTRO consultorio no se puede revocar (error y queda intacta)', async () => {
        const r = await desvincularPantallaTV(D_AJENO)
        expect(r).toEqual({ error: 'No encontré esa pantalla.' })
        expect(revocado(D_AJENO)).toBeNull()
    })
    it('una ya revocada o un id inexistente → error (no hay falso éxito)', async () => {
        expect(await desvincularPantallaTV(D_REVOCADO)).toEqual({ error: 'No encontré esa pantalla.' })
        expect(await desvincularPantallaTV('11111111-2222-4333-8444-5555555555ff')).toEqual({ error: 'No encontré esa pantalla.' })
    })
    it.each([['no-es-uuid'], [''], [5]])('un id inválido %j → error sin tocar la base', async (id) => {
        expect(await desvincularPantallaTV(id as never)).toHaveProperty('error')
        expect(ref.base.consultas).toHaveLength(0)
    })
})
