import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'
import { construirConfigTV } from './tv-pagina'
import type { FichaTV } from './ficha-tv-core'

const TV = createRequire(import.meta.url)('../../../public/tv/tv.js')
const config = construirConfigTV('test')

const consultorio = { nombre: 'Consultorio Álvarez', logoUrl: null, color: '#113569' }
const ctx = (extra: Record<string, unknown> = {}) => ({ hora: '10:30', dia: 'Jueves 10 de diciembre', consultorio, ficha: null, estadoFicha: 'cargando', config, ...extra })
const render = (vista: Record<string, unknown>, extra: Record<string, unknown> = {}): string => TV.renderEscena({ ...TV.REPOSO, ...vista }, ctx(extra))
const item = (hora: string, paciente: string, resaltado = false) => ({ hora, horaFin: '11:00', paciente, tratamiento: 'Limpieza', profesional: 'Laura Pérez', ...(resaltado ? { resaltado } : {}) })
const contar = (t: string, sub: string) => t.split(sub).length - 1

const FICHA: FichaTV = {
    nombre: 'Juan Sebastian Maza', edad: 35, nroHistoria: '1234', odontogramaTipo: 'ADULTO',
    piezas: [{ pieza: '11', estado: 'CARIES', cara: 'top' }, { pieza: '12', estado: 'AUSENTE', cara: null }, { pieza: '21', estado: 'CORONA', cara: null }],
    proximosTurnos: [{ fecha: '2026-12-12', hora: '10:00', tratamiento: 'Control', profesional: 'Laura Pérez' }],
    ultimoTurno: { fecha: '2026-12-03', hora: '09:30', tratamiento: 'Limpieza', profesional: 'Laura Pérez' },
    historial: [{ fecha: '2026-11-01', procedimiento: 'Limpieza', observaciones: 'Sin novedades', piezas: ['11', '12'], profesional: 'Laura Pérez' }],
}
const NO_INTERACTIVO = /<(button|input|select|textarea|a\s)/i

describe('encabezado', () => {
    it('muestra el nombre del consultorio y el estado de la conexión', () => {
        const h = TV.renderEncabezado(consultorio, 'conectada')
        expect(h).toContain('Consultorio Álvarez')
        expect(h).toContain('Muela conectada')
        expect(TV.renderEncabezado(consultorio, 'reconectando')).toContain('Reconectando')
        expect(TV.renderEncabezado(null, 'conectando')).toContain('Conectando')
    })
    it('el logo solo se usa si es una dirección http(s); otra cosa (javascript:, data:) se ignora', () => {
        expect(TV.renderEncabezado({ ...consultorio, logoUrl: 'https://x.com/logo.png' }, 'conectada')).toContain('<img class="logo" src="https://x.com/logo.png"')
        for (const mala of ['javascript:alert(1)', 'data:text/html,x', '//x.com/a.png', ' https://x.com/a.png']) {
            expect(TV.renderEncabezado({ ...consultorio, logoUrl: mala }, 'conectada'), mala).not.toContain('<img')
        }
    })
})

describe('escenas simples', () => {
    it('reposo: reloj, día y ayuda', () => {
        const h = render({ modo: 'reposo' })
        for (const t of ['10:30', 'Jueves 10 de diciembre', 'Muela está lista']) expect(h).toContain(t)
    })
    it('escuchando: 21 barras y el texto', () => {
        const h = render({ modo: 'escuchando' })
        expect(h).toContain('Escuchando')
        expect(contar(h, 'class="barra"')).toBe(21)
    })
    it('pensando: muestra la transcripción y los tres puntos', () => {
        const h = render({ modo: 'pensando', transcripcion: 'qué turnos hay mañana' })
        expect(h).toContain('qué turnos hay mañana')
        expect(contar(h, 'class="punto"')).toBe(3)
        expect(render({ modo: 'pensando' })).not.toContain('“')
    })
    it('respuesta, error y opciones; la transcripción del pedido se ve arriba', () => {
        expect(render({ modo: 'respuesta', kind: 'texto', texto: 'Hola, soy Muela', transcripcion: 'hola muela' })).toContain('“hola muela”')
        const err = render({ modo: 'respuesta', kind: 'error', texto: 'Algo falló' })
        expect(err).toContain('Algo falló')
        expect(err).toContain('tarjeta-error')
        const op = render({ modo: 'respuesta', kind: 'pregunta', texto: '¿Cuál?', opciones: ['Juan Pablo Caserli', 'Juan Pablo Casermeiro'] })
        expect(op).toContain('Juan Pablo Casermeiro')
        expect(contar(op, '<li class="opcion">')).toBe(2)
    })
    it('propuesta: pide confirmación', () => expect(render({ modo: 'propuesta', texto: 'Agendo a Juan… ¿Confirmo?' })).toContain('Esperando confirmación'))
})

