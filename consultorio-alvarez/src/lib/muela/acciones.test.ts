import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// ── Base falsa: cada llamada encadenada se registra y el resultado lo decide el test ──
type Op = [string, unknown[]]
let resolver: (tabla: string, ops: Op[]) => { data: unknown; error?: { message: string } | null }
const llamadas: { tabla: string; ops: Op[] }[] = []

function builder(tabla: string) {
    const ops: Op[] = []
    const b: any = new Proxy({}, {
        get: (_t, prop: string) => {
            if (prop === 'then') {
                llamadas.push({ tabla, ops })
                return (ok: (v: unknown) => void) => ok({ error: null, ...resolver(tabla, ops) })
            }
            return (...args: unknown[]) => { ops.push([prop, args]); return b }
        },
    })
    return b
}
const fakeDb = () => ({ from: (t: string) => builder(t) })
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => fakeDb() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => fakeDb() }))

const crearTurno = vi.fn()
const moverTurno = vi.fn()
const cambiarEstadoTurno = vi.fn()
vi.mock('@/lib/actions/turnos', () => ({
    crearTurno: (...a: unknown[]) => crearTurno(...a),
    moverTurno: (...a: unknown[]) => moverTurno(...a),
    cambiarEstadoTurno: (...a: unknown[]) => cambiarEstadoTurno(...a),
}))

const searchPacientes = vi.fn()
const getProfesionales = vi.fn()
const getTiposTratamiento = vi.fn()
vi.mock('@/lib/supabase/queries', () => ({
    searchPacientes: (...a: unknown[]) => searchPacientes(...a),
    // lista completa de pacientes VISIBLES (ya acotada por alcance en la query real): en estos tests, nadie más
    getPacientesParaResolver: async () => [],
    getProfesionales: (...a: unknown[]) => getProfesionales(...a),
    getTiposTratamiento: (...a: unknown[]) => getTiposTratamiento(...a),
}))

const crearTurnoComoProfesional = vi.fn()
const moverTurnoComoProfesional = vi.fn()
const cancelarTurnoComoProfesional = vi.fn()
vi.mock('./turnos-profesional', () => ({
    crearTurnoComoProfesional: (...a: unknown[]) => crearTurnoComoProfesional(...a),
    moverTurnoComoProfesional: (...a: unknown[]) => moverTurnoComoProfesional(...a),
    cancelarTurnoComoProfesional: (...a: unknown[]) => cancelarTurnoComoProfesional(...a),
}))

import { cancelarAccion, confirmarAccion, proponerEscritura, type ContextoMuela } from './acciones'

const tiene = (ops: Op[], m: string) => ops.some((o) => o[0] === m)
const eqCon = (ops: Op[], col: string) => ops.some((o) => o[0] === 'eq' && o[1][0] === col)

let turnosOcupan: unknown[]
let turnosPaciente: unknown[]
let turnoVerif: unknown
let accionRow: unknown
let claimRows: unknown[]
let pacienteProf: string | null

const ctx = (extra: Partial<ContextoMuela> = {}): ContextoMuela => ({
    actor: { userId: 'u1', tenantId: 't1', rol: 'admin', profesionalId: null, esSuperadmin: false, email: 'a@a.com' },
    hoy: '2026-12-09',
    tenant: {},
    ...extra,
})

beforeEach(() => {
    vi.clearAllMocks()
    llamadas.length = 0
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-09T15:00:00Z')) // miércoles 12:00 AR
    turnosOcupan = []
    turnosPaciente = []
    turnoVerif = { id: 'x', estado: 'CANCELADO', fecha_inicio: '2026-12-11T22:00:00Z' }
    accionRow = null
    claimRows = [{ id: 'acc1' }]
    pacienteProf = 'prof1'
    searchPacientes.mockResolvedValue([{ id: 'pac1', nombre: 'Juan Pablo', apellido: 'Caserli' }])
    getProfesionales.mockResolvedValue([{ id: 'prof1', nombre: 'Laura', apellido: 'Pérez' }])
    getTiposTratamiento.mockResolvedValue([{ id: 'trat1', nombre: 'Limpieza', duracion_minutos: 30 }, { id: 'trat2', nombre: 'Consulta', duracion_minutos: 20 }])
    resolver = (tabla, ops) => {
        if (tabla === 'turnos') {
            if (tiene(ops, 'maybeSingle')) return { data: turnoVerif }
            if (eqCon(ops, 'paciente_id')) return { data: turnosPaciente }
            return { data: turnosOcupan }
        }
        if (tabla === 'pacientes') return { data: { profesional_id: pacienteProf } }
        if (tabla === 'muela_acciones') {
            if (tiene(ops, 'insert')) return { data: { id: 'acc1', expira_at: '2026-12-09T15:02:00Z' } }
            if (tiene(ops, 'maybeSingle')) return { data: accionRow }
            if (tiene(ops, 'update')) return { data: claimRows }
            return { data: [] }
        }
        return { data: null }
    }
})
afterEach(() => vi.useRealTimers())

