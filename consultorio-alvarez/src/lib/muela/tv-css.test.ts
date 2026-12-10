import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { construirConfigTV, construirPaginaTV } from './tv-pagina'

const RAIZ = path.resolve(__dirname, '../../..')
const TV = createRequire(import.meta.url)('../../../public/tv/tv.js')
// Se ignoran los comentarios: el encabezado del CSS nombra justamente lo que está prohibido usar.
const css = fs.readFileSync(path.join(RAIZ, 'public/tv/tv.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const config = construirConfigTV('t')

// ── Compatibilidad: nada que un navegador de tele con motor ~Chrome 51 no entienda (se ignoraría la regla o toda la hoja) ──
describe('tv.css — compatibilidad con navegadores de tele viejos', () => {
    const PROHIBIDO: Array<[RegExp, string]> = [
        [/(^|[^-\w])(row-|column-|grid-)?gap\s*:/m, 'gap (flex/grid gap llega en Chrome 84; se usan márgenes)'],
        [/clamp\(/, 'clamp()'], [/\b(min|max)\(/, 'min()/max() de CSS'], [/color-mix\(/, 'color-mix()'], [/@layer\b/, '@layer'],
        [/@property\b/, '@property'], [/:is\(/, ':is()'], [/:where\(/, ':where()'], [/:has\(/, ':has()'], [/aspect-ratio/, 'aspect-ratio'],
        [/(^|[^-\w])inset\s*:/m, 'inset:'], [/@container\b/, '@container'], [/oklch\(|oklab\(|\blab\(|\blch\(/, 'colores modernos'],
        [/(^|[;{\s])(translate|scale|rotate)\s*:/m, 'transform individual (translate/scale/rotate)'], [/@import/, '@import (nada externo)'],
        [/url\(\s*['"]?https?:/, 'recursos externos'],
    ]
    it.each(PROHIBIDO)('no usa %s', (re, nombre) => {
        expect(re.test(css), nombre).toBe(false)
    })
    it('las unidades son rem/%/vh/vw: "px" solo en bordes de 1 o 2 px', () => {
        const usos = [...css.matchAll(/(-?\d*\.?\d+)px\b/g)].map((m) => Number(m[1]))
        expect(usos.filter((n) => Math.abs(n) > 2)).toEqual([])
    })
    it('toda variable CSS trae su valor de respaldo: var(--x, valor)', () => {
        expect(css.match(/var\(\s*--[\w-]+\s*\)/g) ?? []).toEqual([])
    })
    it('las propiedades con var() repiten antes un valor fijo, para que un navegador sin variables igual pinte algo', () => {
        const lineas = css.split('\n')
        lineas.forEach((l, i) => {
            const m = /^\s*([\w-]+)\s*:\s*[^;]*var\(/.exec(l)
            if (!m) return
            expect(lineas[i - 1] ?? '', `línea ${i + 1}: ${l.trim()}`).toMatch(new RegExp(`^\\s*${m[1]}\\s*:`))
        })
    })
    it('define las animaciones que usan las escenas', () => {
        for (const a of ['barra', 'punto', 'entrada', 'pulso', 'check']) expect(css).toMatch(new RegExp(`@keyframes\\s+${a}\\b`))
    })
    it('fija un tamaño raíz de respaldo en vw (1 rem = 1 % del ancho) por si el script tarda', () => {
        expect(css).toMatch(/html\s*\{[^}]*font-size:\s*1vw/)
    })
})

// ── Cobertura: toda clase que emite tv.js o la página existe en la hoja de estilos ──
const item = (hora: string, paciente: string, resaltado = false) => ({ hora, horaFin: '11:00', paciente, tratamiento: 'Limpieza', profesional: 'Laura Pérez', ...(resaltado ? { resaltado } : {}) })
const FICHA = {
    nombre: 'Juan Sebastian Maza', edad: 35, nroHistoria: '1234', odontogramaTipo: 'MIXTO',
    piezas: [{ pieza: '11', estado: 'CARIES', cara: 'top' }, { pieza: '12', estado: 'AUSENTE', cara: null }],
    proximosTurnos: [{ fecha: '2026-12-12', hora: '10:00', tratamiento: 'Control', profesional: 'Laura Pérez' }],
    ultimoTurno: { fecha: '2026-12-03', hora: '09:30', tratamiento: 'Limpieza', profesional: 'Laura Pérez' },
    historial: [{ fecha: '2026-11-01', procedimiento: 'Limpieza', observaciones: 'Sin novedades', piezas: ['11'], profesional: 'Laura Pérez' }],
}
const consultorio = { nombre: 'Consultorio Álvarez', logoUrl: 'https://x.com/logo.png', color: '#113569' }
const ctx = (extra: Record<string, unknown> = {}) => ({ hora: '10:30', dia: 'Jueves 10 de diciembre', consultorio, ficha: null, estadoFicha: 'cargando', config, ...extra })
const escena = (v: Record<string, unknown>, extra: Record<string, unknown> = {}) => TV.renderEscena({ ...TV.REPOSO, ...v }, ctx(extra)) as string

function htmlDeTodasLasPantallas(): string {
    const lista = [
        escena({ modo: 'reposo' }), escena({ modo: 'escuchando' }), escena({ modo: 'pensando', transcripcion: 'hola' }),
        escena({ modo: 'respuesta', kind: 'texto', texto: 'Hola', transcripcion: 'x' }), escena({ modo: 'respuesta', kind: 'error', texto: 'Falló' }),
        escena({ modo: 'respuesta', kind: 'pregunta', texto: '¿Cuál?', opciones: ['A', 'B'] }), escena({ modo: 'propuesta', texto: 'Agendo…' }),
        escena({ modo: 'agenda', fecha: '2026-12-11', texto: 't', items: Array.from({ length: 10 }, (_, i) => item(`1${i}:00`, 'Ana G.', i === 0)) }),
        escena({ modo: 'agenda', fecha: '2026-12-11', texto: 't', items: [] }),
        escena({ modo: 'ocupacion', fecha: '2026-12-11', franjas: [{ desde: '10:00', hasta: '10:30', profesional: 'Laura' }] }),
        escena({ modo: 'ocupacion', fecha: '2026-12-11', franjas: [] }),
        escena({ modo: 'ejecutado', texto: 'Listo.', fecha: '2026-12-11', items: Array.from({ length: 8 }, (_, i) => item(`1${i}:00`, 'Ana G.', i === 0)) }),
        escena({ modo: 'paciente', texto: 'Abro la ficha.' }), escena({ modo: 'paciente', texto: 'Abro la ficha.', pacienteId: 'p' }, { estadoFicha: 'error' }),
        escena({ modo: 'paciente', texto: 'Abro la ficha.', pacienteId: 'p' }, { estadoFicha: 'ok', ficha: FICHA }),
        escena({ modo: 'paciente', texto: 'x', pacienteId: 'p' }, { estadoFicha: 'ok', ficha: { ...FICHA, odontogramaTipo: 'ADULTO', proximosTurnos: [], ultimoTurno: null, historial: [] } }),
        TV.renderMarco(consultorio, 'conectada', '<p>x</p>'), TV.renderMarco(consultorio, 'reconectando', '<p>x</p>'), TV.renderMarco(null, 'conectando', '<p>x</p>'),
        TV.renderVinculacion({ codigoFormateado: 'ABCD EFGH', qrSvg: '<svg viewBox="0 0 1 1"/>' }), TV.renderMensajeTV('Muela no está habilitado.'),
        construirPaginaTV({ nonce: 'a1b2c3d4e5f6', version: 'v' }),
    ]
    return lista.join('\n')
}
const clasesUsadas = (html: string): string[] => {
    const set = new Set<string>()
    for (const m of html.matchAll(/class=\\?"([^"\\]+)\\?"/g)) for (const c of m[1].trim().split(/\s+/)) set.add(c)
    return [...set].sort()
}

describe('tv.css — cobertura de clases', () => {
    const usadas = clasesUsadas(htmlDeTodasLasPantallas())
    it('se detectaron las clases de todas las escenas (sanidad del propio test)', () => {
        expect(usadas.length).toBeGreaterThan(80)
        for (const c of ['tv', 'principal', 'ficha', 'odonto', 'qr-caja', 'viejo', 'barra', 'turno', 'resaltado', 'mensaje']) expect(usadas, c).toContain(c)
    })
    it.each(clasesUsadas(htmlDeTodasLasPantallas()))('existe un selector para .%s', (clase) => {
        expect(css, `.${clase}`).toMatch(new RegExp(`\\.${clase.replace(/[-]/g, '\\-')}(?![\\w-])`))
    })
})
