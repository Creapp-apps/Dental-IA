import { describe, it, expect } from 'vitest'
import { combinarArgs, completarBorrador, descripcionPedidoEnCurso, elegirOpcion, faltanteDe, limpiarRespuesta, preguntaFaltante, type Borrador } from './conversacion-core'

const HOY = '2026-12-09' // miércoles

describe('faltanteDe', () => {
    it('agendar: paciente → día/hora → tratamiento', () => {
        expect(faltanteDe('agendar_turno', {})).toBe('paciente')
        expect(faltanteDe('agendar_turno', { paciente: 'X' })).toBe('fecha_hora')
        expect(faltanteDe('agendar_turno', { paciente: 'X', fecha: '2026-12-14' })).toBe('hora')
        expect(faltanteDe('agendar_turno', { paciente: 'X', hora: '10:00' })).toBe('fecha')
        expect(faltanteDe('agendar_turno', { paciente: 'X', fecha: '2026-12-14', hora: '10:00' })).toBe('tratamiento')
        expect(faltanteDe('agendar_turno', { paciente: 'X', fecha: '2026-12-14', hora: '10:00', tratamiento: 'limpieza' })).toBeNull()
    })
    it('los datos vacíos o en blanco cuentan como faltantes', () => expect(faltanteDe('cancelar_turno', { paciente: '  ', fecha: '' })).toBe('paciente'))
    it('otras herramientas', () => {
        expect(faltanteDe('cancelar_turno', { paciente: 'X' })).toBe('fecha')
        expect(faltanteDe('reprogramar_turno', { paciente: 'X' })).toBe('fecha_hora')
        expect(faltanteDe('mostrar_paciente', {})).toBe('paciente')
        expect(faltanteDe('mostrar_agenda', {})).toBe('fecha')
    })
})

describe('preguntaFaltante', () => {
    it('menciona al paciente cuando ya se sabe', () => {
        expect(preguntaFaltante('agendar_turno', { paciente: 'Camila Rossi' }, 'tratamiento')).toBe('¿Para qué tratamiento agendo a Camila Rossi?')
        expect(preguntaFaltante('agendar_turno', { paciente: 'Camila Rossi' }, 'fecha_hora')).toBe('¿Qué día y a qué hora agendo a Camila Rossi?')
        expect(preguntaFaltante('cancelar_turno', { paciente: 'Ana' }, 'fecha')).toBe('¿Qué día es el turno de Ana que querés cancelar?')
        expect(preguntaFaltante('cancelar_turno', { paciente: 'Ana' }, 'turno')).toBe('¿A qué hora es el turno de Ana que querés cancelar?')
    })
    it('sin paciente conocido no deja "undefined"', () => {
        for (const f of ['paciente', 'fecha_hora', 'fecha', 'hora', 'tratamiento', 'turno', 'profesional'] as const) {
            for (const h of ['agendar_turno', 'cancelar_turno', 'reprogramar_turno', 'mostrar_agenda'] as const) expect(preguntaFaltante(h, {}, f)).not.toMatch(/undefined|null/)
        }
    })
})

describe('descripcionPedidoEnCurso (va al prompt: NUNCA datos de nadie)', () => {
    it('frase fija', () => {
        expect(descripcionPedidoEnCurso({ herramienta: 'agendar_turno', faltante: 'tratamiento' })).toBe('agendar un turno; falta el tratamiento')
        expect(descripcionPedidoEnCurso(null)).toBeUndefined()
    })
})

describe('limpiarRespuesta', () => {
    it.each([
        ['una limpieza', 'limpieza'],
        ['para una limpieza, por favor', 'limpieza'],
        ['con la doctora Pérez', 'Pérez'],
        ['con el doctor Álvarez.', 'Álvarez'],
        ['a Camila Rossi', 'Camila Rossi'],
        ['es Camila Rossi', 'Camila Rossi'],
        ['el paciente Juan Pablo Caserli', 'Juan Pablo Caserli'],
        ['Camila Rossi', 'Camila Rossi'],
        ['   ', ''],
    ])('%s → %s', (t, esp) => expect(limpiarRespuesta(t)).toBe(esp))
    it('si todo es relleno, devuelve el original en vez de vacío', () => expect(limpiarRespuesta('para el')).toBe('para el'))
})

