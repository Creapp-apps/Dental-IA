import { describe, it, expect, beforeEach, vi } from 'vitest'
import { crearBaseFalsa, type BaseFalsa } from './tv-db-falsa'

const ref = vi.hoisted(() => ({ base: null as unknown as BaseFalsa }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ref.base.admin }))

import { aprobarVinculo, consultarVinculo, crearVinculo } from './tv-vinculo'
import { hashIp, hashToken } from './tv-core'

const AHORA = new Date('2026-12-10T18:00:00Z')
const mas = (ms: number) => new Date(AHORA.getTime() + ms)
const ORIGEN = 'https://www.dentalva.ar'
const actor = { userId: 'u-admin', email: 'a@x.com', tenantId: 't1', rol: 'admin', profesionalId: null, esSuperadmin: false } as never

const crear = async (ip = '200.1.1.1', ahora = AHORA) => {
    const r = await crearVinculo(ORIGEN, ip, ahora)
    if (r.status !== 200) throw new Error('no se pudo crear: ' + r.error)
    return r.vinculo
}

beforeEach(() => {
    ref.base = crearBaseFalsa({
        muela_tv_vinculos: { unicos: ['codigo'], defecto: { estado: 'pendiente', tenant_id: null, nombre: null, aprobado_por: null } },
        muela_tv_dispositivos: { unicos: ['token_hash'], defecto: { ultimo_visto: null, revocado_at: null } },
    })
    ref.base.sembrar('tenants', [{ id: 't1', nombre: 'Consultorio Álvarez', logo_url: 'https://x/logo.png', color_primario: '#113569', addon_muela: true }])
})

describe('crearVinculo', () => {
    it('devuelve código, secreto, URL con el origen recibido y un QR en SVG', async () => {
        const v = await crear()
        expect(v.codigo).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/)
        expect(v.codigoFormateado).toBe(`${v.codigo.slice(0, 4)} ${v.codigo.slice(4)}`)
        expect(v.urlVincular).toBe(`${ORIGEN}/muela/vincular?c=${v.codigo}`)
        expect(v.qrSvg.startsWith('<svg')).toBe(true)
        expect(v.secreto).toMatch(/^[A-Za-z0-9_-]{22}$/)
        expect(v.expiraEn).toBe(mas(600_000).toISOString())
    })
    it('guarda solo el hash del secreto y de la IP, nunca en claro', async () => {
        const v = await crear('200.9.9.9')
        const fila = ref.base.tablas.muela_tv_vinculos[0]
        expect(fila.secreto_hash).toBe(hashToken(v.secreto))
        expect(fila.ip_hash).toBe(hashIp('200.9.9.9'))
        expect(JSON.stringify(fila)).not.toContain(v.secreto)
        expect(JSON.stringify(fila)).not.toContain('200.9.9.9')
        expect(fila.estado).toBe('pendiente')
    })
    it('el undécimo vínculo de la misma IP en una hora → 429; otra IP puede', async () => {
        for (let i = 0; i < 10; i++) await crear('200.1.1.1', mas(i * 1000))
        const r = await crearVinculo(ORIGEN, '200.1.1.1', mas(20_000))
        expect(r.status).toBe(429)
        expect((await crearVinculo(ORIGEN, '200.2.2.2', mas(20_000))).status).toBe(200)
    })
    it('pasada una hora el contador de la IP se renueva', async () => {
        for (let i = 0; i < 10; i++) await crear('200.1.1.1', mas(i * 1000))
        expect((await crearVinculo(ORIGEN, '200.1.1.1', mas(3_700_000))).status).toBe(200)
    })
    it('con 200 vínculos pendientes y vigentes → 429', async () => {
        ref.base.sembrar('muela_tv_vinculos', Array.from({ length: 200 }, (_, i) => ({ id: `v${i}`, codigo: `AAAAAA${String(i).padStart(2, '2')}`.slice(0, 8), secreto_hash: 's', ip_hash: `ip${i}`, estado: 'pendiente', created_at: AHORA.toISOString(), expira_at: mas(300_000).toISOString() })))
        expect((await crearVinculo(ORIGEN, '200.1.1.1', AHORA)).status).toBe(429)
    })
    it('los vencidos no cuentan como pendientes (aunque sean 250)', async () => {
        ref.base.sembrar('muela_tv_vinculos', Array.from({ length: 250 }, (_, i) => ({ id: `v${i}`, codigo: `BBBBBB${String(i).padStart(2, '2')}`.slice(0, 8), secreto_hash: 's', ip_hash: `ip${i}`, estado: 'pendiente', created_at: mas(-900_000).toISOString(), expira_at: mas(-300_000).toISOString() })))
        expect((await crearVinculo(ORIGEN, '200.1.1.1', AHORA)).status).toBe(200)
    })
    it('los vencidos hace más de una hora se borran al crear uno nuevo; los más recientes quedan (cuentan para el límite por IP)', async () => {
        ref.base.sembrar('muela_tv_vinculos', [
            { id: 'viejo', codigo: 'CCCCCCC2', secreto_hash: 's', ip_hash: 'x', estado: 'pendiente', created_at: mas(-7_800_000).toISOString(), expira_at: mas(-7_200_000).toISOString() },
            { id: 'reciente', codigo: 'CCCCCCC3', secreto_hash: 's', ip_hash: 'y', estado: 'pendiente', created_at: mas(-900_000).toISOString(), expira_at: mas(-300_000).toISOString() },
        ])
        await crearVinculo(ORIGEN, '200.1.1.1', AHORA)
        expect(ref.base.tablas.muela_tv_vinculos.map((f) => f.id)).not.toContain('viejo')
        expect(ref.base.tablas.muela_tv_vinculos.map((f) => f.id)).toContain('reciente')
    })
})

