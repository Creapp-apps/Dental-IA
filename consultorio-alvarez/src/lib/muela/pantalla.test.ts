import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const rpc = vi.fn()
const insertTV = vi.fn()
vi.mock('@/lib/supabase/admin', () => ({
    createAdminClient: () => ({ rpc: (...a: unknown[]) => rpc(...a), from: (tabla: string) => ({ insert: (fila: unknown) => insertTV(tabla, fila) }) }),
}))
const turnosDelDia = vi.fn()
vi.mock('./agenda-dia', () => ({ turnosDelDia: (...a: unknown[]) => turnosDelDia(...a) }))

import { emitirPantalla, eventoPensando, publicarRespuesta } from './pantalla'

const T = '11111111-1111-1111-1111-111111111111'
beforeEach(() => {
    vi.clearAllMocks()
    rpc.mockResolvedValue({ error: null })
    insertTV.mockResolvedValue({ error: null })
    turnosDelDia.mockResolvedValue([])
})
afterEach(() => vi.useRealTimers())

describe('emitirPantalla', () => {
    it('llama a muela_emitir con el topic del consultorio y un seq', async () => {
        await emitirPantalla(T, { tipo: 'escuchando' })
        expect(rpc).toHaveBeenCalledWith('muela_emitir', { p_topic: `muela:${T}`, p_event: 'muela', p_payload: expect.objectContaining({ tipo: 'escuchando', seq: expect.any(Number) }) })
    })
    it('seq estrictamente creciente aunque sea el mismo milisegundo', async () => {
        vi.useFakeTimers({ toFake: ['Date'] })
        vi.setSystemTime(new Date('2026-12-09T15:00:00Z'))
        await emitirPantalla(T, { tipo: 'escuchando' })
        await emitirPantalla(T, { tipo: 'cancelado' })
        const [a, b] = rpc.mock.calls.map((c) => (c[1] as { p_payload: { seq: number } }).p_payload.seq)
        expect(b).toBeGreaterThan(a)
    })
    it('si Realtime devuelve error, no lanza (best-effort)', async () => {
        rpc.mockResolvedValue({ error: { message: 'no partition' } })
        await expect(emitirPantalla(T, { tipo: 'escuchando' })).resolves.toBeUndefined()
    })
    it('si el rpc explota, no lanza', async () => {
        rpc.mockRejectedValue(new Error('red'))
        await expect(emitirPantalla(T, { tipo: 'escuchando' })).resolves.toBeUndefined()
    })
    it('si Realtime cuelga, corta a los 2 s y no bloquea el comando', async () => {
        vi.useFakeTimers()
        rpc.mockReturnValue(new Promise(() => {}))
        const p = emitirPantalla(T, { tipo: 'escuchando' })
        await vi.advanceTimersByTimeAsync(2100)
        await expect(p).resolves.toBeUndefined()
    })
})

describe('emitirPantalla: doble escritura para el modo TV', () => {
    it('además de Realtime, guarda el mismo evento (sin el seq de Realtime) en muela_tv_eventos', async () => {
        await emitirPantalla(T, { tipo: 'pensando', transcripcion: 'hola' })
        expect(rpc).toHaveBeenCalledTimes(1)
        expect(insertTV).toHaveBeenCalledWith('muela_tv_eventos', { tenant_id: T, payload: { tipo: 'pensando', transcripcion: 'hola' } })
    })
    it('si Realtime falla, igual se guarda para la tele', async () => {
        rpc.mockRejectedValue(new Error('red'))
        await expect(emitirPantalla(T, { tipo: 'escuchando' })).resolves.toBeUndefined()
        expect(insertTV).toHaveBeenCalledTimes(1)
    })
    it('si falla el guardado para la tele, Realtime igual sale y no lanza', async () => {
        insertTV.mockResolvedValue({ error: { message: 'tabla inexistente' } })
        await expect(emitirPantalla(T, { tipo: 'escuchando' })).resolves.toBeUndefined()
        expect(rpc).toHaveBeenCalledTimes(1)
        insertTV.mockRejectedValue(new Error('boom'))
        await expect(emitirPantalla(T, { tipo: 'cancelado' })).resolves.toBeUndefined()
    })
    it('si Realtime cuelga, el guardado para la tele no se frena por eso', async () => {
        vi.useFakeTimers()
        rpc.mockReturnValue(new Promise(() => {}))
        const p = emitirPantalla(T, { tipo: 'escuchando' })
        await vi.advanceTimersByTimeAsync(2100)
        await p
        expect(insertTV).toHaveBeenCalledTimes(1)
    })
})

