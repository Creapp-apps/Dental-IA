import { describe, it, expect, vi, beforeEach } from 'vitest'

const assertSuperadmin = vi.fn()
vi.mock('@/lib/auth/actor', () => ({ assertSuperadmin: () => assertSuperadmin() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const updateSpy = vi.fn()
let filasActualizadas: unknown[] = [{ id: 'x' }]
let errorUpdate: { message: string } | null = null
let conteos = { hoy: 0, d30: 0 }
let topeTenant: number | null = null
vi.mock('@/lib/supabase/admin', () => ({
    createAdminClient: () => ({
        from: (tabla: string) => {
            let desdeHoy = true
            const b: any = {
                select: () => b,
                eq: () => b,
                gte: (_c: string, iso: string) => { desdeHoy = new Date(iso).getTime() > Date.now() - 36 * 3600 * 1000; return b },
                update: (v: unknown) => { updateSpy(tabla, v); return b },
                maybeSingle: async () => ({ data: { muela_tope_diario: topeTenant } }),
                then: (ok: (v: unknown) => void) => ok(tabla === 'muela_log' ? { count: desdeHoy ? conteos.hoy : conteos.d30 } : { data: errorUpdate ? null : filasActualizadas, error: errorUpdate }),
            }
            return b
        },
    }),
}))

import { actualizarMuelaTenant, getUsoMuelaTenant } from './superadmin'

const T = '11111111-1111-1111-1111-111111111111'
beforeEach(() => {
    vi.clearAllMocks()
    assertSuperadmin.mockResolvedValue({})
    filasActualizadas = [{ id: T }]
    errorUpdate = null
    conteos = { hoy: 7, d30: 120 }
    topeTenant = null
})

describe('actualizarMuelaTenant', () => {
    it('activa el add-on con tope propio (service_role)', async () => {
        expect(await actualizarMuelaTenant(T, { addon: true, topeDiario: 250 })).toEqual({ success: true })
        expect(updateSpy).toHaveBeenCalledWith('tenants', { addon_muela: true, muela_tope_diario: 250 })
    })
    it('tope vacío = default (null)', async () => {
        await actualizarMuelaTenant(T, { addon: true, topeDiario: '' })
        expect(updateSpy).toHaveBeenCalledWith('tenants', { addon_muela: true, muela_tope_diario: null })
    })
    it('NO es superadmin: rechaza y no escribe', async () => {
        assertSuperadmin.mockRejectedValue(new Error('Acceso denegado. Se requieren permisos de Superadmin.'))
        const r = await actualizarMuelaTenant(T, { addon: true, topeDiario: null })
        expect(r).toEqual({ success: false, error: 'Acceso denegado. Se requieren permisos de Superadmin.' })
        expect(updateSpy).not.toHaveBeenCalled()
    })
    it('valida entrada: tenant mal formado, tope inválido, add-on no booleano', async () => {
        expect((await actualizarMuelaTenant("1' or '1'='1", { addon: true, topeDiario: null })).success).toBe(false)
        expect((await actualizarMuelaTenant(T, { addon: true, topeDiario: 0 })).success).toBe(false)
        expect((await actualizarMuelaTenant(T, { addon: 'true' as unknown as boolean, topeDiario: null })).success).toBe(false)
        expect(updateSpy).not.toHaveBeenCalled()
    })
    it('consultorio inexistente (0 filas): error, no falso éxito', async () => {
        filasActualizadas = []
        expect(await actualizarMuelaTenant(T, { addon: true, topeDiario: null })).toEqual({ success: false, error: 'No se encontró el consultorio.' })
    })
    it('error de base: lo informa', async () => {
        errorUpdate = { message: 'boom' }
        expect(await actualizarMuelaTenant(T, { addon: true, topeDiario: null })).toEqual({ success: false, error: 'boom' })
    })
})

describe('getUsoMuelaTenant', () => {
    it('devuelve hoy, 30 días y el tope efectivo', async () => {
        topeTenant = 90
        expect(await getUsoMuelaTenant(T)).toEqual({ hoy: 7, ultimos30: 120, tope: 90 })
    })
    it('sin tope propio usa el default', async () => {
        expect(await getUsoMuelaTenant(T)).toMatchObject({ tope: 500 })
    })
    it('solo superadmin y tenant válido', async () => {
        assertSuperadmin.mockRejectedValue(new Error('nope'))
        expect(await getUsoMuelaTenant(T)).toEqual({ error: 'nope' })
        assertSuperadmin.mockResolvedValue({})
        expect(await getUsoMuelaTenant('x')).toEqual({ error: 'Consultorio inválido.' })
    })
})
