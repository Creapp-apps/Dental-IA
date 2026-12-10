import { describe, it, expect, beforeEach, vi } from 'vitest'
import { crearBaseFalsa, type BaseFalsa } from './tv-db-falsa'

const ref = vi.hoisted(() => ({ base: null as unknown as BaseFalsa }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ref.base.admin }))

import { fichaParaPase } from './tv-ficha'

const AHORA = new Date('2026-12-10T17:00:00Z')
const hace = (ms: number) => new Date(AHORA.getTime() - ms).toISOString()
const P1 = '11111111-2222-4333-8444-555555555555'
const P_OTRO = '99999999-2222-4333-8444-555555555555'
const dispositivo = { id: 'd1', tenantId: 't1', nombre: 'Sala 1', ultimoVisto: null }

const eventoFicha = (tenant: string, pacienteId: string, edadMs: number) => ({ tenant_id: tenant, created_at: hace(edadMs), payload: { tipo: 'paciente', texto: 'Abro la ficha.', pacienteId } })

beforeEach(() => {
    ref.base = crearBaseFalsa({ muela_tv_eventos: { serial: 'seq' } })
    ref.base.sembrar('pacientes', [
        { id: P1, tenant_id: 't1', nombre: 'Juan Sebastian', apellido: 'Maza', fecha_nacimiento: '1990-12-11', nro_historia_clinica: 1234, odontograma_tipo: 'ADULTO', dni: '30111222', telefono: '2235551234', email: 'j@x.com', direccion: 'Calle 1', notas_internas: 'privado', obra_social: 'OSDE' },
        { id: P_OTRO, tenant_id: 't2', nombre: 'Ajeno', apellido: 'Paciente', fecha_nacimiento: null, nro_historia_clinica: 1, odontograma_tipo: 'ADULTO' },
    ])
    ref.base.sembrar('turnos', [{ id: 'tu1', tenant_id: 't1', paciente_id: P1, fecha_inicio: '2026-12-12T13:00:00Z', fecha_fin: '2026-12-12T13:30:00Z', estado: 'CONFIRMADO', profesional: { nombre: 'Laura', apellido: 'Pérez' }, tipo_tratamiento: { nombre: 'Control' }, notas: 'x' }])
    ref.base.sembrar('historial_clinico', [{ id: 'h1', tenant_id: 't1', paciente_id: P1, fecha: '2026-11-01', observaciones: 'Todo bien', procedimiento_realizado: 'Limpieza', piezas_tratadas: ['11'], presupuesto: 99999, profesional: { nombre: 'Laura', apellido: 'Pérez', matricula: 'MP1' } }])
    ref.base.sembrar('odontograma_piezas', [{ id: 'o1', tenant_id: 't1', paciente_id: P1, pieza: '11', estado: 'CARIES', cara: 'top', notas: 'nota privada' }])
    ref.base.sembrar('muela_tv_eventos', [eventoFicha('t1', P1, 2 * 60_000)])
})

