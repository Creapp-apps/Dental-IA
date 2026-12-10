// Render de la pantalla espejo en servidor (sin DOM): ninguna vista rompe y ninguna pinta datos sensibles.
import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Escena, PantallaMuela } from './PantallaMuela'
import { FichaVista } from './FichaPacienteTV'
import type { FichaTV } from '@/lib/muela/ficha-tv-core'
import { REPOSO, type VistaPantalla } from '@/lib/muela/pantalla-estado-core'

const render = (v: Partial<VistaPantalla>) => renderToStaticMarkup(createElement(Escena, { vista: { ...REPOSO, ...v } as VistaPantalla, hora: '10:30', dia: 'Jueves 10 de diciembre' }))
const item = (hora: string, paciente: string, resaltado = false) => ({ hora, horaFin: '11:00', paciente, tratamiento: 'Limpieza', profesional: 'Laura Pérez', ...(resaltado ? { resaltado } : {}) })

describe('PantallaMuela', () => {
    it('monta con el nombre del consultorio y el estado inicial, sin romper', () => {
        const html = renderToStaticMarkup(createElement(PantallaMuela, { tenantId: 't1', nombre: 'Consultorio Álvarez', logoUrl: null }))
        expect(html).toContain('Consultorio Álvarez')
        expect(html).toContain('Conectando')
        expect(html).toContain('Activar sonido')
    })

    it('reposo: reloj y fecha', () => {
        const html = render({ modo: 'reposo' })
        expect(html).toContain('10:30')
        expect(html).toContain('Jueves 10 de diciembre')
        expect(html).toContain('Muela está lista')
    })

    it('escuchando y pensando (con transcripción)', () => {
        expect(render({ modo: 'escuchando' })).toContain('Escuchando')
        expect(render({ modo: 'pensando', transcripcion: 'qué turnos hay mañana' })).toContain('qué turnos hay mañana')
    })

    it('respuesta, error y opciones', () => {
        expect(render({ modo: 'respuesta', kind: 'texto', texto: 'Hola, soy Muela' })).toContain('Hola, soy Muela')
        const err = render({ modo: 'respuesta', kind: 'error', texto: 'Algo falló' })
        expect(err).toContain('Algo falló')
        expect(err).toContain('border-red')
        const op = render({ modo: 'respuesta', kind: 'pregunta', texto: '¿Cuál?', opciones: ['Juan Pablo Caserli', 'Juan Pablo Casermeiro'] })
        expect(op).toContain('Juan Pablo Casermeiro')
    })

    it('agenda: lista, resalta el turno nuevo y recorta lo largo', () => {
        const html = render({ modo: 'agenda', fecha: '2026-12-11', texto: 't', items: [item('10:00', 'Rosa D.'), item('19:00', 'Juan Pablo Caserli', true)] })
        expect(html).toContain('Viernes 11 de diciembre')
        expect(html).toContain('Rosa D.')
        expect(html).toContain('Juan Pablo Caserli')
        expect(html).toContain('border-primary')
        const muchos = render({ modo: 'agenda', fecha: '2026-12-11', texto: 't', items: Array.from({ length: 12 }, (_, i) => item(`${String(8 + i).padStart(2, '0')}:00`, 'Ana G.')) })
        expect(muchos).toContain('y 4 más')
        expect(render({ modo: 'agenda', fecha: '2026-12-11', texto: 't', items: [] })).toContain('No hay turnos')
    })

    it('ocupación, paciente y propuesta', () => {
        expect(render({ modo: 'ocupacion', fecha: '2026-12-11', franjas: [{ desde: '10:00', hasta: '10:30', profesional: 'Laura Pérez' }] })).toContain('10:00 – 10:30')
        expect(render({ modo: 'ocupacion', fecha: '2026-12-11', franjas: [] })).toContain('libre')
        expect(render({ modo: 'paciente', texto: 'Abro la ficha de Camila Rossi.' })).toContain('Camila Rossi')
        expect(render({ modo: 'propuesta', texto: 'Agendo a Juan… ¿Confirmo?' })).toContain('Esperando confirmación')
    })

    it('ejecutado: check + agenda del día', () => {
        const html = render({ modo: 'ejecutado', texto: 'Listo, el turno quedó agendado.', fecha: '2026-12-11', items: [item('19:00', 'Juan Pablo Caserli', true)] })
        expect(html).toContain('Listo, el turno quedó agendado.')
        expect(html).toContain('pm-check')
        expect(html).toContain('19:00')
    })

    it('escapa HTML: un nombre malicioso no se inyecta', () => {
        const html = render({ modo: 'agenda', fecha: '2026-12-11', texto: 't', items: [item('10:00', '<img src=x onerror=alert(1)>')] })
        expect(html).not.toContain('<img src=x')
        expect(html).toContain('&lt;img')
    })

    it('paciente sin id (servidor viejo): solo el aviso, sin ficha', () => {
        const html = render({ modo: 'paciente', texto: 'Abro la ficha de Camila Rossi.' })
        expect(html).toContain('Abro la ficha de Camila Rossi.')
        expect(html).not.toContain('Odontograma')
    })

    it('paciente con id: muestra el aviso y "Cargando la ficha" hasta que llegan los datos', () => {
        const html = render({ modo: 'paciente', texto: 'Abro la ficha de Camila Rossi.', pacienteId: 'p1' })
        expect(html).toContain('Abro la ficha de Camila Rossi.')
        expect(html).toContain('Cargando la ficha')
    })
})

