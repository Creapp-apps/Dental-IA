import { describe, it, expect, beforeEach, vi } from 'vitest'
import { crearBaseFalsa, type BaseFalsa } from './tv-db-falsa'

const ref = vi.hoisted(() => ({ base: null as unknown as BaseFalsa }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ref.base.admin }))

import { autenticarPase, esperarEventos, eventosDesde, guardarEventoTV, marcarVisto } from './tv-eventos'
import { hashToken } from './tv-core'

const AHORA = new Date('2026-12-10T18:00:00Z')
const hace = (ms: number) => new Date(AHORA.getTime() - ms).toISOString()
const PASE_A = 'pase-de-la-tele-A'
const PASE_B = 'pase-de-la-tele-B'

const evento = (tenant: string, tipo: string, edadMs = 1000, extra: Record<string, unknown> = {}) =>
    ({ tenant_id: tenant, payload: { tipo, ...extra }, created_at: hace(edadMs) })

beforeEach(() => {
    ref.base = crearBaseFalsa({
        muela_tv_eventos: { serial: 'seq' },
        muela_tv_dispositivos: { unicos: ['token_hash'], defecto: { ultimo_visto: null, revocado_at: null } },
    })
    ref.base.sembrar('tenants', [
        { id: 't1', nombre: 'Consultorio Álvarez', logo_url: 'https://x/l.png', color_primario: '#113569', addon_muela: true },
        { id: 't2', nombre: 'Otro', logo_url: null, color_primario: null, addon_muela: true },
    ])
    ref.base.sembrar('muela_tv_dispositivos', [
        { id: 'd1', tenant_id: 't1', nombre: 'Sala 1', token_hash: hashToken(PASE_A), ultimo_visto: null, revocado_at: null },
        { id: 'd2', tenant_id: 't1', nombre: 'Sala 2', token_hash: hashToken(PASE_B), ultimo_visto: null, revocado_at: null },
    ])
})

describe('autenticarPase', () => {
    it.each([[null], ['Basic abc'], ['Bearer'], ['Bearer   '], ['']])('%j → 401 (cabecera ausente o malformada)', async (cab) => {
        expect(await autenticarPase(cab)).toEqual({ ok: false, status: 401 })
    })
    it('un pase que no existe es un rechazo DEFINITIVO (401 con revocado:true): la tele puede borrarlo', async () => {
        expect(await autenticarPase('Bearer desconocido')).toEqual({ ok: false, status: 401, revocado: true })
    })
    it('Final #1: si la base falla al buscar el pase NO se responde "pase inválido": se lanza (la ruta responde 500 y la tele reintenta)', async () => {
        ref.base.fallarTabla('muela_tv_dispositivos')
        await expect(autenticarPase(`Bearer ${PASE_A}`)).rejects.toThrow()
    })
    it('Final #1: si la base falla al leer el consultorio tampoco se dice "sin add-on": se lanza', async () => {
        ref.base.fallarTabla('tenants')
        await expect(autenticarPase(`Bearer ${PASE_A}`)).rejects.toThrow()
    })
    it('pase válido → dispositivo y datos del consultorio', async () => {
        const r = await autenticarPase(`Bearer ${PASE_A}`)
        expect(r).toEqual({
            ok: true,
            dispositivo: { id: 'd1', tenantId: 't1', nombre: 'Sala 1', ultimoVisto: null },
            consultorio: { nombre: 'Consultorio Álvarez', logoUrl: 'https://x/l.png', color: '#113569' },
        })
    })
    it('pase revocado → 401 con revocado:true', async () => {
        ref.base.tablas.muela_tv_dispositivos[0].revocado_at = hace(1000)
        expect(await autenticarPase(`Bearer ${PASE_A}`)).toEqual({ ok: false, status: 401, revocado: true })
    })
    it('consultorio con el add-on apagado → 403 con sinAddon:true', async () => {
        ref.base.tablas.tenants[0].addon_muela = false
        expect(await autenticarPase(`Bearer ${PASE_A}`)).toEqual({ ok: false, status: 403, sinAddon: true })
    })
    it('revocar una pantalla no afecta a la otra del mismo consultorio', async () => {
        ref.base.tablas.muela_tv_dispositivos[0].revocado_at = hace(1000)
        expect((await autenticarPase(`Bearer ${PASE_A}`)).ok).toBe(false)
        expect((await autenticarPase(`Bearer ${PASE_B}`)).ok).toBe(true)
    })
})

