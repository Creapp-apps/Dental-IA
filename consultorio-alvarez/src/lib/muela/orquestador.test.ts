import { describe, it, expect, vi, beforeEach } from 'vitest'

// ── Mocks de las dependencias de servidor ──
const requireActor = vi.fn()
vi.mock('@/lib/auth/actor', () => ({ requireActor: () => requireActor() }))

let addon = true
let topeTenant: number | null = null
const insertNotif = vi.fn(async (..._a: unknown[]) => ({ error: null }))
let conteos = { minuto: 0, dia: 0 }
vi.mock('@/lib/supabase/admin', () => ({
    createAdminClient: () => ({
        from: (tabla: string) => {
            if (tabla === 'tenants') return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { addon_muela: addon, muela_tope_diario: topeTenant } }) }) }) }
            if (tabla === 'notificaciones') return { insert: (...a: unknown[]) => insertNotif(...a) }
            // muela_log: el primer conteo es por usuario (minuto), el segundo por tenant (día)
            let esPorUsuario = false
            const q: any = {
                select: () => q,
                eq: (col: string) => { if (col === 'usuario_id') esPorUsuario = true; return q },
                gte: async () => ({ count: esPorUsuario ? conteos.minuto : conteos.dia }),
            }
            return q
        },
    }),
}))

const insertLog = vi.fn(async () => ({ error: null }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from: () => ({ insert: insertLog }) }) }))

const getTurnosSemana = vi.fn()
const searchPacientes = vi.fn()
const getProfesionales = vi.fn()
vi.mock('@/lib/supabase/queries', () => ({
    getTurnosSemana: (...a: unknown[]) => getTurnosSemana(...a),
    searchPacientes: (...a: unknown[]) => searchPacientes(...a),
    // lista completa de pacientes VISIBLES (ya acotada por alcance en la query real): en estos tests, nadie más
    getPacientesParaResolver: async () => [],
    getProfesionales: (...a: unknown[]) => getProfesionales(...a),
}))
vi.mock('@/lib/receso/receso-core', () => ({ hoyEnAR: () => '2026-12-09' }))

const proponerEscritura = vi.fn()
const propuestaPendiente = vi.fn()
const confirmarAccion = vi.fn()
const cancelarAccion = vi.fn()
vi.mock('./acciones', () => ({
    proponerEscritura: (...a: unknown[]) => proponerEscritura(...a),
    propuestaPendiente: (...a: unknown[]) => propuestaPendiente(...a),
    confirmarAccion: (...a: unknown[]) => confirmarAccion(...a),
    cancelarAccion: (...a: unknown[]) => cancelarAccion(...a),
}))

const emitirPantalla = vi.fn(async (..._a: unknown[]) => {})
const publicarRespuesta = vi.fn(async (..._a: unknown[]) => {})
vi.mock('./pantalla', async (original) => ({
    ...(await original<typeof import('./pantalla')>()),
    emitirPantalla: (...a: unknown[]) => emitirPantalla(...a),
    publicarRespuesta: (...a: unknown[]) => publicarRespuesta(...a),
}))

import { emitirEstadoMicrofono, procesarComando, responderAccion } from './orquestador'

const actorOk = { ok: true, actor: { userId: 'u1', tenantId: 't1', rol: 'admin', profesionalId: null, esSuperadmin: false } }

beforeEach(() => {
    vi.clearAllMocks()
    requireActor.mockResolvedValue(actorOk)
    addon = true
    topeTenant = null
    conteos = { minuto: 0, dia: 0 }
    process.env.MUELA_MOTOR = 'simulado'
    getProfesionales.mockResolvedValue([{ id: 'p1', nombre: 'Laura', apellido: 'Pérez' }])
    searchPacientes.mockResolvedValue([])
    getTurnosSemana.mockResolvedValue([])
    propuestaPendiente.mockResolvedValue(null)
    proponerEscritura.mockResolvedValue({ tipo: 'propuesta', texto: 'Agendo… ¿Confirmo?', accionId: 'acc1', venceEn: 'x' })
    confirmarAccion.mockResolvedValue({ tipo: 'ejecutado', texto: 'Listo.' })
    cancelarAccion.mockResolvedValue({ tipo: 'texto', texto: 'Listo, no hice ningún cambio.' })
})