describe('ciclo de vinculación', () => {
    it('crear → pendiente → aprobar → la tele recibe el pase UNA vez y queda el dispositivo', async () => {
        const v = await crear()
        expect(await consultarVinculo(v.secreto, AHORA)).toEqual({ estado: 'pendiente' })

        const ap = await aprobarVinculo(actor, v.codigo, 'Sala 1', mas(30_000))
        expect(ap).toEqual({ ok: true, nombre: 'Sala 1' })

        const r = await consultarVinculo(v.secreto, mas(32_000))
        expect(r.estado).toBe('aprobado')
        if (r.estado !== 'aprobado') throw new Error('x')
        expect(r.pase).toMatch(/^[A-Za-z0-9_-]{43}$/)
        expect(r.consultorio).toEqual({ nombre: 'Consultorio Álvarez', logoUrl: 'https://x/logo.png', color: '#113569' })

        const disp = ref.base.tablas.muela_tv_dispositivos
        expect(disp).toHaveLength(1)
        expect(disp[0]).toMatchObject({ tenant_id: 't1', nombre: 'Sala 1', token_hash: hashToken(r.pase), creado_por: 'u-admin' })
        expect(JSON.stringify(ref.base.tablas)).not.toContain(r.pase)

        // entrega única: el mismo secreto no devuelve otro pase
        expect(await consultarVinculo(v.secreto, mas(34_000))).toEqual({ estado: 'invalido' })
        expect(ref.base.tablas.muela_tv_dispositivos).toHaveLength(1)
    })
    it('Final #1: si la base falla al consultar, se lanza (no se responde "invalido": la tele descartaría el código que se está aprobando)', async () => {
        const v = await crear()
        ref.base.fallarTabla('muela_tv_vinculos')
        await expect(consultarVinculo(v.secreto, AHORA)).rejects.toThrow()
    })
    it('secreto desconocido → invalido', async () => {
        await crear()
        expect(await consultarVinculo('no-existe', AHORA)).toEqual({ estado: 'invalido' })
    })
    it('a los 10 minutos sin aprobar → expirado', async () => {
        const v = await crear()
        expect(await consultarVinculo(v.secreto, mas(599_000))).toEqual({ estado: 'pendiente' })
        expect(await consultarVinculo(v.secreto, mas(601_000))).toEqual({ estado: 'expirado' })
    })
})