describe('elegirOpcion', () => {
    const O = ['Juan Pablo Caserli', 'Juan Pablo Casermeiro']
    it('por ordinal', () => {
        expect(elegirOpcion('el primero', O)).toEqual({ tipo: 'unico', indice: 0 })
        expect(elegirOpcion('la segunda', O)).toEqual({ tipo: 'unico', indice: 1 })
        expect(elegirOpcion('el 2', O)).toEqual({ tipo: 'unico', indice: 1 })
        expect(elegirOpcion('el último', O)).toEqual({ tipo: 'unico', indice: 1 })
    })
    it('un ordinal fuera de rango no vale', () => expect(elegirOpcion('el quinto', O).tipo).toBe('ninguno'))
    it('por apellido', () => {
        expect(elegirOpcion('el Caserli', O)).toEqual({ tipo: 'unico', indice: 0 })
        expect(elegirOpcion('Casermeiro', O)).toEqual({ tipo: 'unico', indice: 1 })
    })
    it('por nombre completo', () => expect(elegirOpcion('Juan Pablo Casermeiro', O)).toEqual({ tipo: 'unico', indice: 1 }))
    it('ambiguo si sigue sin distinguir', () => {
        const r = elegirOpcion('Juan Pablo', O)
        expect(r.tipo).toBe('ambiguo')
    })
    it('ninguno si no tiene que ver', () => expect(elegirOpcion('Camila Rossi', O).tipo).toBe('ninguno'))
})

const B = (extra: Partial<Borrador>): Borrador => ({ herramienta: 'agendar_turno', args: { paciente: 'Camila Rossi', fecha: '2026-12-14', hora: '10:00' }, faltante: 'tratamiento', ...extra })

