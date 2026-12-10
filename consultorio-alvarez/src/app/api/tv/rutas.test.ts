import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'

const crearVinculo = vi.fn()
const consultarVinculo = vi.fn()
vi.mock('@/lib/muela/tv-vinculo', () => ({ crearVinculo: (...a: unknown[]) => crearVinculo(...a), consultarVinculo: (...a: unknown[]) => consultarVinculo(...a) }))
const autenticarPase = vi.fn()
const esperarEventos = vi.fn()
const marcarVisto = vi.fn()
vi.mock('@/lib/muela/tv-eventos', () => ({ autenticarPase: (...a: unknown[]) => autenticarPase(...a), esperarEventos: (...a: unknown[]) => esperarEventos(...a), marcarVisto: (...a: unknown[]) => marcarVisto(...a) }))
const fichaParaPase = vi.fn()
vi.mock('@/lib/muela/tv-ficha', () => ({ fichaParaPase: (...a: unknown[]) => fichaParaPase(...a) }))
// Las rutas de la tele NO deben tocar la sesión de la app: si lo hicieran, estos mocks harían explotar el test.
vi.mock('@/lib/auth/actor', () => ({ requireActor: () => { throw new Error('la tele no usa sesión') }, requireAdmin: () => { throw new Error('la tele no usa sesión') } }))
vi.mock('@/lib/supabase/server', () => ({ createClient: () => { throw new Error('la tele no usa sesión') } }))

import { POST as postVinculo } from './vinculo/route'
import { POST as postEstado } from './vinculo/estado/route'
import { POST as postEventos } from './eventos/route'
import { POST as postFicha } from './ficha/route'

const req = (ruta: string, cuerpo?: unknown, cabeceras: Record<string, string> = {}) =>
    new NextRequest(`http://localhost${ruta}`, { method: 'POST', headers: { 'content-type': 'application/json', ...cabeceras }, body: cuerpo === undefined ? undefined : typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo) })

const dispositivo = { id: 'd1', tenantId: 't1', nombre: 'Sala 1', ultimoVisto: '2026-12-10T17:00:00.000Z' }
const consultorio = { nombre: 'Consultorio Álvarez', logoUrl: null, color: '#113569' }
const pase = { ok: true, dispositivo, consultorio }
const BEARER = { authorization: 'Bearer pase-de-prueba' }

beforeEach(() => {
    vi.clearAllMocks()
    delete process.env.VERCEL_GIT_COMMIT_SHA
    crearVinculo.mockResolvedValue({ status: 200, vinculo: { codigo: 'ABCDEFGH', codigoFormateado: 'ABCD EFGH', secreto: 's', expiraEn: 'x', urlVincular: 'u', qrSvg: '<svg/>' } })
    consultarVinculo.mockResolvedValue({ estado: 'pendiente' })
    // imita al real: sin cabecera → 401; con cabecera → el pase válido de la prueba
    autenticarPase.mockImplementation(async (cab: string | null) => (cab ? pase : { ok: false, status: 401 }))
    esperarEventos.mockResolvedValue({ eventos: [{ tipo: 'escuchando', seq: 6 }], seq: 6 })
    marcarVisto.mockResolvedValue(undefined)
    fichaParaPase.mockResolvedValue({ status: 200, ficha: { nombre: 'Ana' } })
})
afterEach(() => { delete process.env.VERCEL_GIT_COMMIT_SHA })

const sinCache = (r: Response) => expect(r.headers.get('cache-control')).toBe('no-store')