const PROF = { actor: { userId: 'u2', tenantId: 't1', rol: 'profesional', profesionalId: 'prof1', esSuperadmin: false, email: 'p@p.com' } as ContextoMuela['actor'], tenant: { muela_profesionales_agendan: true } }

const AGENDAR = { paciente: 'Juan Pablo Caserli', fecha: '2026-12-11', hora: '19:00', tratamiento: 'limpieza' }

describe('proponer agendar', () => {
    it('resuelve, valida y guarda la propuesta SIN ejecutar nada', async () => {
        const r = await proponerEscritura('agendar_turno', AGENDAR, ctx())
        expect(r).toMatchObject({ tipo: 'propuesta', accionId: 'acc1' })
        expect((r as any).texto).toBe('Agendo a Juan Pablo Caserli el viernes 11/12 a las 19:00 para Limpieza con Laura Pérez. ¿Confirmo?')
        const ins = llamadas.find((l) => l.tabla === 'muela_acciones' && tiene(l.ops, 'insert'))!
        const fila = ins.ops.find((o) => o[0] === 'insert')![1][0] as any
        expect(fila).toMatchObject({ tenant_id: 't1', usuario_id: 'u1', tipo: 'agendar_turno' })
        expect(fila.args).toMatchObject({ paciente_id: 'pac1', profesional_id: 'prof1', tipo_tratamiento_id: 'trat1', fecha_inicio: '2026-12-11T22:00:00.000Z', fecha_fin: '2026-12-11T22:30:00.000Z' })
        expect(crearTurno).not.toHaveBeenCalled()
    })
    it('descarta otra propuesta pendiente del usuario antes de guardar la nueva', async () => {
        await proponerEscritura('agendar_turno', AGENDAR, ctx())
        const upd = llamadas.find((l) => l.tabla === 'muela_acciones' && tiene(l.ops, 'update'))!
        expect(upd.ops.find((o) => o[0] === 'update')![1][0]).toEqual({ estado: 'CANCELADA' })
    })
    it('tratamiento inexistente: pregunta y lista opciones', async () => {
        const r = await proponerEscritura('agendar_turno', { ...AGENDAR, tratamiento: 'implante' }, ctx())
        expect(r.tipo).toBe('pregunta')
        expect((r as any).texto).toMatch(/Limpieza, Consulta/)
        expect(llamadas.some((l) => tiene(l.ops, 'insert'))).toBe(false)
    })
    it('varios profesionales y no se dijo cuál: pregunta', async () => {
        getProfesionales.mockResolvedValue([{ id: 'p1', nombre: 'Laura', apellido: 'Pérez' }, { id: 'p2', nombre: 'Martín', apellido: 'Álvarez' }])
        const r = await proponerEscritura('agendar_turno', AGENDAR, ctx())
        expect(r.tipo).toBe('pregunta')
        expect((r as any).texto).toMatch(/profesional/)
    })
    it('horario ocupado: no propone', async () => {
        turnosOcupan = [{ id: 'o1', profesional_id: 'prof1', fecha_inicio: '2026-12-11T22:10:00Z', fecha_fin: '2026-12-11T22:40:00Z' }]
        const r = await proponerEscritura('agendar_turno', AGENDAR, ctx())
        expect(r).toMatchObject({ tipo: 'texto' })
        expect((r as any).texto).toMatch(/No puedo agendarlo/)
        expect(llamadas.some((l) => tiene(l.ops, 'insert'))).toBe(false)
    })
    it('en receso: no propone', async () => {
        const r = await proponerEscritura('agendar_turno', AGENDAR, ctx({ tenant: { receso_desde: '2026-12-10', receso_hasta: '2026-12-20' } }))
        expect((r as any).texto).toMatch(/receso/)
    })
    it('un profesional con el interruptor apagado no puede escribir', async () => {
        const r = await proponerEscritura('agendar_turno', AGENDAR, ctx({ actor: PROF.actor, tenant: { muela_profesionales_agendan: false } }))
        expect((r as any).texto).toMatch(/no habilitó/)
        expect(searchPacientes).not.toHaveBeenCalled()
    })
    it('avisa (sin bloquear) si el turno cae fuera del horario de atención', async () => {
        const viernes = [{ dia: 5, activo: true, activo_manana: true, apertura_manana: '09:00', cierre_manana: '13:00', activo_tarde: false }]
        const r = await proponerEscritura('agendar_turno', AGENDAR, ctx({ tenant: { horarios: viernes } }))
        expect(r.tipo).toBe('propuesta')
        expect((r as any).texto).toMatch(/Ojo: Ese horario está fuera del horario de atención de Laura Pérez\./)
        const dentro = await proponerEscritura('agendar_turno', { ...AGENDAR, hora: '10:00' }, ctx({ tenant: { horarios: viernes } }))
        expect((dentro as any).texto).not.toMatch(/Ojo/)
    })
})

