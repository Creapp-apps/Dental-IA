import { describe, it, expect, vi, beforeEach } from 'vitest'

const requireActor = vi.fn()
vi.mock('@/lib/auth/actor', () => ({ requireActor: () => requireActor() }))

let addon = true
vi.mock('@/lib/supabase/admin', () => ({
    createAdminClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { addon_muela: addon } }) }) }) }) }),
}))

const getPacienteById = vi.fn()
const idsPacientesDelProfesional = vi.fn()
vi.mock('@/lib/supabase/queries', () => ({
    getPacienteById: (...a: unknown[]) => getPacienteById(...a),
    idsPacientesDelProfesional: () => idsPacientesDelProfesional(),
}))

let datos: Record<string, { data: unknown[] | null; error: unknown }> = {}
const filtros: Array<{ tabla: string; col: string; val: unknown }> = []
vi.mock('@/lib/supabase/server', () => ({
    createClient: async () => ({
        from: (tabla: string) => {
            const q: any = {
                select: () => q,
                eq: (col: string, val: unknown) => { filtros.push({ tabla, col, val }); return q },
                order: () => q,
                limit: async () => datos[tabla],
                then: (res: (v: unknown) => void) => res(datos[tabla]),
            }
            return q
        },
    }),
}))

import { obtenerFichaTV } from './ficha-tv'

const ID = '11111111-2222-4333-8444-555555555555'
const AHORA = new Date('2026-12-10T17:00:00Z')
const actorOk = { ok: true, actor: { userId: 'u1', tenantId: 't1', rol: 'admin', profesionalId: null, esSuperadmin: false } }
const pacienteCompleto = { id: ID, nombre: 'Juan Sebastian', apellido: 'Maza', fecha_nacimiento: '1990-12-11', nro_historia_clinica: 1234, odontograma_tipo: 'ADULTO', dni: '30111222', telefono: '2235551234', email: 'j@x.com', direccion: 'Calle 1', notas_internas: 'privado' }

beforeEach(() => {
    vi.clearAllMocks()
    filtros.length = 0
    requireActor.mockResolvedValue(actorOk)
    addon = true
    idsPacientesDelProfesional.mockResolvedValue(null) // admin: sin restricción
    getPacienteById.mockResolvedValue(pacienteCompleto)
    datos = {
        turnos: { data: [{ fecha_inicio: '2026-12-12T13:00:00Z', fecha_fin: '2026-12-12T13:30:00Z', estado: 'CONFIRMADO', profesional: { nombre: 'Laura', apellido: 'Pérez' }, tipo_tratamiento: { nombre: 'Control' } }], error: null },
        historial_clinico: { data: [{ fecha: '2026-11-01', observaciones: 'Todo bien', procedimiento_realizado: 'Limpieza', piezas_tratadas: ['11'], profesional: { nombre: 'Laura', apellido: 'Pérez' } }], error: null },
        odontograma_piezas: { data: [{ pieza: '11', estado: 'CARIES', cara: 'top' }], error: null },
    }
})

describe('obtenerFichaTV', () => {
    it('un id que no es UUID se rechaza sin tocar nada', async () => {
        const r = await obtenerFichaTV('no-es-uuid', AHORA)
        expect(r.status).toBe(400)
        expect(requireActor).not.toHaveBeenCalled()
        expect(getPacienteById).not.toHaveBeenCalled()
    })
    it('sin sesión → 401', async () => {
        requireActor.mockResolvedValue({ ok: false, error: 'No autorizado' })
        expect((await obtenerFichaTV(ID, AHORA)).status).toBe(401)
        expect(getPacienteById).not.toHaveBeenCalled()
    })
    it('consultorio sin el add-on de Muela → 403', async () => {
        addon = false
        const r = await obtenerFichaTV(ID, AHORA)
        expect(r.status).toBe(403)
        expect(getPacienteById).not.toHaveBeenCalled()
    })
    it('un profesional no abre fichas fuera de su alcance → 404, sin leer nada', async () => {
        idsPacientesDelProfesional.mockResolvedValue(['otro-paciente'])
        const r = await obtenerFichaTV(ID, AHORA)
        expect(r.status).toBe(404)
        expect(getPacienteById).not.toHaveBeenCalled()
    })
    it('un profesional sí abre la ficha de un paciente de su alcance', async () => {
        idsPacientesDelProfesional.mockResolvedValue([ID])
        expect((await obtenerFichaTV(ID, AHORA)).status).toBe(200)
    })
    it('paciente inexistente o de otro consultorio → 404', async () => {
        getPacienteById.mockResolvedValue(null)
        expect((await obtenerFichaTV(ID, AHORA)).status).toBe(404)
    })
    it('camino feliz: devuelve la ficha resumida', async () => {
        const r = await obtenerFichaTV(ID, AHORA)
        expect(r.status).toBe(200)
        expect(r.ficha).toMatchObject({
            nombre: 'Juan Sebastian Maza',
            edad: 35,
            nroHistoria: '1234',
            odontogramaTipo: 'ADULTO',
            piezas: [{ pieza: '11', estado: 'CARIES', cara: 'top' }],
            proximosTurnos: [{ fecha: '2026-12-12', hora: '10:00', tratamiento: 'Control', profesional: 'Laura Pérez' }],
            historial: [{ fecha: '2026-11-01', procedimiento: 'Limpieza', observaciones: 'Todo bien', piezas: ['11'], profesional: 'Laura Pérez' }],
        })
    })
    it('PRIVACIDAD: el origen trae DNI, teléfono, email, dirección y notas, y nada de eso sale', async () => {
        const r = await obtenerFichaTV(ID, AHORA)
        const texto = JSON.stringify(r)
        for (const prohibido of ['30111222', '2235551234', 'j@x.com', 'Calle 1', 'privado']) expect(texto).not.toContain(prohibido)
    })
    it('todas las consultas se acotan al paciente pedido', async () => {
        await obtenerFichaTV(ID, AHORA)
        for (const tabla of ['turnos', 'historial_clinico', 'odontograma_piezas']) {
            expect(filtros).toContainEqual({ tabla, col: 'paciente_id', val: ID })
        }
    })
    it('si una consulta falla no se muestra una ficha incompleta como si estuviera completa → 500', async () => {
        datos.historial_clinico = { data: null, error: { message: 'boom' } }
        const r = await obtenerFichaTV(ID, AHORA)
        expect(r.status).toBe(500)
        expect(r.ficha).toBeUndefined()
    })
})