describe('eventoPensando', () => {
    it('tapa números largos y omite la transcripción vacía', () => {
        expect(eventoPensando('DNI 30111222')).toEqual({ tipo: 'pensando', transcripcion: 'DNI •••' })
        expect(eventoPensando('')).toEqual({ tipo: 'pensando' })
        expect(eventoPensando(undefined)).toEqual({ tipo: 'pensando' })
    })
})

describe('publicarRespuesta', () => {
    const turno = (ini: string, pac: string) => ({ fecha_inicio: ini, fecha_fin: ini, estado: 'CONFIRMADO', paciente: { nombre: pac.split(' ')[0], apellido: pac.split(' ')[1] }, profesional: { nombre: 'Laura', apellido: 'Pérez' }, tipo_tratamiento: { nombre: 'Limpieza' } })
    const payload = () => rpc.mock.calls.at(-1)![1].p_payload

    it('texto simple: no busca la agenda', async () => {
        await publicarRespuesta(T, { tipo: 'texto', texto: 'hola' })
        expect(turnosDelDia).not.toHaveBeenCalled()
        expect(payload()).toMatchObject({ tipo: 'respuesta', texto: 'hola' })
    })
    it('navegar a la agenda: trae ese día y abrevia pacientes', async () => {
        turnosDelDia.mockResolvedValue([turno('2026-12-11T13:00:00Z', 'Rosa Díaz')])
        await publicarRespuesta(T, { tipo: 'navegar', texto: 'Te muestro…', destino: { tipo: 'agenda', fecha: '2026-12-11' } })
        expect(turnosDelDia).toHaveBeenCalledWith('2026-12-11')
        expect(payload()).toMatchObject({ tipo: 'agenda', fecha: '2026-12-11', items: [{ hora: '10:00', paciente: 'Rosa D.' }] })
    })
    it('ejecutado: muestra la agenda con el turno nuevo resaltado y completo', async () => {
        turnosDelDia.mockResolvedValue([turno('2026-12-11T13:00:00Z', 'Rosa Díaz'), turno('2026-12-11T22:00:00Z', 'Juan Caserli')])
        await publicarRespuesta(T, { tipo: 'ejecutado', texto: 'Listo', destino: { tipo: 'agenda', fecha: '2026-12-11' }, resaltarHora: '19:00' })
        expect(payload().agenda.items.map((i: { paciente: string }) => i.paciente)).toEqual(['Rosa D.', 'Juan Caserli'])
    })
    it('si falla la carga de la agenda, igual avisa el resultado', async () => {
        turnosDelDia.mockRejectedValue(new Error('db caída'))
        await publicarRespuesta(T, { tipo: 'ejecutado', texto: 'Listo', destino: { tipo: 'agenda', fecha: '2026-12-11' } })
        expect(payload()).toEqual(expect.objectContaining({ tipo: 'ejecutado', texto: 'Listo' }))
        expect(payload().agenda).toBeUndefined()
    })
    it('abrir ficha de paciente: por el canal viaja solo el id (los datos los pide la TV por su cuenta); nada clínico ni de contacto', async () => {
        await publicarRespuesta(T, { tipo: 'navegar', texto: 'Abro la ficha de Camila Rossi.', destino: { tipo: 'paciente', id: 'uuid-123' } })
        expect(payload()).toMatchObject({ tipo: 'paciente', pacienteId: 'uuid-123' })
        expect(Object.keys(payload()).filter((k) => k !== 'seq').sort()).toEqual(['pacienteId', 'texto', 'tipo'])
    })
})