describe('proponer cancelar / reprogramar', () => {
    const T1 = { id: 'tur1', profesional_id: 'prof1', fecha_inicio: '2026-12-11T13:00:00Z', fecha_fin: '2026-12-11T13:30:00Z', estado: 'CONFIRMADO' }
    it('cancelar: un turno → propuesta', async () => {
        turnosPaciente = [T1]
        const r = await proponerEscritura('cancelar_turno', { paciente: 'Caserli', fecha: '2026-12-11' }, ctx())
        expect(r).toMatchObject({ tipo: 'propuesta' })
        expect((r as any).texto).toBe('Cancelo el turno de Juan Pablo Caserli del viernes 11/12 a las 10:00. ¿Confirmo?')
    })
    it('cancelar: ninguno / varios', async () => {
        expect(((await proponerEscritura('cancelar_turno', { paciente: 'Caserli', fecha: '2026-12-11' }, ctx())) as any).texto).toMatch(/No encontré un turno/)
        turnosPaciente = [T1, { ...T1, id: 'tur2', fecha_inicio: '2026-12-11T18:00:00Z', fecha_fin: '2026-12-11T18:30:00Z' }]
        expect(((await proponerEscritura('cancelar_turno', { paciente: 'Caserli', fecha: '2026-12-11' }, ctx())) as any).texto).toMatch(/2 turnos ese día \(10:00, 15:00\)/)
    })
    it('reprogramar conserva la duración del turno y propone', async () => {
        turnosPaciente = [T1]
        const r = await proponerEscritura('reprogramar_turno', { paciente: 'Caserli', fecha: '2026-12-14', hora: '18:00', fecha_actual: '2026-12-11' }, ctx())
        expect(r).toMatchObject({ tipo: 'propuesta' })
        const fila = llamadas.find((l) => tiene(l.ops, 'insert'))!.ops.find((o) => o[0] === 'insert')![1][0] as any
        expect(fila.args).toMatchObject({ turno_id: 'tur1', fecha_inicio: '2026-12-14T21:00:00.000Z', fecha_fin: '2026-12-14T21:30:00.000Z' })
    })
    it('reprogramar sobre un horario ocupado: no propone (y no se choca consigo mismo)', async () => {
        turnosPaciente = [T1]
        turnosOcupan = [{ id: 'otro', profesional_id: 'prof1', fecha_inicio: '2026-12-14T21:00:00Z', fecha_fin: '2026-12-14T21:30:00Z' }]
        const r = await proponerEscritura('reprogramar_turno', { paciente: 'Caserli', fecha: '2026-12-14', hora: '18:00' }, ctx())
        expect((r as any).texto).toMatch(/No puedo moverlo/)
    })
})

const ACCION_AGENDAR = {
    id: 'acc1', tipo: 'agendar_turno', estado: 'PROPUESTA', expira_at: '2026-12-09T15:02:00Z', resumen: 'x',
    args: { paciente_id: 'pac1', profesional_id: 'prof1', tipo_tratamiento_id: 'trat1', fecha: '2026-12-11', fecha_inicio: '2026-12-11T22:00:00.000Z', fecha_fin: '2026-12-11T22:30:00.000Z' },
}