describe('agenda, ocupación y ejecutado', () => {
    it('agenda: fecha larga, cantidad, abreviados y el turno nuevo resaltado', () => {
        const h = render({ modo: 'agenda', fecha: '2026-12-11', texto: 't', items: [item('10:00', 'Rosa D.'), item('19:00', 'Juan Pablo Caserli', true)] })
        for (const t of ['Viernes 11 de diciembre', '2 turnos', 'Rosa D.', 'Juan Pablo Caserli', 'Limpieza · Laura Pérez']) expect(h).toContain(t)
        expect(contar(h, 'class="turno resaltado"')).toBe(1)
        expect(render({ modo: 'agenda', fecha: '2026-12-11', texto: 't', items: [item('10:00', 'Rosa D.')] })).toContain('1 turno<')
    })
    it('agenda: muestra 8 filas como máximo y avisa cuántas faltan', () => {
        const items = Array.from({ length: 12 }, (_, i) => item(`${String(8 + i).padStart(2, '0')}:00`, 'Ana G.'))
        const h = render({ modo: 'agenda', fecha: '2026-12-11', texto: 't', items })
        expect(contar(h, 'class="turno"')).toBe(8)
        expect(h).toContain('y 4 más…')
    })
    it('agenda sin turnos', () => expect(render({ modo: 'agenda', fecha: '2026-12-11', texto: 't', items: [] })).toContain('No hay turnos'))
    it('ocupación: franjas, o "El día está libre."', () => {
        expect(render({ modo: 'ocupacion', fecha: '2026-12-11', franjas: [{ desde: '10:00', hasta: '10:30', profesional: 'Laura Pérez' }] })).toContain('10:00 – 10:30')
        expect(render({ modo: 'ocupacion', fecha: '2026-12-11', franjas: [] })).toContain('El día está libre.')
    })
    it('ejecutado: check y agenda compacta de hasta 6 filas', () => {
        const items = Array.from({ length: 9 }, (_, i) => item(`${String(8 + i).padStart(2, '0')}:00`, 'Ana G.'))
        const h = render({ modo: 'ejecutado', texto: 'Listo, el turno quedó agendado.', fecha: '2026-12-11', items })
        expect(h).toContain('Listo, el turno quedó agendado.')
        expect(h).toContain('class="check"')
        expect(contar(h, 'class="turno"')).toBe(6)
        expect(h).toContain('y 3 más…')
        expect(render({ modo: 'ejecutado', texto: 'Listo.' })).not.toContain('class="turno"')
    })
})

describe('ficha del paciente', () => {
    it('paciente sin id: solo el aviso', () => {
        const h = render({ modo: 'paciente', texto: 'Abro la ficha de Camila Rossi.' })
        expect(h).toContain('Camila Rossi')
        expect(h).not.toContain('Odontograma')
    })
    it('con id: "Cargando la ficha…" y, si falla, "No pude cargar la ficha en esta pantalla."', () => {
        expect(render({ modo: 'paciente', texto: 'Abro la ficha.', pacienteId: 'p1' }, { estadoFicha: 'cargando' })).toContain('Cargando la ficha…')
        expect(render({ modo: 'paciente', texto: 'Abro la ficha.', pacienteId: 'p1' }, { estadoFicha: 'error' })).toContain('No pude cargar la ficha en esta pantalla.')
        // "ok" sin ficha cargada no rompe
        expect(render({ modo: 'paciente', texto: 'Abro la ficha.', pacienteId: 'p1' }, { estadoFicha: 'ok', ficha: null })).toContain('Cargando la ficha…')
    })
    it('ficha completa: nombre, edad, historia, turnos, historia clínica y odontograma', () => {
        const h = render({ modo: 'paciente', texto: 'Abro la ficha.', pacienteId: 'p1' }, { estadoFicha: 'ok', ficha: FICHA })
        for (const t of ['Juan Sebastian Maza', '35 años', 'HC N° 1234', 'sáb 12/12', '10:00', 'Control', 'Último', 'Historia clínica', 'Limpieza', 'Sin novedades', 'Odontograma']) expect(h, t).toContain(t)
    })
    it('sin datos: textos vacíos claros, sin edad ni número de historia', () => {
        const h = TV.renderFicha({ ...FICHA, edad: null, nroHistoria: null, proximosTurnos: [], ultimoTurno: null, historial: [], piezas: [] }, config)
        expect(h).toContain('Sin turnos registrados')
        expect(h).toContain('Sin evoluciones registradas')
        expect(h).not.toContain('HC N°')
    })
})