describe('aprobarVinculo', () => {
    it('Review Focus 4: dos aprobaciones simultáneas del mismo código → solo una gana y el pase sale una vez', async () => {
        const v = await crear()
        const [a, b] = await Promise.all([aprobarVinculo(actor, v.codigo, 'A', mas(1000)), aprobarVinculo(actor, v.codigo, 'B', mas(1000))])
        expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1)
        const [r1, r2] = await Promise.all([consultarVinculo(v.secreto, mas(2000)), consultarVinculo(v.secreto, mas(2000))])
        expect([r1.estado, r2.estado].sort()).toEqual(['aprobado', 'invalido'])
        expect(ref.base.tablas.muela_tv_dispositivos).toHaveLength(1)
    })
    it('aprobar un código ya aprobado, ya usado o vencido → ok:false', async () => {
        const v = await crear()
        expect((await aprobarVinculo(actor, v.codigo, 'A', mas(1000))).ok).toBe(true)
        expect((await aprobarVinculo(actor, v.codigo, 'A', mas(2000))).ok).toBe(false) // ya aprobado
        await consultarVinculo(v.secreto, mas(3000)) // pasa a usado
        expect((await aprobarVinculo(actor, v.codigo, 'A', mas(4000))).ok).toBe(false) // ya usado
        const w = await crear('200.3.3.3')
        expect((await aprobarVinculo(actor, w.codigo, 'A', mas(700_000))).ok).toBe(false) // vencido
    })
    it('Review Focus 3: el código escrito a mano con minúsculas y espacio se acepta; uno inválido da un mensaje claro', async () => {
        const v = await crear()
        const escrito = `${v.codigo.slice(0, 4)} ${v.codigo.slice(4)}`.toLowerCase()
        expect((await aprobarVinculo(actor, escrito, 'Sala', mas(1000))).ok).toBe(true)
        const mal = await aprobarVinculo(actor, 'ABCDEFG0', 'Sala', mas(1000))
        expect(mal).toMatchObject({ ok: false })
        expect((mal as { error: string }).error).toMatch(/código/i)
    })
    it('un código con formato válido pero inexistente → ok:false', async () => {
        const r = await aprobarVinculo(actor, 'ZZZZZZZZ', 'Sala', AHORA)
        expect(r.ok).toBe(false)
    })
    it('consultorio sin el add-on de Muela → ok:false y el código queda pendiente', async () => {
        ref.base.tablas.tenants[0].addon_muela = false
        const v = await crear()
        expect((await aprobarVinculo(actor, v.codigo, 'Sala', mas(1000))).ok).toBe(false)
        expect(await consultarVinculo(v.secreto, mas(2000))).toEqual({ estado: 'pendiente' })
    })
    it('el nombre vacío es "Pantalla" y uno largo se recorta a 40; queda quién aprobó y para qué consultorio', async () => {
        const v = await crear()
        expect(await aprobarVinculo(actor, v.codigo, '   ', mas(1000))).toEqual({ ok: true, nombre: 'Pantalla' })
        const fila = ref.base.tablas.muela_tv_vinculos[0]
        expect(fila).toMatchObject({ estado: 'aprobado', tenant_id: 't1', aprobado_por: 'u-admin', nombre: 'Pantalla' })
        const w = await crear('200.4.4.4')
        const larga = await aprobarVinculo(actor, w.codigo, 'x'.repeat(80), mas(1000))
        expect(larga.ok && larga.nombre).toHaveLength(40)
    })
    it('el consultorio sale de la sesión del que aprueba, no de nada que mande el cliente', async () => {
        ref.base.sembrar('tenants', [{ id: 't2', nombre: 'Otro', logo_url: null, color_primario: null, addon_muela: true }])
        const v = await crear()
        await aprobarVinculo({ ...(actor as object), tenantId: 't2' } as never, v.codigo, 'Sala', mas(1000))
        const r = await consultarVinculo(v.secreto, mas(2000))
        if (r.estado !== 'aprobado') throw new Error('x')
        expect(r.consultorio.nombre).toBe('Otro')
        expect(ref.base.tablas.muela_tv_dispositivos[0].tenant_id).toBe('t2')
    })
})