describe('confirmar', () => {
    it('agendar: ejecuta lo GUARDADO, verifica y recién ahí dice listo', async () => {
        accionRow = ACCION_AGENDAR
        crearTurno.mockResolvedValue({ data: { id: 'nuevo1' } })
        turnoVerif = { id: 'nuevo1' }
        const r = await confirmarAccion('acc1', ctx())
        expect(crearTurno).toHaveBeenCalledWith({ paciente_id: 'pac1', profesional_id: 'prof1', tipo_tratamiento_id: 'trat1', fecha_inicio: '2026-12-11T22:00:00.000Z', fecha_fin: '2026-12-11T22:30:00.000Z' })
        expect(r).toMatchObject({ tipo: 'ejecutado', destino: { tipo: 'agenda', fecha: '2026-12-11' } })
    })
    it('doble confirmación: si otro ya reclamó la propuesta, NO se ejecuta', async () => {
        accionRow = ACCION_AGENDAR
        claimRows = []
        const r = await confirmarAccion('acc1', ctx())
        expect(crearTurno).not.toHaveBeenCalled()
        expect((r as any).texto).toMatch(/ya se estaba procesando/)
    })
    it('propuesta vencida', async () => {
        accionRow = { ...ACCION_AGENDAR, expira_at: '2026-12-09T14:00:00Z' }
        const r = await confirmarAccion('acc1', ctx())
        expect(crearTurno).not.toHaveBeenCalled()
        expect((r as any).texto).toMatch(/venció/)
    })
    it('propuesta ya ejecutada o cancelada', async () => {
        accionRow = { ...ACCION_AGENDAR, estado: 'EJECUTADA' }
        expect(((await confirmarAccion('acc1', ctx())) as any).texto).toMatch(/ya estaba hecho/)
        expect(crearTurno).not.toHaveBeenCalled()
    })
    it('alguien tomó el horario entre la propuesta y el sí: revalida y NO agenda', async () => {
        accionRow = ACCION_AGENDAR
        turnosOcupan = [{ id: 'o1', profesional_id: 'prof1', fecha_inicio: '2026-12-11T22:00:00Z', fecha_fin: '2026-12-11T22:30:00Z' }]
        const r = await confirmarAccion('acc1', ctx())
        expect(crearTurno).not.toHaveBeenCalled()
        expect(r.tipo).toBe('error')
        expect((r as any).texto).toMatch(/Ya no se puede agendar/)
    })
    it('crearTurno falla: error claro, nunca "listo"', async () => {
        accionRow = ACCION_AGENDAR
        crearTurno.mockResolvedValue({ error: 'violates RLS' })
        const r = await confirmarAccion('acc1', ctx())
        expect(r.tipo).toBe('error')
        expect((r as any).texto).toMatch(/No pude agendarlo/)
    })
    it('crearTurno dice OK pero el turno no está en la base: error (falso éxito)', async () => {
        accionRow = ACCION_AGENDAR
        crearTurno.mockResolvedValue({ data: { id: 'fantasma' } })
        turnoVerif = null
        const r = await confirmarAccion('acc1', ctx())
        expect(r.tipo).toBe('error')
        expect((r as any).texto).toMatch(/No pude confirmar/)
    })
    it('cancelar: verifica el estado en la base', async () => {
        accionRow = { id: 'acc1', tipo: 'cancelar_turno', estado: 'PROPUESTA', expira_at: '2026-12-09T15:02:00Z', args: { turno_id: 'tur1' } }
        cambiarEstadoTurno.mockResolvedValue({ success: true })
        turnoVerif = { estado: 'CANCELADO' }
        expect((await confirmarAccion('acc1', ctx())).tipo).toBe('ejecutado')
        turnoVerif = { estado: 'CONFIRMADO' } // la action dijo OK pero no cambió (RLS silenciosa)
        accionRow = { id: 'acc2', tipo: 'cancelar_turno', estado: 'PROPUESTA', expira_at: '2026-12-09T15:02:00Z', args: { turno_id: 'tur1' } }
        expect((await confirmarAccion('acc2', ctx())).tipo).toBe('error')
    })
    it('reprogramar: verifica la nueva fecha', async () => {
        accionRow = { id: 'acc1', tipo: 'reprogramar_turno', estado: 'PROPUESTA', expira_at: '2026-12-09T15:02:00Z', args: { turno_id: 'tur1', profesional_id: 'prof1', fecha: '2026-12-14', fecha_inicio: '2026-12-14T21:00:00.000Z', fecha_fin: '2026-12-14T21:30:00.000Z' } }
        moverTurno.mockResolvedValue({ success: true })
        turnoVerif = { fecha_inicio: '2026-12-14T21:00:00+00:00' }
        expect((await confirmarAccion('acc1', ctx())).tipo).toBe('ejecutado')
        turnoVerif = { fecha_inicio: '2026-12-11T13:00:00+00:00' } // no se movió
        accionRow = { ...(accionRow as object), id: 'acc3' }
        expect((await confirmarAccion('acc3', ctx())).tipo).toBe('error')
    })
    it('un profesional con el interruptor apagado (se apagó después de proponer) no ejecuta ni reclama', async () => {
        accionRow = ACCION_AGENDAR
        const r = await confirmarAccion('acc1', ctx({ actor: PROF.actor, tenant: { muela_profesionales_agendan: false } }))
        expect(crearTurno).not.toHaveBeenCalled()
        expect(crearTurnoComoProfesional).not.toHaveBeenCalled()
        expect((r as any).texto).toMatch(/no habilitó/)
    })
})

