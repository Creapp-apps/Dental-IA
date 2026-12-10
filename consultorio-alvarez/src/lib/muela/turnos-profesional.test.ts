import { describe, it, expect, vi, beforeEach } from 'vitest'

type Op = [string, unknown[]]
let resolver: (tabla: string, ops: Op[]) => { data: unknown; error?: { message: string } | null }
const todas: { tabla: string; ops: Op[] }[] = []
function builder(tabla: string) {
    const ops: Op[] = []
    const b: any = new Proxy({}, {
        get: (_t, prop: string) => {
            if (prop === 'then') { todas.push({ tabla, ops }); return (ok: (v: unknown) => void) => ok({ error: null, ...resolver(tabla, ops) }) }
            return (...args: unknown[]) => { ops.push([prop, args]); return b }
        },
    })
    return b
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => builder(t) }) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
const notificar = vi.fn()
vi.mock('@/lib/whatsapp-turnos', () => ({ notificarTurnoPorWhatsApp: (...a: unknown[]) => notificar(...a) }))

import { cancelarTurnoComoProfesional, crearTurnoComoProfesional, moverTurnoComoProfesional } from './turnos-profesional'

const actor = { userId: 'u2', tenantId: 't1', rol: 'profesional', profesionalId: 'prof1', esSuperadmin: false, email: 'p@p.com' } as any
const ON = { muela_profesionales_agendan: true }
const OFF = { muela_profesionales_agendan: false }
const FORM = { paciente_id: 'pac1', profesional_id: 'prof1', tipo_tratamiento_id: 'trat1', fecha_inicio: '2026-12-11T22:00:00.000Z', fecha_fin: '2026-12-11T22:30:00.000Z' }
const tiene = (ops: Op[], m: string) => ops.some((o) => o[0] === m)

let paciente: unknown, trat: unknown, turno: unknown, insertRes: any, updateRes: unknown[]

beforeEach(() => {
    vi.clearAllMocks()
    todas.length = 0
    paciente = { id: 'pac1', profesional_id: 'prof1' }
    trat = { id: 'trat1' }
    turno = { id: 'tur1', profesional_id: 'prof1' }
    insertRes = { data: { id: 'nuevo1' } }
    updateRes = [{ id: 'tur1' }]
    resolver = (tabla, ops) => {
        if (tabla === 'pacientes') return { data: paciente }
        if (tabla === 'tipos_tratamiento') return { data: trat }
        if (tabla === 'turnos') {
            if (tiene(ops, 'insert')) return insertRes
            if (tiene(ops, 'update')) return { data: updateRes }
            return { data: turno }
        }
        return { data: null }
    }
})