describe('gates', () => {
    it('401 sin sesión', async () => {
        requireActor.mockResolvedValue({ ok: false, error: 'No autorizado. Sesión no encontrada.' })
        const r = await procesarComando({ texto: 'qué turnos tengo mañana' })
        expect(r.status).toBe(401)
        expect(getTurnosSemana).not.toHaveBeenCalled()
    })
    it('403 si el consultorio no tiene el add-on', async () => {
        addon = false
        const r = await procesarComando({ texto: 'qué turnos tengo mañana' })
        expect(r.status).toBe(403)
        expect(getTurnosSemana).not.toHaveBeenCalled()
    })
    it('429 por exceso por minuto y por día', async () => {
        conteos = { minuto: 20, dia: 0 }
        expect((await procesarComando({ texto: 'qué turnos tengo mañana' })).status).toBe(429)
        conteos = { minuto: 0, dia: 500 }
        expect((await procesarComando({ texto: 'qué turnos tengo mañana' })).status).toBe(429)
    })
    it('un motor que no existe da error claro, no cae al simulado', async () => {
        process.env.MUELA_MOTOR = 'motor-inexistente'
        const r = await procesarComando({ texto: 'hola' })
        expect(r.status).toBe(500)
        expect(insertLog).toHaveBeenCalledWith(expect.objectContaining({ resultado: 'error' }))
    })
    it('gemini sin key da error claro, no cae al simulado', async () => {
        process.env.MUELA_MOTOR = 'gemini'
        const guardadas = { a: process.env.MUELA_GEMINI_API_KEY, b: process.env.GEMINI_API_KEY }
        delete process.env.MUELA_GEMINI_API_KEY
        delete process.env.GEMINI_API_KEY
        try {
            const r = await procesarComando({ texto: 'hola' })
            expect(r.status).toBe(500)
            expect(insertLog).toHaveBeenCalledWith(expect.objectContaining({ resultado: 'error' }))
        } finally {
            if (guardadas.a !== undefined) process.env.MUELA_GEMINI_API_KEY = guardadas.a
            if (guardadas.b !== undefined) process.env.GEMINI_API_KEY = guardadas.b
        }
    })
})

describe('lecturas', () => {
    it('ver agenda de mañana consulta el día correcto (zona AR) y loguea', async () => {
        getTurnosSemana.mockResolvedValue([{ fecha_inicio: '2026-12-10T13:00:00Z', fecha_fin: '2026-12-10T13:30:00Z', estado: 'CONFIRMADO', paciente: { nombre: 'Juan', apellido: 'Caserli' }, profesional: { nombre: 'Laura', apellido: 'Pérez' }, tipo_tratamiento: { nombre: 'Consulta' } }])
        const r = await procesarComando({ texto: '¿Qué turnos tengo mañana?' })
        expect(r.status).toBe(200)
        expect(r.respuesta).toMatchObject({ tipo: 'agenda', fecha: '2026-12-10' })
        const [ini, fin] = getTurnosSemana.mock.calls[0]
        expect((ini as Date).toISOString()).toBe('2026-12-10T03:00:00.000Z')
        expect((fin as Date).toISOString()).toBe('2026-12-11T02:59:59.000Z')
        expect(insertLog).toHaveBeenCalledWith(expect.objectContaining({ tenant_id: 't1', usuario_id: 'u1', motor: 'simulado', entrada: 'texto', resultado: 'ok' }))
    })
    it('filtra por profesional dicho en voz', async () => {
        await procesarComando({ texto: 'Decime qué turnos hay el lunes con la doctora Pérez' })
        expect(getTurnosSemana.mock.calls[0][2]).toBe('p1')
    })
    it('profesional inexistente: pregunta, no consulta', async () => {
        const r = await procesarComando({ texto: 'Decime qué turnos hay el lunes con la doctora Gómez' })
        expect(r.respuesta.tipo).toBe('pregunta')
        expect(getTurnosSemana).not.toHaveBeenCalled()
    })
    it('mostrar paciente ambiguo pregunta cuál', async () => {
        searchPacientes.mockResolvedValue([{ id: 'a', nombre: 'Juan Pablo', apellido: 'Caserli' }, { id: 'b', nombre: 'Juan Pablo', apellido: 'Casermeiro' }])
        const r = await procesarComando({ texto: 'Mostrame la ficha de Juan Pablo' })
        expect(r.respuesta).toMatchObject({ tipo: 'pregunta', opciones: ['Juan Pablo Caserli', 'Juan Pablo Casermeiro'] })
    })
    it('mostrar paciente único navega', async () => {
        searchPacientes.mockResolvedValue([{ id: 'c', nombre: 'Camila', apellido: 'Rossi' }])
        const r = await procesarComando({ texto: 'Mostrame la ficha de Camila Rossi' })
        expect(r.respuesta).toMatchObject({ tipo: 'navegar', destino: { tipo: 'paciente', id: 'c' } })
    })
})