describe('cancelarAccion', () => {
    it('descarta la propuesta pendiente', async () => {
        expect(((await cancelarAccion('acc1', ctx().actor)) as any).texto).toMatch(/no hice ningún cambio/)
    })
    it('si ya no estaba pendiente, lo dice', async () => {
        claimRows = []
        expect(((await cancelarAccion('acc1', ctx().actor)) as any).texto).toMatch(/ya no estaba pendiente/)
    })
})


describe('profesional agenda a SUS pacientes (interruptor activo)', () => {
    it('agendar: paciente propio → propuesta con SU agenda (sin preguntar profesional)', async () => {
        getProfesionales.mockResolvedValue([{ id: 'prof1', nombre: 'Laura', apellido: 'Pérez' }, { id: 'prof2', nombre: 'Martín', apellido: 'Álvarez' }])
        const r = await proponerEscritura('agendar_turno', AGENDAR, ctx(PROF))
        expect(r.tipo).toBe('propuesta')
        const fila = llamadas.find((l) => l.tabla === 'muela_acciones' && tiene(l.ops, 'insert'))!.ops.find((o) => o[0] === 'insert')![1][0] as any
        expect(fila).toMatchObject({ usuario_id: 'u2', args: { profesional_id: 'prof1' } })
    })
    it('agendar: paciente asignado a otro profesional → no', async () => {
        pacienteProf = 'prof2'
        const r = await proponerEscritura('agendar_turno', AGENDAR, ctx(PROF))
        expect((r as any).texto).toMatch(/no está entre tus pacientes asignados/)
        expect(llamadas.some((l) => tiene(l.ops, 'insert'))).toBe(false)
    })
    it('agendar: paciente sin profesional asignado → no', async () => {
        pacienteProf = null
        expect(((await proponerEscritura('agendar_turno', AGENDAR, ctx(PROF))) as any).texto).toMatch(/no está entre tus pacientes/)
    })
    it('agendar: si nombra a otro profesional se lo dice, no lo cambia en silencio', async () => {
        getProfesionales.mockResolvedValue([{ id: 'prof1', nombre: 'Laura', apellido: 'Pérez' }, { id: 'prof2', nombre: 'Martín', apellido: 'Álvarez' }])
        const r = await proponerEscritura('agendar_turno', { ...AGENDAR, profesional: 'Álvarez' }, ctx(PROF))
        expect((r as any).texto).toMatch(/Solo podés agendar en tu propia agenda/)
    })
    it('cancelar un turno de otro profesional → no', async () => {
        turnosPaciente = [{ id: 'tur9', profesional_id: 'prof2', fecha_inicio: '2026-12-11T13:00:00Z', fecha_fin: '2026-12-11T13:30:00Z' }]
        const r = await proponerEscritura('cancelar_turno', { paciente: 'Caserli', fecha: '2026-12-11' }, ctx(PROF))
        expect((r as any).texto).toMatch(/no es de tu agenda/)
    })
    it('cancelar un turno propio → propuesta', async () => {
        turnosPaciente = [{ id: 'tur1', profesional_id: 'prof1', fecha_inicio: '2026-12-11T13:00:00Z', fecha_fin: '2026-12-11T13:30:00Z' }]
        expect((await proponerEscritura('cancelar_turno', { paciente: 'Caserli', fecha: '2026-12-11' }, ctx(PROF))).tipo).toBe('propuesta')
    })
    it('confirmar agendar: usa el módulo del profesional, NO crearTurno (que es solo admin)', async () => {
        accionRow = ACCION_AGENDAR
        crearTurnoComoProfesional.mockResolvedValue({ ok: true, turnoId: 'nuevo1' })
        turnoVerif = { id: 'nuevo1' }
        const r = await confirmarAccion('acc1', ctx(PROF))
        expect(crearTurno).not.toHaveBeenCalled()
        expect(crearTurnoComoProfesional).toHaveBeenCalledWith(PROF.actor, PROF.tenant, expect.objectContaining({ paciente_id: 'pac1', profesional_id: 'prof1' }))
        expect(r.tipo).toBe('ejecutado')
    })
    it('confirmar: si el módulo rechaza, error claro y nunca "listo"', async () => {
        accionRow = ACCION_AGENDAR
        crearTurnoComoProfesional.mockResolvedValue({ ok: false, error: 'Ese paciente no está entre tus pacientes asignados.' })
        const r = await confirmarAccion('acc1', ctx(PROF))
        expect(r.tipo).toBe('error')
    })
    it('confirmar cancelar y mover usan el módulo del profesional', async () => {
        cancelarTurnoComoProfesional.mockResolvedValue({ ok: true, turnoId: 'tur1' })
        accionRow = { id: 'acc1', tipo: 'cancelar_turno', estado: 'PROPUESTA', expira_at: '2026-12-09T15:02:00Z', args: { turno_id: 'tur1' } }
        turnoVerif = { estado: 'CANCELADO' }
        expect((await confirmarAccion('acc1', ctx(PROF))).tipo).toBe('ejecutado')
        expect(cambiarEstadoTurno).not.toHaveBeenCalled()

        moverTurnoComoProfesional.mockResolvedValue({ ok: true, turnoId: 'tur1' })
        accionRow = { id: 'acc2', tipo: 'reprogramar_turno', estado: 'PROPUESTA', expira_at: '2026-12-09T15:02:00Z', args: { turno_id: 'tur1', profesional_id: 'prof1', fecha: '2026-12-14', fecha_inicio: '2026-12-14T21:00:00.000Z', fecha_fin: '2026-12-14T21:30:00.000Z' } }
        turnoVerif = { fecha_inicio: '2026-12-14T21:00:00+00:00' }
        expect((await confirmarAccion('acc2', ctx(PROF))).tipo).toBe('ejecutado')
        expect(moverTurno).not.toHaveBeenCalled()
    })
})