describe('odontograma', () => {
    const odonto = (tipo: string, piezas: unknown[] = []) => TV.renderOdontograma(tipo, piezas, config) as string
    it('32 piezas permanentes, 20 temporarias, 52 en dentición mixta', () => {
        expect(contar(odonto('ADULTO'), 'aria-label="Pieza ')).toBe(32)
        expect(contar(odonto('NINO'), 'aria-label="Pieza ')).toBe(20)
        expect(contar(odonto('MIXTO'), 'aria-label="Pieza ')).toBe(52)
    })
    it('un tipo desconocido cae en ADULTO', () => expect(contar(odonto('RARO'), 'aria-label="Pieza ')).toBe(32))
    it('CARIES pinta la cara con su color; CORONA pinta toda la pieza', () => {
        const h = odonto('ADULTO', [{ pieza: '11', estado: 'CARIES', cara: 'top' }, { pieza: '21', estado: 'CORONA', cara: null }])
        expect(h).toContain('fill="#ef4444"')
        expect(h).toContain('fill="#f59e0b"')
    })
    it('AUSENTE dibuja la X roja y no pinta caras', () => {
        const h = odonto('ADULTO', [{ pieza: '12', estado: 'AUSENTE', cara: null }])
        expect(h).toContain('stroke="#ef4444" stroke-width="3"')
        expect(h).not.toContain('fill="#ef4444"')
    })
    it('la leyenda muestra los 9 estados (de la configuración de la app)', () => {
        expect(contar(odonto('ADULTO'), 'class="leyenda-item"')).toBe(9)
        expect(odonto('ADULTO')).toContain('En tratamiento')
    })
    it('un estado o pieza desconocidos no rompen', () => {
        expect(() => odonto('ADULTO', [{ pieza: '99', estado: 'RARO', cara: 'top' }, { pieza: '11', estado: 'SANO', cara: 'GLOBAL' }])).not.toThrow()
    })
})

describe('Review Focus 5: nada dinámico se ejecuta ni rompe la página', () => {
    const MALO = '<img src=x onerror=alert(1)></script><script>alert(2)</script>'
    const sinAtaque = (h: string) => {
        expect(h).not.toContain('<img src=x')
        expect(h).not.toContain('<script')
        expect(h).not.toContain('</script')
    }
    it('consultorio, transcripción, respuesta, opciones, agenda y ocupación escapan HTML', () => {
        sinAtaque(TV.renderEncabezado({ ...consultorio, nombre: MALO }, 'conectada'))
        sinAtaque(render({ modo: 'pensando', transcripcion: MALO }))
        sinAtaque(render({ modo: 'respuesta', kind: 'pregunta', texto: MALO, opciones: [MALO], transcripcion: MALO }))
        sinAtaque(render({ modo: 'agenda', fecha: '2026-12-11', texto: 't', items: [{ ...item('10:00', MALO), tratamiento: MALO, profesional: MALO }] }))
        sinAtaque(render({ modo: 'ocupacion', fecha: '2026-12-11', franjas: [{ desde: MALO, hasta: MALO, profesional: MALO }] }))
        sinAtaque(render({ modo: 'propuesta', texto: MALO }))
        expect(render({ modo: 'pensando', transcripcion: MALO })).toContain('&lt;img')
    })
    it('la ficha escapa nombre, observaciones, procedimiento, tratamiento y profesional', () => {
        const mala: FichaTV = {
            ...FICHA, nombre: MALO,
            proximosTurnos: [{ fecha: '2026-12-12', hora: MALO, tratamiento: MALO, profesional: MALO }],
            ultimoTurno: { fecha: MALO, hora: MALO, tratamiento: MALO, profesional: MALO },
            historial: [{ fecha: MALO, procedimiento: MALO, observaciones: MALO, piezas: [MALO], profesional: MALO }],
            piezas: [{ pieza: MALO, estado: MALO, cara: MALO }],
        }
        sinAtaque(TV.renderFicha(mala, config))
    })
    it('ninguna escena trae botones, campos ni enlaces', () => {
        const escenas = [
            render({ modo: 'reposo' }), render({ modo: 'escuchando' }), render({ modo: 'pensando', transcripcion: 'x' }),
            render({ modo: 'respuesta', kind: 'pregunta', texto: 't', opciones: ['a'] }), render({ modo: 'propuesta', texto: 't' }),
            render({ modo: 'agenda', fecha: '2026-12-11', texto: 't', items: [item('10:00', 'Ana')] }), render({ modo: 'ocupacion', fecha: '2026-12-11', franjas: [] }),
            render({ modo: 'ejecutado', texto: 't', fecha: '2026-12-11', items: [item('10:00', 'Ana')] }),
            render({ modo: 'paciente', texto: 't', pacienteId: 'p' }, { estadoFicha: 'ok', ficha: FICHA }), TV.renderEncabezado(consultorio, 'conectada'),
        ]
        for (const e of escenas) expect(e).not.toMatch(NO_INTERACTIVO)
    })
})
