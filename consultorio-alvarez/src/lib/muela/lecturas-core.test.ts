import { describe, it, expect } from 'vitest'
import { aItemsAgenda, franjasOcupadas, horaAR, textoAgenda, textoOcupacion, type TurnoLectura } from './lecturas-core'
import { evaluarLimites, MUELA_MAX_POR_DIA_TENANT, MUELA_MAX_POR_MINUTO } from './limites-core'

// 13:00Z = 10:00 en Argentina (UTC-3)
const T = (ini: string, fin: string, estado: string, pac: string, trat = 'Limpieza'): TurnoLectura => ({
    fecha_inicio: ini, fecha_fin: fin, estado, paciente: { nombre: pac.split(' ')[0], apellido: pac.split(' ')[1] },
    profesional: { nombre: 'Laura', apellido: 'Pérez' }, tipo_tratamiento: { nombre: trat },
})
const turnos = [
    T('2026-12-10T16:00:00Z', '2026-12-10T16:30:00Z', 'PENDIENTE', 'Ana Gómez'),
    T('2026-12-10T13:00:00Z', '2026-12-10T13:30:00Z', 'CONFIRMADO', 'Juan Caserli', 'Consulta'),
    T('2026-12-10T14:00:00Z', '2026-12-10T14:30:00Z', 'CANCELADO', 'Rosa Díaz'),
]

describe('lecturas', () => {
    it('hora en zona Argentina', () => expect(horaAR('2026-12-10T13:00:00Z')).toBe('10:00'))
    it('agenda ordenada, sin cancelados', () => {
        const items = aItemsAgenda(turnos)
        expect(items.map((i) => i.hora)).toEqual(['10:00', '13:00'])
        expect(items[0]).toMatchObject({ paciente: 'Juan Caserli', tratamiento: 'Consulta', profesional: 'Laura Pérez' })
    })
    it('texto de agenda', () => {
        expect(textoAgenda(aItemsAgenda(turnos), '2026-12-10', '2026-12-09')).toBe('jueves 10/12: 2 turnos. 10:00 Juan Caserli (Consulta); 13:00 Ana Gómez (Limpieza).')
        expect(textoAgenda([], '2026-12-09', '2026-12-09')).toBe('Hoy, miércoles 09/12: no hay turnos.')
    })
    it('no filtra datos sensibles: items solo tienen campos mostrables', () => {
        const sucio = [{ ...turnos[0], paciente: { nombre: 'Ana', apellido: 'Gómez', telefono: '1155', dni: '30111222' } }] as unknown as TurnoLectura[]
        expect(JSON.stringify(aItemsAgenda(sucio))).not.toMatch(/1155|30111222/)
    })
    it('ocupación: solo los que bloquean el sillón', () => {
        const f = franjasOcupadas(turnos)
        expect(f.map((x) => x.desde)).toEqual(['10:00', '13:00'])
        expect(textoOcupacion(f, '2026-12-10', '2026-12-09')).toBe('jueves 10/12, horarios ocupados: 10:00 a 10:30; 13:00 a 13:30.')
        expect(textoOcupacion([], '2026-12-10', '2026-12-09')).toMatch(/libre/)
    })
})

describe('límites', () => {
    it('deja pasar bajo el tope', () => expect(evaluarLimites(1, 1)).toBeNull())
    it('corta por minuto y por día', () => {
        expect(evaluarLimites(MUELA_MAX_POR_MINUTO, 0)).toMatch(/rápido/)
        expect(evaluarLimites(0, MUELA_MAX_POR_DIA_TENANT)).toMatch(/límite diario/)
    })
})