describe('guardarEventoTV', () => {
    it('inserta el evento en la tabla del consultorio', async () => {
        await guardarEventoTV('t1', { tipo: 'escuchando' })
        expect(ref.base.tablas.muela_tv_eventos).toHaveLength(1)
        expect(ref.base.tablas.muela_tv_eventos[0]).toMatchObject({ tenant_id: 't1', payload: { tipo: 'escuchando' }, seq: 1 })
    })
    it('nunca lanza, aunque la base explote', async () => {
        ref.base = { admin: { from: () => { throw new Error('base caída') } } } as unknown as BaseFalsa
        await expect(guardarEventoTV('t1', { tipo: 'escuchando' })).resolves.toBeUndefined()
    })
})

describe('eventosDesde', () => {
    it('sin "desde" (primer arranque): no reproduce historia y devuelve el seq actual del consultorio', async () => {
        ref.base.sembrar('muela_tv_eventos', [{ seq: 1, ...evento('t1', 'escuchando') }, { seq: 2, ...evento('t1', 'cancelado') }, { seq: 3, ...evento('t2', 'escuchando') }])
        expect(await eventosDesde('t1', null, AHORA)).toEqual({ eventos: [], seq: 2 })
        expect(await eventosDesde('t9', null, AHORA)).toEqual({ eventos: [], seq: 0 })
    })
    it('devuelve solo los de su consultorio con seq mayor a "desde", con el seq de la tabla', async () => {
        ref.base.sembrar('muela_tv_eventos', [
            { seq: 4, ...evento('t1', 'escuchando') }, { seq: 5, ...evento('t1', 'pensando', 900, { transcripcion: 'hola' }) },
            { seq: 6, ...evento('t2', 'escuchando') }, { seq: 7, ...evento('t1', 'respuesta', 800, { kind: 'texto', texto: 'ok' }) },
        ])
        const r = await eventosDesde('t1', 4, AHORA)
        expect(r.eventos.map((e) => [e.seq, e.tipo])).toEqual([[5, 'pensando'], [7, 'respuesta']])
        expect(r.seq).toBe(7)
        expect(r.eventos[0]).toMatchObject({ transcripcion: 'hola' })
    })
    it('Review Focus 1: tras estar sin conexión, los eventos de hace 10 min no se reproducen pero el seq avanza; los de hace 30 s sí', async () => {
        ref.base.sembrar('muela_tv_eventos', [
            { seq: 1, ...evento('t1', 'escuchando', 600_000) }, { seq: 2, ...evento('t1', 'propuesta', 590_000, { texto: 'vieja' }) },
            { seq: 3, ...evento('t1', 'respuesta', 30_000, { kind: 'texto', texto: 'reciente' }) },
        ])
        const r = await eventosDesde('t1', 0, AHORA)
        expect(r.eventos.map((e) => e.seq)).toEqual([3])
        expect(r.seq).toBe(3)
        ref.base.tablas.muela_tv_eventos.pop()
        expect(await eventosDesde('t1', 0, AHORA)).toEqual({ eventos: [], seq: 2 })
    })
    it('dos pantallas del mismo consultorio reciben los mismos eventos', async () => {
        ref.base.sembrar('muela_tv_eventos', [{ seq: 1, ...evento('t1', 'escuchando') }])
        const a = await eventosDesde('t1', 0, AHORA)
        const b = await eventosDesde('t1', 0, AHORA)
        expect(a).toEqual(b)
        expect(a.eventos).toHaveLength(1)
    })
})

describe('Final #1: errores de base en eventosDesde', () => {
    it('con "desde" y sin "desde": la falla de la base se lanza, no se responde "no hay eventos" con seq 0', async () => {
        ref.base.fallarTabla('muela_tv_eventos')
        await expect(eventosDesde('t1', 5, AHORA)).rejects.toThrow()
        await expect(eventosDesde('t1', null, AHORA)).rejects.toThrow()
    })
})