describe('fichaParaPase', () => {
    it('un id que no es UUID → 400, sin tocar la base', async () => {
        const r = await fichaParaPase(dispositivo, 'no-es-uuid', AHORA)
        expect(r.status).toBe(400)
        expect(ref.base.consultas).toHaveLength(0)
    })
    it('Ventana: sin ningún evento de ficha para ese paciente → 403', async () => {
        ref.base.tablas.muela_tv_eventos.length = 0
        const r = await fichaParaPase(dispositivo, P1, AHORA)
        expect(r.status).toBe(403)
        expect(r.ficha).toBeUndefined()
    })
    it('Ventana: un evento de hace 6 minutos ya no alcanza → 403', async () => {
        ref.base.tablas.muela_tv_eventos[0].created_at = hace(6 * 60_000)
        expect((await fichaParaPase(dispositivo, P1, AHORA)).status).toBe(403)
    })
    it('Ventana: un evento de hace 2 minutos → 200 con la ficha resumida', async () => {
        const r = await fichaParaPase(dispositivo, P1, AHORA)
        expect(r.status).toBe(200)
        expect(r.ficha).toMatchObject({
            nombre: 'Juan Sebastian Maza', edad: 35, nroHistoria: '1234', odontogramaTipo: 'ADULTO',
            piezas: [{ pieza: '11', estado: 'CARIES', cara: 'top' }],
            proximosTurnos: [{ fecha: '2026-12-12', hora: '10:00', tratamiento: 'Control', profesional: 'Laura Pérez' }],
            historial: [{ fecha: '2026-11-01', procedimiento: 'Limpieza', observaciones: 'Todo bien', piezas: ['11'], profesional: 'Laura Pérez' }],
        })
    })
    it('Ventana: el evento de OTRO consultorio con ese mismo id no habilita nada → 403', async () => {
        ref.base.tablas.muela_tv_eventos.length = 0
        ref.base.sembrar('muela_tv_eventos', [eventoFicha('t2', P1, 1000)])
        expect((await fichaParaPase(dispositivo, P1, AHORA)).status).toBe(403)
    })
    it('Ventana: un evento de ficha de OTRO paciente no habilita este → 403', async () => {
        ref.base.tablas.muela_tv_eventos.length = 0
        ref.base.sembrar('muela_tv_eventos', [eventoFicha('t1', P_OTRO, 1000)])
        expect((await fichaParaPase(dispositivo, P1, AHORA)).status).toBe(403)
    })
    it('Ventana: un evento que no es de ficha (aunque mencione al paciente) no habilita → 403', async () => {
        ref.base.tablas.muela_tv_eventos.length = 0
        ref.base.sembrar('muela_tv_eventos', [{ tenant_id: 't1', created_at: hace(1000), payload: { tipo: 'respuesta', pacienteId: P1 } }])
        expect((await fichaParaPase(dispositivo, P1, AHORA)).status).toBe(403)
    })
    it('un paciente de otro consultorio no se lee aunque haya un evento (defensa en profundidad) → 404', async () => {
        ref.base.sembrar('muela_tv_eventos', [eventoFicha('t1', P_OTRO, 1000)])
        const r = await fichaParaPase(dispositivo, P_OTRO, AHORA)
        expect(r.status).toBe(404)
        expect(r.ficha).toBeUndefined()
    })
    it('todas las lecturas se acotan al consultorio del pase y al paciente pedido', async () => {
        await fichaParaPase(dispositivo, P1, AHORA)
        const filtros = (tabla: string) => ref.base.consultas.filter((c) => c.tabla === tabla).flatMap((c) => c.filtros.map((f) => `${f.col}=${f.val}`))
        expect(filtros('pacientes')).toEqual(expect.arrayContaining([`id=${P1}`, 'tenant_id=t1']))
        for (const tabla of ['turnos', 'historial_clinico', 'odontograma_piezas']) {
            expect(filtros(tabla), tabla).toEqual(expect.arrayContaining([`paciente_id=${P1}`, 'tenant_id=t1']))
        }
        expect(filtros('muela_tv_eventos')).toEqual(expect.arrayContaining(['tenant_id=t1', `payload->>pacienteId=${P1}`, 'payload->>tipo=paciente']))
    })
    it('PRIVACIDAD: DNI, teléfono, email, dirección, obra social, notas, importes y matrícula no salen', async () => {
        const texto = JSON.stringify(await fichaParaPase(dispositivo, P1, AHORA))
        for (const prohibido of ['30111222', '2235551234', 'j@x.com', 'Calle 1', 'privado', 'OSDE', 'nota privada', '99999', 'MP1']) expect(texto).not.toContain(prohibido)
    })
    it('si falla una lectura, no se muestra una ficha incompleta → 500', async () => {
        ref.base.fallarTabla('historial_clinico')
        const r = await fichaParaPase(dispositivo, P1, AHORA)
        expect(r.status).toBe(500)
        expect(r.ficha).toBeUndefined()
    })
    it('si falla la consulta de la ventana, tampoco se entrega nada → 500', async () => {
        ref.base.fallarTabla('muela_tv_eventos')
        const r = await fichaParaPase(dispositivo, P1, AHORA)
        expect(r.status).toBe(500)
    })
})