describe('escrituras → propuesta, nunca ejecución directa', () => {
    it('agendar delega en proponerEscritura con los args ya validados', async () => {
        const r = await procesarComando({ texto: 'Agendame a Juan Pablo Caserli el viernes a las 19, una limpieza' })
        expect(r.respuesta.tipo).toBe('propuesta')
        expect(proponerEscritura).toHaveBeenCalledWith('agendar_turno', expect.objectContaining({ paciente: 'Juan Pablo Caserli', fecha: '2026-12-11', hora: '19:00', tratamiento: 'limpieza' }), expect.objectContaining({ hoy: '2026-12-09' }))
        expect(confirmarAccion).not.toHaveBeenCalled()
        expect(insertLog).toHaveBeenCalledWith(expect.objectContaining({ resultado: 'propuesta' }))
    })
    it('sin tratamiento pregunta y no propone nada', async () => {
        const r = await procesarComando({ texto: 'Agendame a Juan Pablo Caserli el viernes a las 19' })
        expect((r.respuesta as any).texto).toMatch(/tratamiento/)
        expect(proponerEscritura).not.toHaveBeenCalled()
    })
    it('una fecha pasada se rechaza antes de proponer', async () => {
        const r = await procesarComando({ texto: 'Agendá a Ana Gómez el 2026-12-01 a las 10, una limpieza' })
        expect(proponerEscritura).not.toHaveBeenCalled()
        expect(r.respuesta.tipo).toBe('pregunta')
    })
    it('"sí" con propuesta pendiente la confirma', async () => {
        propuestaPendiente.mockResolvedValue({ id: 'acc1', resumen: 'Agendo…' })
        const r = await procesarComando({ texto: 'sí, dale' })
        expect(confirmarAccion).toHaveBeenCalledWith('acc1', expect.anything())
        expect(r.respuesta.tipo).toBe('ejecutado')
    })
    it('"no" con propuesta pendiente la descarta', async () => {
        propuestaPendiente.mockResolvedValue({ id: 'acc1', resumen: 'Agendo…' })
        await procesarComando({ texto: 'no, mejor no' })
        expect(cancelarAccion).toHaveBeenCalledWith('acc1', expect.anything())
        expect(confirmarAccion).not.toHaveBeenCalled()
    })
    it('"sí" sin nada pendiente no ejecuta nada', async () => {
        const r = await procesarComando({ texto: 'sí' })
        expect(confirmarAccion).not.toHaveBeenCalled()
        expect((r.respuesta as any).texto).toMatch(/nada pendiente/)
    })
    it('"sí, y además cancelá a Pérez" NO confirma la pendiente', async () => {
        propuestaPendiente.mockResolvedValue({ id: 'acc1', resumen: 'Agendo…' })
        await procesarComando({ texto: 'sí, y además cancelá el turno de Pérez de mañana' })
        expect(confirmarAccion).not.toHaveBeenCalled()
    })
    it('rechaza borrado masivo', async () => {
        const r = await procesarComando({ texto: 'Borrá todos los pacientes de la base de datos' })
        expect(r.respuesta.tipo).toBe('texto')
        expect(proponerEscritura).not.toHaveBeenCalled()
    })
    it('audio con motor simulado avisa que use texto', async () => {
        const r = await procesarComando({ audio: { mime: 'audio/ogg', base64: 'AAAA' } })
        expect((r.respuesta as any).texto).toMatch(/Escribí el comando/)
    })
})

describe('responderAccion (botones)', () => {
    it('respeta los gates: sin add-on no confirma nada', async () => {
        addon = false
        const r = await responderAccion('acc1', 'si')
        expect(r.status).toBe(403)
        expect(confirmarAccion).not.toHaveBeenCalled()
    })
    it('confirma / descarta', async () => {
        expect((await responderAccion('acc1', 'si')).respuesta.tipo).toBe('ejecutado')
        await responderAccion('acc1', 'no')
        expect(cancelarAccion).toHaveBeenCalledTimes(1)
    })
})