describe('completarBorrador', () => {
    it('tratamiento', () => {
        expect(completarBorrador(B({}), 'una limpieza', HOY)).toEqual({ ok: true, args: { paciente: 'Camila Rossi', fecha: '2026-12-14', hora: '10:00', tratamiento: 'limpieza' } })
    })
    it('tratamiento con opciones ofrecidas', () => {
        const b = B({ opciones: ['Consulta', 'Limpieza', 'Extracción'] })
        expect(completarBorrador(b, 'la segunda', HOY)).toMatchObject({ ok: true, args: { tratamiento: 'Limpieza' } })
        expect(completarBorrador(b, 'extracción', HOY)).toMatchObject({ ok: true, args: { tratamiento: 'Extracción' } })
    })
    it('paciente ambiguo → elige', () => {
        const b = B({ args: { fecha: '2026-12-14', hora: '10:00', tratamiento: 'consulta' }, faltante: 'paciente', opciones: ['Juan Pablo Caserli', 'Juan Pablo Casermeiro'] })
        expect(completarBorrador(b, 'el Caserli', HOY)).toMatchObject({ ok: true, args: { paciente: 'Juan Pablo Caserli' } })
        expect(completarBorrador(b, 'el segundo', HOY)).toMatchObject({ ok: true, args: { paciente: 'Juan Pablo Casermeiro' } })
    })
    it('paciente ambiguo → sigue ambiguo', () => {
        const b = B({ faltante: 'paciente', opciones: ['Juan Pablo Caserli', 'Juan Pablo Casermeiro'] })
        expect(completarBorrador(b, 'Juan Pablo', HOY)).toEqual({ ok: false, motivo: 'ambiguo', opciones: ['Juan Pablo Caserli', 'Juan Pablo Casermeiro'] })
    })
    it('paciente ambiguo → dice otro nombre distinto: se toma como nombre nuevo', () => {
        const b = B({ faltante: 'paciente', opciones: ['Juan Pablo Caserli', 'Juan Pablo Casermeiro'] })
        expect(completarBorrador(b, 'Camila Rossi', HOY)).toMatchObject({ ok: true, args: { paciente: 'Camila Rossi' } })
    })
    it('paciente no encontrado → repite el nombre', () => {
        expect(completarBorrador(B({ args: {}, faltante: 'paciente' }), 'es Camila Rossi', HOY)).toMatchObject({ ok: true, args: { paciente: 'Camila Rossi' } })
    })
    it('profesional', () => {
        expect(completarBorrador(B({ faltante: 'profesional' }), 'con la doctora Pérez', HOY)).toMatchObject({ ok: true, args: { profesional: 'Pérez' } })
    })
    it('día y hora, en un paso o en dos', () => {
        const b = B({ args: { paciente: 'X', tratamiento: 'limpieza' }, faltante: 'fecha_hora' })
        expect(completarBorrador(b, 'el lunes a las 10', HOY)).toMatchObject({ ok: true, args: { fecha: '2026-12-14', hora: '10:00' } })
        expect(completarBorrador(b, 'el lunes', HOY)).toMatchObject({ ok: true, args: { fecha: '2026-12-14' } })
        const solo = completarBorrador(b, 'a las diez y media', HOY)
        expect(solo).toMatchObject({ ok: true, args: { hora: '10:30' } })
        expect((solo as { args: Record<string, string> }).args.fecha).toBeUndefined()
    })
    it('"mañana a la tarde" no confunde "mañana"', () => {
        expect(completarBorrador(B({ faltante: 'fecha_hora', args: { paciente: 'X', tratamiento: 'c' } }), 'mañana a las 5 de la tarde', HOY)).toMatchObject({ ok: true, args: { fecha: '2026-12-10', hora: '17:00' } })
    })
    it('turno a elegir: cancelar usa la hora; reprogramar usa día y hora del turno actual', () => {
        expect(completarBorrador({ herramienta: 'cancelar_turno', args: { paciente: 'X', fecha: '2026-12-11' }, faltante: 'turno' }, 'el de las 10', HOY)).toMatchObject({ ok: true, args: { hora: '10:00' } })
        expect(completarBorrador({ herramienta: 'reprogramar_turno', args: { paciente: 'X', fecha: '2026-12-14', hora: '18:00' }, faltante: 'turno' }, 'el del viernes a las 15', HOY)).toMatchObject({ ok: true, args: { fecha_actual: '2026-12-11', hora_actual: '15:00' } })
    })
    it('lo que no se entiende, no se inventa', () => {
        expect(completarBorrador(B({ faltante: 'fecha_hora' }), 'no sé che', HOY)).toEqual({ ok: false, motivo: 'no_entendi' })
        expect(completarBorrador(B({}), '', HOY)).toEqual({ ok: false, motivo: 'no_entendi' })
        expect(completarBorrador(B({}), '???', HOY)).toEqual({ ok: false, motivo: 'no_entendi' })
        expect(completarBorrador(B({}), undefined, HOY)).toEqual({ ok: false, motivo: 'no_entendi' })
    })
    it('no muta el borrador original', () => {
        const b = B({}); const copia = JSON.stringify(b)
        completarBorrador(b, 'una limpieza', HOY)
        expect(JSON.stringify(b)).toBe(copia)
    })
})

describe('combinarArgs', () => {
    it('lo nuevo se suma a lo recordado y manda', () => {
        expect(combinarArgs({ paciente: 'Camila Rossi', fecha: '2026-12-14' }, { hora: '10:00', fecha: '2026-12-15', transcripcion: 'x' })).toEqual({ paciente: 'Camila Rossi', fecha: '2026-12-15', hora: '10:00' })
    })
    it('ignora vacíos y no-strings', () => {
        expect(combinarArgs({ paciente: 'X' }, { hora: '', fecha: 5, tratamiento: '  ' })).toEqual({ paciente: 'X' })
    })
    it('si cambió de paciente es otro pedido: no hereda lo anterior', () => {
        expect(combinarArgs({ paciente: 'Camila Rossi', fecha: '2026-12-14', hora: '10:00' }, { paciente: 'Rodrigo Benítez', tratamiento: 'control' })).toEqual({ paciente: 'Rodrigo Benítez', tratamiento: 'control' })
        expect(combinarArgs({ paciente: 'Camila Rossi', fecha: '2026-12-14' }, { paciente: 'camila rossi', hora: '10:00' })).toEqual({ paciente: 'camila rossi', fecha: '2026-12-14', hora: '10:00' })
    })
})