describe('elegir entre dos turnos del mismo día por la hora', () => {
    const A = { id: 'a', profesional_id: 'prof1', fecha_inicio: '2026-12-11T13:00:00Z', fecha_fin: '2026-12-11T13:30:00Z' } // 10:00
    const B = { id: 'b', profesional_id: 'prof1', fecha_inicio: '2026-12-11T18:00:00Z', fecha_fin: '2026-12-11T18:30:00Z' } // 15:00
    it('sin hora: pregunta a qué hora, marcando que espera "el turno"', async () => {
        turnosPaciente = [A, B]
        const r = await proponerEscritura('cancelar_turno', { paciente: 'Caserli', fecha: '2026-12-11' }, ctx())
        expect(r).toMatchObject({ tipo: 'pregunta', faltante: 'turno' })
        expect((r as any).texto).toMatch(/2 turnos ese día \(10:00, 15:00\).*¿A qué hora es el que querés cancelar\?/)
    })
    it('con la hora: se queda con ese turno', async () => {
        turnosPaciente = [A, B]
        const r = await proponerEscritura('cancelar_turno', { paciente: 'Caserli', fecha: '2026-12-11', hora: '15:00' }, ctx())
        expect(r.tipo).toBe('propuesta')
        const fila = llamadas.find((l) => tiene(l.ops, 'insert'))!.ops.find((o) => o[0] === 'insert')![1][0] as any
        expect(fila.args.turno_id).toBe('b')
    })
    it('hora que no coincide: dice a qué horas sí tiene', async () => {
        turnosPaciente = [A, B]
        const r = await proponerEscritura('cancelar_turno', { paciente: 'Caserli', fecha: '2026-12-11', hora: '12:00' }, ctx())
        expect((r as any).texto).toMatch(/no tiene un turno a las 12:00.*10:00, 15:00/)
    })
    it('reprogramar con hora_actual elige el turno', async () => {
        turnosPaciente = [A, B]
        const r = await proponerEscritura('reprogramar_turno', { paciente: 'Caserli', fecha: '2026-12-14', hora: '18:00', fecha_actual: '2026-12-11', hora_actual: '10:00' }, ctx())
        expect(r.tipo).toBe('propuesta')
        const fila = llamadas.find((l) => tiene(l.ops, 'insert'))!.ops.find((o) => o[0] === 'insert')![1][0] as any
        expect(fila.args.turno_id).toBe('a')
    })
})