const ficha: FichaTV = {
    nombre: 'Juan Sebastian Maza', edad: 35, nroHistoria: '1234', odontogramaTipo: 'ADULTO',
    piezas: [{ pieza: '11', estado: 'CARIES', cara: 'top' }, { pieza: '12', estado: 'AUSENTE', cara: null }, { pieza: '21', estado: 'CORONA', cara: null }],
    proximosTurnos: [{ fecha: '2026-12-12', hora: '10:00', tratamiento: 'Control', profesional: 'Laura Pérez' }],
    ultimoTurno: { fecha: '2026-12-03', hora: '09:30', tratamiento: 'Limpieza', profesional: 'Laura Pérez' },
    historial: [{ fecha: '2026-11-01', procedimiento: 'Limpieza', observaciones: 'Sin novedades', piezas: ['11', '12'], profesional: 'Laura Pérez' }],
}

describe('FichaVista (ficha del paciente en la TV)', () => {
    const html = (f: FichaTV = ficha) => renderToStaticMarkup(createElement(FichaVista, { ficha: f }))

    it('muestra nombre, edad, historia, turnos, historia clínica y odontograma', () => {
        const h = html()
        for (const t of ['Juan Sebastian Maza', '35 años', 'HC N° 1234', 'sáb 12/12', '10:00', 'Control', 'Último', 'Historia clínica', 'Limpieza', 'Sin novedades', 'Odontograma']) expect(h).toContain(t)
    })
    it('odontograma: 32 piezas permanentes, con el color del estado y la X de las ausentes', () => {
        const h = html()
        expect((h.match(/aria-label="Pieza \d\d"/g) ?? []).length).toBe(32)
        expect(h).toContain('#ef4444') // caries
        expect(h).toContain('#f59e0b') // corona
        expect(h).toContain('stroke="#ef4444" stroke-width="3"') // X de ausente
    })
    it('dentición de niño: 20 piezas temporarias; mixta: 52', () => {
        expect((html({ ...ficha, odontogramaTipo: 'NINO' }).match(/aria-label="Pieza \d\d"/g) ?? []).length).toBe(20)
        expect((html({ ...ficha, odontogramaTipo: 'MIXTO' }).match(/aria-label="Pieza \d\d"/g) ?? []).length).toBe(52)
    })
    it('sin datos: textos vacíos claros y no rompe (sin edad ni número de historia)', () => {
        const h = html({ ...ficha, edad: null, nroHistoria: null, proximosTurnos: [], ultimoTurno: null, historial: [], piezas: [] })
        expect(h).toContain('Sin turnos registrados')
        expect(h).toContain('Sin evoluciones registradas')
        expect(h).not.toContain('HC N°')
    })
    it('escapa HTML: una observación maliciosa no se inyecta', () => {
        const h = html({ ...ficha, historial: [{ ...ficha.historial[0], observaciones: '<img src=x onerror=alert(1)>', procedimiento: '<script>x</script>' }] })
        expect(h).not.toContain('<img src=x')
        expect(h).not.toContain('<script>')
        expect(h).toContain('&lt;img')
    })
    it('no tiene ningún botón ni campo editable (solo lectura)', () => {
        const h = html()
        expect(h).not.toMatch(/<(button|input|select|textarea|a )/)
    })
})