describe('POST /api/tv/vinculo', () => {
    it('crea el vínculo con el host con el que se abrió /tv y la primera IP de x-forwarded-for', async () => {
        const r = await postVinculo(req('/api/tv/vinculo', undefined, { 'x-forwarded-host': 'www.dentalva.ar', 'x-forwarded-for': '200.1.2.3, 10.0.0.1' }))
        expect(r.status).toBe(200)
        expect((await r.json()).codigoFormateado).toBe('ABCD EFGH')
        expect(crearVinculo).toHaveBeenCalledWith('https://www.dentalva.ar', '200.1.2.3')
        sinCache(r)
    })
    it('sin IP conocida usa un valor fijo (no rompe)', async () => {
        await postVinculo(req('/api/tv/vinculo'))
        expect(crearVinculo.mock.calls[0][1]).toBe('desconocida')
    })
    it('429 de la lógica se propaga con su mensaje', async () => {
        crearVinculo.mockResolvedValue({ status: 429, error: 'Demasiados intentos' })
        const r = await postVinculo(req('/api/tv/vinculo'))
        expect(r.status).toBe(429)
        expect(await r.json()).toEqual({ error: 'Demasiados intentos' })
    })
    it('si la lógica explota → 500 genérico, sin detalles internos', async () => {
        crearVinculo.mockRejectedValue(new Error('tabla muela_tv_vinculos inexistente'))
        const r = await postVinculo(req('/api/tv/vinculo'))
        expect(r.status).toBe(500)
        expect(JSON.stringify(await r.json())).not.toContain('muela_tv_vinculos')
    })
})

describe('POST /api/tv/vinculo/estado', () => {
    it.each([[undefined], ['no es json'], [{}], [{ secreto: '' }], [{ secreto: 5 }], [{ secreto: 'x'.repeat(201) }]])('cuerpo inválido %j → 400', async (cuerpo) => {
        const r = await postEstado(req('/api/tv/vinculo/estado', cuerpo as never))
        expect(r.status).toBe(400)
        expect(consultarVinculo).not.toHaveBeenCalled()
    })
    it('devuelve el estado que calcula la lógica', async () => {
        consultarVinculo.mockResolvedValue({ estado: 'aprobado', pase: 'P', consultorio })
        const r = await postEstado(req('/api/tv/vinculo/estado', { secreto: 'abc' }))
        expect(r.status).toBe(200)
        expect(await r.json()).toEqual({ estado: 'aprobado', pase: 'P', consultorio })
        expect(consultarVinculo).toHaveBeenCalledWith('abc')
        sinCache(r)
    })
})

describe('POST /api/tv/eventos', () => {
    it('sin Authorization → 401 y no consulta nada', async () => {
        const r = await postEventos(req('/api/tv/eventos', { desde: 0 }))
        expect(r.status).toBe(401)
        expect(autenticarPase).toHaveBeenCalledWith(null)
        expect(esperarEventos).not.toHaveBeenCalled()
    })
    it('Final #1: si la validación del pase explota (base caída) → 500 genérico, sin "revocado" (la tele reintenta, no se desvincula)', async () => {
        autenticarPase.mockRejectedValue(new Error('base caída'))
        const r = await postEventos(req('/api/tv/eventos', { desde: 0 }, BEARER))
        expect(r.status).toBe(500)
        expect(JSON.stringify(await r.json())).not.toContain('revocado')
    })
    it('pase rechazado: 401 con revocado, o 403 con sinAddon', async () => {
        autenticarPase.mockResolvedValue({ ok: false, status: 401, revocado: true })
        let r = await postEventos(req('/api/tv/eventos', { desde: 0 }, BEARER))
        expect([r.status, await r.json()]).toEqual([401, { revocado: true }])
        autenticarPase.mockResolvedValue({ ok: false, status: 403, sinAddon: true })
        r = await postEventos(req('/api/tv/eventos', { desde: 0 }, BEARER))
        expect([r.status, await r.json()]).toEqual([403, { sinAddon: true }])
        expect(esperarEventos).not.toHaveBeenCalled()
    })
    it.each([['abc'], [-1], [1.5], [{}], [[]]])('"desde" inválido %j → 400', async (desde) => {
        const r = await postEventos(req('/api/tv/eventos', { desde }, BEARER))
        expect(r.status).toBe(400)
        expect(esperarEventos).not.toHaveBeenCalled()
    })
    it.each([[{ desde: null }], [{}], ['{}']])('primer arranque (%j): desde = null', async (cuerpo) => {
        await postEventos(req('/api/tv/eventos', cuerpo, BEARER))
        expect(esperarEventos).toHaveBeenCalledWith('t1', null)
    })
    it('con pase válido espera eventos DEL consultorio del pase, marca visto y responde con la forma acordada', async () => {
        process.env.VERCEL_GIT_COMMIT_SHA = 'abc123'
        const antes = Date.now()
        const r = await postEventos(req('/api/tv/eventos', { desde: 5 }, BEARER))
        expect(r.status).toBe(200)
        const j = await r.json()
        expect(j).toMatchObject({ eventos: [{ tipo: 'escuchando', seq: 6 }], seq: 6, v: 'abc123', consultorio })
        expect(j.ahora).toBeGreaterThanOrEqual(antes)
        expect(esperarEventos).toHaveBeenCalledWith('t1', 5)
        expect(marcarVisto).toHaveBeenCalledWith('d1', dispositivo.ultimoVisto)
        sinCache(r)
    })
    it('sin variable de versión, v = "dev"', async () => {
        const j = await (await postEventos(req('/api/tv/eventos', { desde: 0 }, BEARER))).json()
        expect(j.v).toBe('dev')
    })
})