describe('Final #6: guardarEventoTV con tope de tiempo', () => {
    it('si la base se cuelga, corta a los 2 s y no frena el comando de voz', async () => {
        vi.useFakeTimers()
        ref.base = { admin: { from: () => ({ insert: () => new Promise(() => {}) }) } } as unknown as BaseFalsa
        const p = guardarEventoTV('t1', { tipo: 'escuchando' })
        await vi.advanceTimersByTimeAsync(2100)
        await expect(p).resolves.toBeUndefined()
        vi.useRealTimers()
    })
})

describe('esperarEventos', () => {
    // reloj falso: cada "dormir" adelanta el tiempo lo que dura
    const reloj = () => {
        let t = 0
        const dormir = vi.fn(async (ms: number) => { t += ms })
        return { dormir, ahoraMs: () => t, opciones: { esperaMaxMs: 20_000, intervaloMs: 1_000, ahora: () => AHORA } }
    }
    it('si ya hay eventos, responde enseguida sin dormir', async () => {
        ref.base.sembrar('muela_tv_eventos', [{ seq: 1, ...evento('t1', 'escuchando') }])
        const r = reloj()
        const res = await esperarEventos('t1', 0, { ...r.opciones, dormir: r.dormir, ahoraMs: r.ahoraMs })
        expect(res.eventos).toHaveLength(1)
        expect(r.dormir).not.toHaveBeenCalled()
    })
    it('sin "desde" responde enseguida (primer arranque no espera)', async () => {
        const r = reloj()
        const res = await esperarEventos('t1', null, { ...r.opciones, dormir: r.dormir, ahoraMs: r.ahoraMs })
        expect(res).toEqual({ eventos: [], seq: 0 })
        expect(r.dormir).not.toHaveBeenCalled()
    })
    it('sin eventos duerme de a 1 s y corta al llegar a la espera máxima con la lista vacía', async () => {
        const r = reloj()
        const res = await esperarEventos('t1', 0, { ...r.opciones, dormir: r.dormir, ahoraMs: r.ahoraMs })
        expect(res).toEqual({ eventos: [], seq: 0 })
        expect(r.dormir).toHaveBeenCalledTimes(20)
        expect(r.dormir).toHaveBeenCalledWith(1_000)
    })
    it('si aparece un evento mientras espera, lo devuelve apenas lo ve', async () => {
        const r = reloj()
        r.dormir.mockImplementation(async (ms: number) => {
            if (r.dormir.mock.calls.length === 2) ref.base.sembrar('muela_tv_eventos', [{ seq: 1, ...evento('t1', 'respuesta', 0, { kind: 'texto', texto: 'hola' }) }])
        })
        const res = await esperarEventos('t1', 0, { ...r.opciones, dormir: r.dormir, ahoraMs: r.ahoraMs })
        expect(res.eventos.map((e) => e.seq)).toEqual([1])
        expect(r.dormir).toHaveBeenCalledTimes(2)
    })
    it('eventos viejos no cortan la espera pero el seq que se devuelve avanza igual', async () => {
        ref.base.sembrar('muela_tv_eventos', [{ seq: 5, ...evento('t1', 'escuchando', 900_000) }])
        const r = reloj()
        const res = await esperarEventos('t1', 0, { ...r.opciones, dormir: r.dormir, ahoraMs: r.ahoraMs })
        expect(res).toEqual({ eventos: [], seq: 5 })
        expect(r.dormir).toHaveBeenCalledTimes(20)
    })
})

describe('marcarVisto', () => {
    const ultimoUpdate = () => ref.base.consultas.filter((c) => c.tabla === 'muela_tv_dispositivos' && c.op === 'update')
    it('no escribe si el último "visto" es de hace 30 s', async () => {
        await marcarVisto('d1', hace(30_000), AHORA)
        expect(ultimoUpdate()).toHaveLength(0)
    })
    it('escribe si pasaron 2 minutos, o si nunca se vio', async () => {
        await marcarVisto('d1', hace(120_000), AHORA)
        expect(ref.base.tablas.muela_tv_dispositivos[0].ultimo_visto).toBe(AHORA.toISOString())
        await marcarVisto('d2', null, AHORA)
        expect(ref.base.tablas.muela_tv_dispositivos[1].ultimo_visto).toBe(AHORA.toISOString())
    })
})
