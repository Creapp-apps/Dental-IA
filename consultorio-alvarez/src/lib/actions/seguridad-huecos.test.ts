// Regresión de los dos huecos cerrados el 2026-12-09:
//  1) actualizarTenant dejaba a un admin cambiar CUALQUIER columna (addon_muela, plan, activo…).
//  2) enviarRecordatorioManual usaba service_role con solo un turnoId, sin sesión ni pertenencia.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const requireAdmin = vi.fn()
const requireActor = vi.fn()
vi.mock('@/lib/auth/actor', () => ({
    requireAdmin: () => requireAdmin(),
    requireActor: () => requireActor(),
    getActor: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

// ── Base falsa ──
const updateSpy = vi.fn()
let turnoEnBase: any = null
const fakeBuilder = (tabla: string) => {
    const b: any = new Proxy({}, {
        get: (_t, prop: string) => {
            if (prop === 'update') return (v: unknown) => { updateSpy(tabla, v); return b }
            if (prop === 'then') return (ok: (v: unknown) => void) => ok({ data: null, error: null })
            if (prop === 'single' || prop === 'maybeSingle') return async () => (tabla === 'turnos' ? { data: turnoEnBase, error: turnoEnBase ? null : { message: 'no rows' } } : { data: null, error: null })
            return () => b
        },
    })
    return b
}
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from: (t: string) => fakeBuilder(t) }) }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => fakeBuilder(t) }) }))

// ── Dependencias pesadas de turnos.ts que no importan acá ──
const credenciales = vi.fn()
vi.mock('@/lib/whatsapp', () => ({ getWhatsAppCredentialsForTenant: (...a: unknown[]) => credenciales(...a) }))
vi.mock('@/lib/whatsapp-turnos', () => ({ notificarTurnoPorWhatsApp: vi.fn() }))
vi.mock('@/lib/supabase/queries', () => ({ getAuthenticatedTenantId: vi.fn() }))
vi.mock('@/lib/push-notifications/send-push', () => ({ sendPushToUser: vi.fn() }))
vi.mock('resend', () => ({ Resend: class {} }))
vi.mock('@/components/emails/ConfirmacionTurnoEmail', () => ({ ConfirmacionTurnoEmail: () => null }))

import { actualizarTenant } from './config'
import { enviarRecordatorioManual } from './turnos'

beforeEach(() => {
    vi.clearAllMocks()
    requireAdmin.mockResolvedValue({ ok: true, actor: { tenantId: 't1', userId: 'u1' } })
    requireActor.mockResolvedValue({ ok: true, actor: { tenantId: 't1', userId: 'u1', rol: 'admin', profesionalId: null, esSuperadmin: false } })
    credenciales.mockResolvedValue(null)
    turnoEnBase = { id: 'tur1', tenant_id: 't1', profesional_id: 'p1', fecha_inicio: '2026-12-11T13:00:00Z', paciente: { nombre: 'Ana', telefono: '1155551234' }, profesional: { nombre: 'Laura', apellido: 'Pérez' }, tipo_treatment: { nombre: 'Limpieza' } }
})

describe('hueco 1: actualizarTenant', () => {
    it.each(['addon_muela', 'addon_google_ads', 'plan', 'activo', 'custom_domain', 'slug'])('rechaza %s y NO escribe', async (col) => {
        const r = await actualizarTenant({ [col]: true })
        expect(r).toMatchObject({ error: expect.stringContaining(col) })
        expect(updateSpy).not.toHaveBeenCalled()
    })
    it('un campo malo entre buenos: no escribe nada', async () => {
        const r = await actualizarTenant({ nombre: 'X', addon_muela: true })
        expect(r.error).toBeTruthy()
        expect(updateSpy).not.toHaveBeenCalled()
    })
    it('los campos permitidos siguen funcionando', async () => {
        expect(await actualizarTenant({ receso_desde: null, receso_hasta: null })).toEqual({ success: true })
        expect(updateSpy).toHaveBeenCalledWith('tenants', { receso_desde: null, receso_hasta: null })
        expect(await actualizarTenant({ agenda_sillon_compartido: true })).toEqual({ success: true })
    })
    it('un no-admin sigue sin poder', async () => {
        requireAdmin.mockResolvedValue({ ok: false, error: 'Acceso denegado.' })
        expect(await actualizarTenant({ nombre: 'X' })).toEqual({ error: 'Acceso denegado.' })
        expect(updateSpy).not.toHaveBeenCalled()
    })
})

describe('hueco 2: enviarRecordatorioManual', () => {
    it('sin sesión: no toca la base ni WhatsApp', async () => {
        requireActor.mockResolvedValue({ ok: false, error: 'No autorizado. Sesión no encontrada.' })
        const r = await enviarRecordatorioManual('tur1')
        expect(r).toEqual({ error: 'No autorizado. Sesión no encontrada.' })
        expect(credenciales).not.toHaveBeenCalled()
    })
    it('turno de OTRO consultorio: "no encontrado", sin pedir credenciales ni enviar', async () => {
        turnoEnBase = { ...turnoEnBase, tenant_id: 'otro-tenant' }
        const r = await enviarRecordatorioManual('tur1')
        expect(r).toEqual({ error: 'Turno no encontrado.' })
        expect(credenciales).not.toHaveBeenCalled()
    })
    it('profesional sobre un turno de otro profesional: no', async () => {
        requireActor.mockResolvedValue({ ok: true, actor: { tenantId: 't1', userId: 'u2', rol: 'profesional', profesionalId: 'p9', esSuperadmin: false } })
        expect(await enviarRecordatorioManual('tur1')).toEqual({ error: 'Turno no encontrado.' })
        expect(credenciales).not.toHaveBeenCalled()
    })
    it('turno propio del consultorio: pasa el guard (llega a pedir las credenciales)', async () => {
        await enviarRecordatorioManual('tur1')
        expect(credenciales).toHaveBeenCalledWith('t1')
    })
    it('profesional sobre SU turno: pasa el guard', async () => {
        requireActor.mockResolvedValue({ ok: true, actor: { tenantId: 't1', userId: 'u2', rol: 'profesional', profesionalId: 'p1', esSuperadmin: false } })
        await enviarRecordatorioManual('tur1')
        expect(credenciales).toHaveBeenCalledWith('t1')
    })
})

describe('hueco 2: notificarTurnoPorWhatsApp ya no es una server action', () => {
    it("turnos.ts ya no la exporta (el archivo es 'use server')", async () => {
        const modulo = await import('./turnos')
        expect('notificarTurnoPorWhatsApp' in modulo).toBe(false)
    })
})