describe('POST /api/tv/ficha', () => {
    it('sin pase → 401 y no lee nada', async () => {
        expect((await postFicha(req('/api/tv/ficha', { id: 'x' }))).status).toBe(401)
        expect(fichaParaPase).not.toHaveBeenCalled()
    })
    it.each([[undefined], [{}], [{ id: 5 }], [{ id: '' }]])('cuerpo inválido %j → 400', async (cuerpo) => {
        expect((await postFicha(req('/api/tv/ficha', cuerpo as never, BEARER))).status).toBe(400)
        expect(fichaParaPase).not.toHaveBeenCalled()
    })
    it('pide la ficha para el dispositivo del pase y devuelve { ficha }', async () => {
        const r = await postFicha(req('/api/tv/ficha', { id: 'abc' }, BEARER))
        expect(r.status).toBe(200)
        expect(await r.json()).toEqual({ ficha: { nombre: 'Ana' } })
        expect(fichaParaPase).toHaveBeenCalledWith(dispositivo, 'abc')
        sinCache(r)
    })
    it('el status y el error de la lógica se propagan (403 fuera de la ventana)', async () => {
        fichaParaPase.mockResolvedValue({ status: 403, error: 'Esa ficha no está abierta en este momento.' })
        const r = await postFicha(req('/api/tv/ficha', { id: 'abc' }, BEARER))
        expect([r.status, await r.json()]).toEqual([403, { error: 'Esa ficha no está abierta en este momento.' }])
    })
})

describe('ninguna ruta de la tele usa cookies ni la sesión de la app', () => {
    it('con una cookie de sesión en la request, todas funcionan igual y nunca tocan requireActor/createClient (los mocks explotarían)', async () => {
        const cookie = { cookie: 'sb-access-token=abc; sb-refresh-token=def' }
        expect((await postVinculo(req('/api/tv/vinculo', undefined, cookie))).status).toBe(200)
        expect((await postEstado(req('/api/tv/vinculo/estado', { secreto: 's' }, cookie))).status).toBe(200)
        expect((await postEventos(req('/api/tv/eventos', { desde: 0 }, { ...BEARER, ...cookie }))).status).toBe(200)
        expect((await postFicha(req('/api/tv/ficha', { id: 'a' }, { ...BEARER, ...cookie }))).status).toBe(200)
    })
    it('una cookie de sesión NO reemplaza al pase', async () => {
        const r = await postEventos(req('/api/tv/eventos', { desde: 0 }, { cookie: 'sb-access-token=abc' }))
        expect(autenticarPase).toHaveBeenCalledWith(null)
        expect(r.status).toBe(401)
    })
})