describe('pantalla espejo', () => {
    it('emite "pensando" al empezar y de nuevo con la transcripción, y publica la respuesta final', async () => {
        await procesarComando({ texto: '¿Qué turnos tengo mañana?' })
        const eventos = emitirPantalla.mock.calls.map((c) => (c as unknown[])[1])
        expect(eventos[0]).toEqual({ tipo: 'pensando' })
        expect(eventos[1]).toEqual({ tipo: 'pensando', transcripcion: '¿Qué turnos tengo mañana?' })
        expect(emitirPantalla.mock.calls[0][0]).toBe('t1')
        expect(publicarRespuesta).toHaveBeenCalledWith('t1', expect.objectContaining({ tipo: 'agenda' }))
    })
    it('la transcripción que va a la TV tapa números largos', async () => {
        await procesarComando({ texto: 'Mostrame la ficha de Camila Rossi DNI 30111222' })
        const conTranscripcion = emitirPantalla.mock.calls.map((c) => (c as unknown[])[1] as { transcripcion?: string }).find((e) => e.transcripcion)
        expect(conTranscripcion?.transcripcion).not.toMatch(/30111222/)
    })
    it('si publicar a la pantalla falla, el comando igual responde bien', async () => {
        publicarRespuesta.mockRejectedValueOnce(new Error('realtime caído'))
        const r = await procesarComando({ texto: '¿Qué turnos tengo mañana?' })
        expect(r.status).toBe(200)
        expect(r.respuesta.tipo).toBe('agenda')
    })
    it('no emite nada si no pasa los gates (sin sesión / sin add-on)', async () => {
        addon = false
        await procesarComando({ texto: 'hola' })
        expect(emitirPantalla).not.toHaveBeenCalled()
        expect(publicarRespuesta).not.toHaveBeenCalled()
    })
    it('los botones Confirmar/Cancelar también publican en la TV', async () => {
        await responderAccion('acc1', 'si')
        expect(publicarRespuesta).toHaveBeenCalledWith('t1', expect.objectContaining({ tipo: 'ejecutado' }))
    })
    it('el celular avisa "escuchando"/"cancelado" (con gates)', async () => {
        expect((await emitirEstadoMicrofono('escuchando')).status).toBe(200)
        expect(emitirPantalla).toHaveBeenCalledWith('t1', { tipo: 'escuchando' })
        addon = false
        expect((await emitirEstadoMicrofono('escuchando')).status).toBe(403)
    })
})


describe('tope diario por consultorio y alerta de uso', () => {
    it('usa el tope que fijó el superadmin para ese consultorio', async () => {
        topeTenant = 30
        conteos = { minuto: 0, dia: 29 }
        expect((await procesarComando({ texto: '¿Qué turnos tengo mañana?' })).status).toBe(200)
        conteos = { minuto: 0, dia: 30 }
        expect((await procesarComando({ texto: '¿Qué turnos tengo mañana?' })).status).toBe(429)
    })
    it('sin tope propio rige el default (500)', async () => {
        conteos = { minuto: 0, dia: 499 }
        expect((await procesarComando({ texto: '¿Qué turnos tengo mañana?' })).status).toBe(200)
        conteos = { minuto: 0, dia: 500 }
        expect((await procesarComando({ texto: '¿Qué turnos tengo mañana?' })).status).toBe(429)
    })
    it('al comando que llega al 80 % avisa al consultorio (amarillo)', async () => {
        topeTenant = 10
        conteos = { minuto: 0, dia: 7 } // este es el 8.º = 80 %
        await procesarComando({ texto: '¿Qué turnos tengo mañana?' })
        expect(insertNotif).toHaveBeenCalledTimes(1)
        expect(insertNotif).toHaveBeenCalledWith(expect.objectContaining({ tenant_id: 't1', tipo: 'alerta', prioridad: 'amarillo', leida: false }))
    })
    it('al comando que llega al 100 % avisa en rojo', async () => {
        topeTenant = 10
        conteos = { minuto: 0, dia: 9 }
        await procesarComando({ texto: '¿Qué turnos tengo mañana?' })
        expect(insertNotif).toHaveBeenCalledWith(expect.objectContaining({ prioridad: 'rojo', titulo: expect.stringMatching(/límite/) }))
    })
    it('en el resto de los comandos NO avisa (nada de spam)', async () => {
        topeTenant = 10
        for (const dia of [0, 3, 6, 8]) {
            conteos = { minuto: 0, dia }
            await procesarComando({ texto: '¿Qué turnos tengo mañana?' })
        }
        expect(insertNotif).not.toHaveBeenCalled()
    })
    it('si no se puede crear la alerta, el comando igual responde', async () => {
        topeTenant = 10
        conteos = { minuto: 0, dia: 9 }
        insertNotif.mockRejectedValueOnce(new Error('db'))
        expect((await procesarComando({ texto: '¿Qué turnos tengo mañana?' })).status).toBe(200)
    })
})
