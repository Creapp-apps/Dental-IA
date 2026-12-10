import { describe, it, expect } from 'vitest'
import { abreviarNombre, aEventoPantalla, itemsPublicos, redactarTranscripcion, textoParaVozTV } from './pantalla-core'
import type { ItemAgenda } from './lecturas-core'

const item = (hora: string, paciente: string): ItemAgenda => ({ hora, horaFin: '11:00', paciente, tratamiento: 'Limpieza', profesional: 'Laura Pérez', estado: 'CONFIRMADO' })

describe('abreviarNombre', () => {
    it.each([
        ['Juan Pablo Caserli', 'Juan C.'],
        ['María Fernanda López', 'María L.'],
        ['Ana', 'Ana'],
        ['  Camila   Rossi ', 'Camila R.'],
        ['', 'Paciente'],
        [null, 'Paciente'],
    ])('%s → %s', (n, esp) => expect(abreviarNombre(n as string)).toBe(esp))
})

describe('redactarTranscripcion', () => {
    it('tapa DNI, teléfonos y emails', () => {
        expect(redactarTranscripcion('agendá a Juan DNI 30.111.222 el viernes')).toBe('agendá a Juan DNI ••• el viernes')
        expect(redactarTranscripcion('su teléfono es 11 5555-1234')).toBe('su teléfono es •••')
        expect(redactarTranscripcion('mandale a juan@mail.com')).toBe('mandale a •••')
    })
    it('NO tapa horas ni fechas ni números cortos', () => {
        expect(redactarTranscripcion('el viernes 11 a las 19:30, turno 2026-12-11')).toContain('19:30')
        expect(redactarTranscripcion('a las 19')).toBe('a las 19')
    })
    it('recorta lo muy largo y maneja vacío', () => {
        expect(redactarTranscripcion('x'.repeat(500)).length).toBe(200)
        expect(redactarTranscripcion(undefined)).toBe('')
    })
})

describe('itemsPublicos', () => {
    it('abrevia a todos salvo el turno resaltado', () => {
        const r = itemsPublicos([item('10:00', 'Juan Pablo Caserli'), item('11:00', 'Ana Gómez')], '11:00')
        expect(r.map((i) => i.paciente)).toEqual(['Juan C.', 'Ana Gómez'])
        expect(r[1].resaltado).toBe(true)
        expect(r[0].resaltado).toBeUndefined()
    })
    it('solo copia campos mostrables (nada de estado ni campos extra)', () => {
        const sucio = { ...item('10:00', 'Ana Gómez'), telefono: '1155', dni: '30111222', notas: 'alergia' } as unknown as ItemAgenda
        const json = JSON.stringify(itemsPublicos([sucio]))
        expect(json).not.toMatch(/1155|30111222|alergia|CONFIRMADO/)
    })
})

describe('aEventoPantalla', () => {
    it('agenda: abrevia pacientes', () => {
        const e = aEventoPantalla({ tipo: 'agenda', texto: 't', fecha: '2026-12-10', items: [item('10:00', 'Juan Pablo Caserli')] })
        expect(e).toMatchObject({ tipo: 'agenda', items: [{ paciente: 'Juan C.' }] })
    })
    it('navegar a agenda: usa los turnos del día que le pasan', () => {
        const e = aEventoPantalla({ tipo: 'navegar', texto: 'Te muestro…', destino: { tipo: 'agenda', fecha: '2026-12-11' } }, [item('09:00', 'Rosa Díaz')])
        expect(e).toMatchObject({ tipo: 'agenda', fecha: '2026-12-11', items: [{ paciente: 'Rosa D.' }] })
    })
    it('navegar a paciente: por el canal viaja el texto y SOLO el id; los datos de la ficha los pide la TV por su cuenta', () => {
        const e = aEventoPantalla({ tipo: 'navegar', texto: 'Abro la ficha de Camila Rossi.', destino: { tipo: 'paciente', id: 'uuid-123' } })
        expect(e).toEqual({ tipo: 'paciente', texto: 'Abro la ficha de Camila Rossi.', pacienteId: 'uuid-123' })
    })
    it('ejecutado: la agenda del día resalta SOLO el turno nuevo con nombre completo', () => {
        const e = aEventoPantalla(
            { tipo: 'ejecutado', texto: 'Listo.', destino: { tipo: 'agenda', fecha: '2026-12-11' }, resaltarHora: '19:00' },
            [item('10:00', 'Rosa Díaz'), item('19:00', 'Juan Pablo Caserli')],
        )
        expect(e.tipo).toBe('ejecutado')
        if (e.tipo === 'ejecutado') expect(e.agenda!.items.map((i) => i.paciente)).toEqual(['Rosa D.', 'Juan Pablo Caserli'])
    })
    it('ejecutado sin agenda cargada: solo el texto', () => {
        expect(aEventoPantalla({ tipo: 'ejecutado', texto: 'Listo.' })).toEqual({ tipo: 'ejecutado', texto: 'Listo.' })
    })
    it('pregunta con opciones, error y propuesta', () => {
        expect(aEventoPantalla({ tipo: 'pregunta', texto: '¿Cuál?', opciones: ['A', 'B'] })).toEqual({ tipo: 'respuesta', kind: 'pregunta', texto: '¿Cuál?', opciones: ['A', 'B'] })
        expect(aEventoPantalla({ tipo: 'error', texto: 'x' })).toMatchObject({ kind: 'error' })
        expect(aEventoPantalla({ tipo: 'propuesta', texto: 'Agendo… ¿Confirmo?', accionId: 'a1', venceEn: 'x' })).toEqual({ tipo: 'propuesta', texto: 'Agendo… ¿Confirmo?' })
    })
    it('la propuesta NO filtra el id de la acción por el canal', () => {
        const e = aEventoPantalla({ tipo: 'propuesta', texto: 't', accionId: 'id-de-accion', venceEn: 'x' })
        expect(JSON.stringify(e)).not.toMatch(/id-de-accion/)
    })
})

describe('textoParaVozTV', () => {
    it('lee respuestas, no los estados intermedios', () => {
        expect(textoParaVozTV({ tipo: 'ejecutado', texto: '**Listo**,  agendado' })).toBe('Listo, agendado')
        expect(textoParaVozTV({ tipo: 'escuchando' })).toBeNull()
        expect(textoParaVozTV({ tipo: 'pensando', transcripcion: 'x' })).toBeNull()
    })
})