describe('crearTurnoComoProfesional', () => {
    it('crea con origen PROFESIONAL, scopeado al tenant, y avisa al paciente', async () => {
        const r = await crearTurnoComoProfesional(actor, ON, FORM)
        expect(r).toEqual({ ok: true, turnoId: 'nuevo1' })
        const ins = todas.find((t) => t.tabla === 'turnos' && tiene(t.ops, 'insert'))!.ops.find((o) => o[0] === 'insert')![1][0] as any
        expect(ins).toMatchObject({ tenant_id: 't1', paciente_id: 'pac1', profesional_id: 'prof1', estado: 'PENDIENTE', origen: 'PROFESIONAL' })
        expect(notificar).toHaveBeenCalledWith('nuevo1', 'solicitud_turnos')
    })
    it('interruptor apagado: no escribe', async () => {
        const r = await crearTurnoComoProfesional(actor, OFF, FORM)
        expect(r.ok).toBe(false)
        expect(todas.some((t) => tiene(t.ops, 'insert'))).toBe(false)
    })
    it('paciente de otro profesional: no escribe', async () => {
        paciente = { id: 'pac1', profesional_id: 'prof2' }
        const r = await crearTurnoComoProfesional(actor, ON, FORM)
        expect(r).toMatchObject({ ok: false })
        expect(todas.some((t) => tiene(t.ops, 'insert'))).toBe(false)
    })
    it('paciente de otro consultorio / inexistente: no escribe', async () => {
        paciente = null
        expect((await crearTurnoComoProfesional(actor, ON, FORM)).ok).toBe(false)
    })
    it('agendar en la agenda de otro profesional: no escribe', async () => {
        const r = await crearTurnoComoProfesional(actor, ON, { ...FORM, profesional_id: 'prof2' })
        expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/propia agenda/) })
        expect(todas.some((t) => tiene(t.ops, 'insert'))).toBe(false)
    })
    it('tratamiento de otro consultorio: no escribe', async () => {
        trat = null
        expect((await crearTurnoComoProfesional(actor, ON, FORM)).ok).toBe(false)
    })
    it('el insert no devuelve fila: error, nunca éxito', async () => {
        insertRes = { data: null, error: { message: 'new row violates row-level security' } }
        expect((await crearTurnoComoProfesional(actor, ON, FORM)).ok).toBe(false)
    })
    it('si el WhatsApp falla, el turno igual queda creado', async () => {
        notificar.mockRejectedValue(new Error('meta caído'))
        expect(await crearTurnoComoProfesional(actor, ON, FORM)).toEqual({ ok: true, turnoId: 'nuevo1' })
    })
    it('un admin sin profesionalId tampoco pasa por acá con rol profesional sin vínculo', async () => {
        expect((await crearTurnoComoProfesional({ ...actor, profesionalId: null }, ON, FORM)).ok).toBe(false)
    })
})

describe('mover / cancelar como profesional', () => {
    it('mover turno propio: update acotado por tenant y profesional, verificado', async () => {
        const r = await moverTurnoComoProfesional(actor, ON, 'tur1', '2026-12-14T21:00:00.000Z', '2026-12-14T21:30:00.000Z')
        expect(r).toEqual({ ok: true, turnoId: 'tur1' })
        const upd = todas.find((t) => tiene(t.ops, 'update'))!
        expect(upd.ops.filter((o) => o[0] === 'eq').map((o) => o[1][0])).toEqual(expect.arrayContaining(['id', 'tenant_id', 'profesional_id']))
        expect(notificar).toHaveBeenCalledWith('tur1', 'turno_reprogramado')
    })
    it('mover turno de otro: no escribe', async () => {
        turno = { id: 'tur1', profesional_id: 'prof2' }
        const r = await moverTurnoComoProfesional(actor, ON, 'tur1', 'a', 'b')
        expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/no es de tu agenda/) })
        expect(todas.some((t) => tiene(t.ops, 'update'))).toBe(false)
    })
    it('el update no afecta filas (RLS/filtro): error', async () => {
        updateRes = []
        expect((await moverTurnoComoProfesional(actor, ON, 'tur1', 'a', 'b')).ok).toBe(false)
        expect((await cancelarTurnoComoProfesional(actor, ON, 'tur1')).ok).toBe(false)
    })
    it('cancelar turno propio', async () => {
        expect(await cancelarTurnoComoProfesional(actor, ON, 'tur1')).toEqual({ ok: true, turnoId: 'tur1' })
        const upd = todas.find((t) => tiene(t.ops, 'update'))!.ops.find((o) => o[0] === 'update')![1][0]
        expect(upd).toEqual({ estado: 'CANCELADO' })
    })
    it('turno inexistente / de otro consultorio', async () => {
        turno = null
        expect((await cancelarTurnoComoProfesional(actor, ON, 'tur1')).ok).toBe(false)
    })
    it('interruptor apagado', async () => {
        expect((await cancelarTurnoComoProfesional(actor, OFF, 'tur1')).ok).toBe(false)
        expect((await moverTurnoComoProfesional(actor, OFF, 'tur1', 'a', 'b')).ok).toBe(false)
    })
})
