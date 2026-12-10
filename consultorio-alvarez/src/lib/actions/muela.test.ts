import { describe, it, expect, vi, beforeEach } from 'vitest'

const requireAdmin = vi.fn()
vi.mock('@/lib/auth/actor', () => ({ requireAdmin: () => requireAdmin() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

let addon = true
let filasActualizadas: unknown[] = [{ muela_profesionales_agendan: true }]
let filasLog: unknown[] = []
let topeTenant: number | null = null
let errorLog = false
const updateSpy = vi.fn()
vi.mock('@/lib/supabase/server', () => ({
    createClient: async () => ({
        from: (tabla: string) => {
            const b: any = {
                select: () => b,
                eq: () => b,
                gte: () => b,
                order: () => b,
                limit: () => b,
                maybeSingle: async () => ({ data: { addon_muela: addon, muela_tope_diario: topeTenant } }),
                update: (v: unknown) => { updateSpy(v); return b },
                then: (ok: (v: unknown) => void) => ok(tabla === 'muela_log' ? { data: errorLog ? null : filasLog, error: errorLog ? { message: 'x' } : null } : { data: filasActualizadas, error: null }),
            }
            return b
        },
    }),
}))

import { actualizarMuelaProfesionalesAgendan, getUsoMuela } from './muela'

beforeEach(() => {
    vi.clearAllMocks()
    addon = true
    filasLog = []
    topeTenant = null
    errorLog = false
    filasActualizadas = [{ muela_profesionales_agendan: true }]
    requireAdmin.mockResolvedValue({ ok: true, actor: { tenantId: 't1' } })
})

describe('actualizarMuelaProfesionalesAgendan', () => {
    it('actualiza SOLO esa columna', async () => {
        expect(await actualizarMuelaProfesionalesAgendan(true)).toEqual({ success: true, valor: true })
        expect(updateSpy).toHaveBeenCalledWith({ muela_profesionales_agendan: true })
    })
    it('no admin: rechaza sin escribir', async () => {
        requireAdmin.mockResolvedValue({ ok: false, error: 'Acceso denegado.' })
        expect(await actualizarMuelaProfesionalesAgendan(true)).toEqual({ error: 'Acceso denegado.' })
        expect(updateSpy).not.toHaveBeenCalled()
    })
    it('sin add-on: rechaza', async () => {
        addon = false
        expect(await actualizarMuelaProfesionalesAgendan(true)).toMatchObject({ error: expect.stringMatching(/no está habilitado/) })
        expect(updateSpy).not.toHaveBeenCalled()
    })
    it('falso éxito (0 filas afectadas) se informa como error', async () => {
        filasActualizadas = []
        expect(await actualizarMuelaProfesionalesAgendan(true)).toEqual({ error: 'No se pudo guardar el cambio.' })
    })
    it('valor no booleano: rechaza', async () => {
        expect(await actualizarMuelaProfesionalesAgendan('true' as unknown as boolean)).toEqual({ error: 'Valor inválido' })
    })
})

describe('getUsoMuela', () => {
    const hoyISO = new Date().toISOString()
    it('devuelve el resumen con el tope default si el consultorio no tiene uno propio', async () => {
        filasLog = [{ created_at: hoyISO, resultado: 'ok', entrada: 'texto', latencia_ms: 800, tokens_in: 10, tokens_out: 5 }]
        const r = await getUsoMuela()
        expect('resumen' in r && r.resumen).toMatchObject({ tope: 500, ultimos30: 1, tokensIn: 10 })
    })
    it('usa el tope propio del consultorio', async () => {
        topeTenant = 40
        const r = await getUsoMuela()
        expect('resumen' in r && r.resumen.tope).toBe(40)
    })
    it('solo admin', async () => {
        requireAdmin.mockResolvedValue({ ok: false, error: 'Acceso denegado.' })
        expect(await getUsoMuela()).toEqual({ error: 'Acceso denegado.' })
    })
    it('sin add-on: rechaza', async () => {
        addon = false
        expect(await getUsoMuela()).toMatchObject({ error: expect.stringMatching(/no está habilitado/) })
    })
    it('error de lectura: mensaje claro, sin números inventados', async () => {
        errorLog = true
        expect(await getUsoMuela()).toEqual({ error: 'No se pudo leer el uso de Muela.' })
    })
})
