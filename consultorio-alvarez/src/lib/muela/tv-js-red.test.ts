import { describe, it, expect, beforeEach } from 'vitest'
import { createRequire } from 'node:module'
import { construirConfigTV } from './tv-pagina'

const TV = createRequire(import.meta.url)('../../../public/tv/tv.js')
const config = construirConfigTV('v-actual')

const CONSULTORIO = { nombre: 'Consultorio Álvarez', logoUrl: null, color: '#113569' }
const VINCULO = { codigo: 'ABCDEFGH', codigoFormateado: 'ABCD EFGH', secreto: 'secreto-de-la-tele', expiraEn: '2026-12-10T13:40:00.000Z', urlVincular: 'https://x/muela/vincular?c=ABCDEFGH', qrSvg: '<svg viewBox="0 0 10 10"><rect width="10" height="10"/></svg>' }
const FICHA = { nombre: 'Juan Sebastian Maza', edad: 35, nroHistoria: '1234', odontogramaTipo: 'ADULTO', piezas: [], proximosTurnos: [], ultimoTurno: null, historial: [] }
const T0 = Date.UTC(2026, 11, 10, 13, 30, 0) // 10:30 en Argentina

class XHRFalso {
    metodo = ''; url = ''; cabeceras: Record<string, string> = {}; cuerpo: string | undefined; timeout = 0
    status = 0; responseText = ''; abortado = false
    onload: (() => void) | null = null; onerror: (() => void) | null = null; ontimeout: (() => void) | null = null
    constructor(private banco: Banco) {}
    open(m: string, u: string) { this.metodo = m; this.url = u }
    setRequestHeader(k: string, v: string) { this.cabeceras[k] = v }
    send(c?: string) { this.cuerpo = c; this.banco.pendientes.push(this) }
    abort() { this.abortado = true }
    json() { return this.cuerpo ? JSON.parse(this.cuerpo) : null }
    responder(status: number, cuerpo: unknown) { this.quitar(); this.status = status; this.responseText = JSON.stringify(cuerpo); this.onload?.() }
    fallarRed() { this.quitar(); this.onerror?.() }
    vencer() { this.quitar(); this.ontimeout?.() }
    private quitar() { this.banco.pendientes = this.banco.pendientes.filter((x) => x !== this) }
}
interface Banco { pendientes: XHRFalso[]; todos: XHRFalso[] }

function crearEntorno(opciones: { ancho?: number; storage?: Record<string, string> | 'getItemFalla' | 'setItemFalla'; pase?: string } = {}) {
    let t = T0
    let nextId = 1
    const timers: Array<{ id: number; fn: () => void; en: number }> = []
    const banco: Banco = { pendientes: [], todos: [] }
    const almacen: Record<string, string> = typeof opciones.storage === 'object' ? opciones.storage : {}
    if (opciones.pase) almacen.muelaTvPase = opciones.pase
    const pantalla = { html: '' }
    const raiz = { get innerHTML() { return pantalla.html }, set innerHTML(v: string) { pantalla.html = v } }
    const llamadas = { recargar: 0 }
    const entorno = {
        doc: { getElementById: (id: string) => (id === 'muela-tv' ? raiz : null), documentElement: { style: { fontSize: '' } } },
        ventana: { innerWidth: opciones.ancho ?? 1920 },
        xhr: () => { const x = new XHRFalso(banco); banco.todos.push(x); return x },
        storage: {
            getItem: (k: string) => { if (opciones.storage === 'getItemFalla') throw new Error('sin storage'); return k in almacen ? almacen[k] : null },
            setItem: (k: string, v: string) => { if (opciones.storage === 'setItemFalla' || opciones.storage === 'getItemFalla') throw new Error('sin storage'); almacen[k] = v },
            removeItem: (k: string) => { delete almacen[k] },
        },
        setTimeout: (fn: () => void, ms: number) => { const id = nextId++; timers.push({ id, fn, en: t + ms }); return id },
        clearTimeout: (id: number) => { const i = timers.findIndex((x) => x.id === id); if (i >= 0) timers.splice(i, 1) },
        ahora: () => t,
        recargar: () => { llamadas.recargar++ },
        config,
    }
    /** Avanza el reloj y dispara los timers que vencen, en orden. */
    const avanzar = (ms: number) => {
        const fin = t + ms
        for (let guarda = 0; guarda < 10_000; guarda++) {
            timers.sort((a, b) => a.en - b.en)
            const prox = timers[0]
            if (!prox || prox.en > fin) break
            timers.shift()
            t = Math.max(t, prox.en)
            prox.fn()
        }
        t = fin
    }
    const ultima = (fragmento: string) => [...banco.pendientes].reverse().find((x) => x.url.includes(fragmento))
    const pedidos = (fragmento: string) => banco.todos.filter((x) => x.url.includes(fragmento))
    return { entorno, avanzar, ultima, pedidos, pantalla, almacen, llamadas, banco, reloj: () => t, fijarReloj: (v: number) => { t = v } }
}

type E = ReturnType<typeof crearEntorno>
const PASE = 'pase-de-la-tele-0123456789abcdefghijklmn'
const respuestaEventos = (eventos: unknown[] = [], seq = 0, extra: Record<string, unknown> = {}) => ({ eventos, seq, v: 'v-actual', ahora: T0, consultorio: CONSULTORIO, ...extra })

let e: E
let tele: { detener(): void }
beforeEach(() => { e = crearEntorno() })

describe('vinculación por QR', () => {
    it('sin pase guardado: pide un vínculo y muestra el QR, el código y los tres pasos', () => {
        tele = TV.iniciar(e.entorno)
        const x = e.ultima('/api/tv/vinculo')!
        expect(x.metodo).toBe('POST')
        expect(x.url).toBe('/api/tv/vinculo')
        x.responder(200, VINCULO)
        for (const t of ['Vinculá esta pantalla', 'ABCD EFGH', '<svg viewBox="0 0 10 10">', 'Abrí Muela en tu celular', 'Escaneá el código', 'Confirmá']) expect(e.pantalla.html, t).toContain(t)
        tele.detener()
    })
    it('consulta el estado con el secreto cada 2 segundos mientras está pendiente', () => {
        tele = TV.iniciar(e.entorno)
        e.ultima('/api/tv/vinculo')!.responder(200, VINCULO)
        expect(e.pedidos('/vinculo/estado')).toHaveLength(0)
        e.avanzar(2000)
        const a = e.ultima('/vinculo/estado')!
        expect(a.json()).toEqual({ secreto: 'secreto-de-la-tele' })
        a.responder(200, { estado: 'pendiente' })
        e.avanzar(1999)
        expect(e.pedidos('/vinculo/estado')).toHaveLength(1)
        e.avanzar(1)
        expect(e.pedidos('/vinculo/estado')).toHaveLength(2)
        tele.detener()
    })
    it('al aprobarse guarda el pase, y arranca a pedir eventos con Authorization y desde = null', () => {
        tele = TV.iniciar(e.entorno)
        e.ultima('/api/tv/vinculo')!.responder(200, VINCULO)
        e.avanzar(2000)
        e.ultima('/vinculo/estado')!.responder(200, { estado: 'aprobado', pase: PASE, consultorio: CONSULTORIO })
        expect(e.almacen.muelaTvPase).toBe(PASE)
        const ev = e.ultima('/api/tv/eventos')!
        expect(ev.cabeceras.Authorization).toBe(`Bearer ${PASE}`)
        expect(ev.json()).toEqual({ desde: null })
        ev.responder(200, respuestaEventos([], 7))
        expect(e.pantalla.html).toContain('Consultorio Álvarez')
        expect(e.pantalla.html).toContain('Muela está lista')
        expect(e.ultima('/api/tv/eventos')!.json()).toEqual({ desde: 7 })
        tele.detener()
    })
    it.each([['expirado'], ['invalido']])('si el vínculo queda "%s" pide un código nuevo solo', (estado) => {
        tele = TV.iniciar(e.entorno)
        e.ultima('/api/tv/vinculo')!.responder(200, VINCULO)
        e.avanzar(2000)
        e.ultima('/vinculo/estado')!.responder(200, { estado })
        expect(e.pedidos('/api/tv/vinculo').filter((x) => x.url === '/api/tv/vinculo')).toHaveLength(2)
        tele.detener()
    })
    it('429 al pedir el código: lo dice en pantalla y reintenta a los 30 s', () => {
        tele = TV.iniciar(e.entorno)
        e.ultima('/api/tv/vinculo')!.responder(429, { error: 'Demasiados intentos' })
        expect(e.pantalla.html).toContain('Demasiados intentos')
        e.avanzar(29_000)
        expect(e.pedidos('/api/tv/vinculo')).toHaveLength(1)
        e.avanzar(1_000)
        expect(e.pedidos('/api/tv/vinculo')).toHaveLength(2)
        tele.detener()
    })
    it('un QR que no parece un SVG (o trae scripts) no se inyecta', () => {
        tele = TV.iniciar(e.entorno)
        e.ultima('/api/tv/vinculo')!.responder(200, { ...VINCULO, qrSvg: '<img src=x onerror=alert(1)>' })
        expect(e.pantalla.html).not.toContain('<img src=x')
        expect(e.pantalla.html).toContain('ABCD EFGH')
        tele.detener()
    })
})

describe('eventos y ficha', () => {
    beforeEach(() => { e = crearEntorno({ pase: PASE }) })
    it('con pase guardado arranca directo pidiendo eventos (no pide un vínculo)', () => {
        tele = TV.iniciar(e.entorno)
        expect(e.pedidos('/api/tv/vinculo')).toHaveLength(0)
        expect(e.ultima('/api/tv/eventos')!.json()).toEqual({ desde: null })
        tele.detener()
    })
    it('aplica los eventos en orden, los dibuja y usa el seq recibido como siguiente "desde"', () => {
        tele = TV.iniciar(e.entorno)
        e.ultima('/api/tv/eventos')!.responder(200, respuestaEventos([], 3))
        e.ultima('/api/tv/eventos')!.responder(200, respuestaEventos([{ seq: 4, tipo: 'escuchando' }], 4))
        expect(e.pantalla.html).toContain('Escuchando')
        e.ultima('/api/tv/eventos')!.responder(200, respuestaEventos([{ seq: 5, tipo: 'pensando', transcripcion: 'qué turnos hay' }, { seq: 6, tipo: 'respuesta', kind: 'texto', texto: 'Hoy tenés 2 turnos.' }], 6))
        expect(e.pantalla.html).toContain('Hoy tenés 2 turnos.')
        expect(e.pantalla.html).toContain('“qué turnos hay”')
        expect(e.ultima('/api/tv/eventos')!.json()).toEqual({ desde: 6 })
        tele.detener()
    })
    it('un evento de ficha con id pide la ficha con el pase y la dibuja; si falla, lo avisa', () => {
        tele = TV.iniciar(e.entorno)
        e.ultima('/api/tv/eventos')!.responder(200, respuestaEventos([], 1))
        e.ultima('/api/tv/eventos')!.responder(200, respuestaEventos([{ seq: 2, tipo: 'paciente', texto: 'Abro la ficha de Juan.', pacienteId: 'p1' }], 2))
        expect(e.pantalla.html).toContain('Cargando la ficha…')
        const f = e.ultima('/api/tv/ficha')!
        expect(f.json()).toEqual({ id: 'p1' })
        expect(f.cabeceras.Authorization).toBe(`Bearer ${PASE}`)
        f.responder(200, { ficha: FICHA })
        expect(e.pantalla.html).toContain('Juan Sebastian Maza')
        expect(e.pantalla.html).toContain('Odontograma')

        e.ultima('/api/tv/eventos')!.responder(200, respuestaEventos([{ seq: 3, tipo: 'paciente', texto: 'Abro la ficha.', pacienteId: 'p2' }], 3))
        e.ultima('/api/tv/ficha')!.responder(403, { error: 'no' })
        expect(e.pantalla.html).toContain('No pude cargar la ficha en esta pantalla.')
        tele.detener()
    })
    it('una respuesta de ficha que llega tarde (de otro paciente) no pisa a la ficha actual', () => {
        tele = TV.iniciar(e.entorno)
        e.ultima('/api/tv/eventos')!.responder(200, respuestaEventos([], 1))
        e.ultima('/api/tv/eventos')!.responder(200, respuestaEventos([{ seq: 2, tipo: 'paciente', texto: 'a', pacienteId: 'p1' }], 2))
        const vieja = e.ultima('/api/tv/ficha')!
        e.ultima('/api/tv/eventos')!.responder(200, respuestaEventos([{ seq: 3, tipo: 'paciente', texto: 'b', pacienteId: 'p2' }], 3))
        const nueva = e.ultima('/api/tv/ficha')!
        vieja.responder(200, { ficha: { ...FICHA, nombre: 'Paciente Viejo' } })
        expect(e.pantalla.html).not.toContain('Paciente Viejo')
        nueva.responder(200, { ficha: { ...FICHA, nombre: 'Paciente Nuevo' } })
        expect(e.pantalla.html).toContain('Paciente Nuevo')
        tele.detener()
    })
    it('un comando nuevo reemplaza la ficha y la ficha se cierra sola a los 2 minutos', () => {
        tele = TV.iniciar(e.entorno)
        e.ultima('/api/tv/eventos')!.responder(200, respuestaEventos([], 1))
        e.ultima('/api/tv/eventos')!.responder(200, respuestaEventos([{ seq: 2, tipo: 'paciente', texto: 'a', pacienteId: 'p1' }], 2))
        e.ultima('/api/tv/ficha')!.responder(200, { ficha: FICHA })
        e.avanzar(119_000)
        expect(e.pantalla.html).toContain('Juan Sebastian Maza')
        e.avanzar(1_000)
        expect(e.pantalla.html).toContain('Muela está lista')
        tele.detener()
    })
})

describe('pase revocado, sin add-on y red caída', () => {
    beforeEach(() => { e = crearEntorno({ pase: PASE }) })
    it('401 (pase revocado o inválido): borra el pase y vuelve a la pantalla de vinculación', () => {
        tele = TV.iniciar(e.entorno)
        e.ultima('/api/tv/eventos')!.responder(401, { revocado: true })
        expect(e.almacen.muelaTvPase).toBeUndefined()
        const x = e.ultima('/api/tv/vinculo')!
        expect(x.url).toBe('/api/tv/vinculo')
        x.responder(200, VINCULO)
        expect(e.pantalla.html).toContain('Vinculá esta pantalla')
        tele.detener()
    })
    it('Final #1: un 401 SIN "revocado" (falla de validación) NO borra el pase: reintenta con espera, sin volver al QR', () => {
        tele = TV.iniciar(e.entorno)
        e.ultima('/api/tv/eventos')!.responder(401, {})
        expect(e.almacen.muelaTvPase).toBe(PASE)
        expect(e.pedidos('/api/tv/vinculo').filter((x) => x.url === '/api/tv/vinculo')).toHaveLength(0)
        expect(e.pantalla.html).toContain('Reconectando')
        e.avanzar(1000)
        expect(e.pedidos('/api/tv/eventos')).toHaveLength(2)
        tele.detener()
    })
    it('403 sin add-on: muestra el aviso y reintenta cada 30 s', () => {
        tele = TV.iniciar(e.entorno)
        e.ultima('/api/tv/eventos')!.responder(403, { sinAddon: true })
        expect(e.pantalla.html).toContain('Muela no está habilitado en este consultorio.')
        e.avanzar(29_999)
        expect(e.pedidos('/api/tv/eventos')).toHaveLength(1)
        e.avanzar(1)
        expect(e.pedidos('/api/tv/eventos')).toHaveLength(2)
        tele.detener()
    })
    it('error de red: "Reconectando…" y reintentos con espera creciente (1, 2, 4, 8, 15 s); al volver, "Muela conectada"', () => {
        tele = TV.iniciar(e.entorno)
        e.ultima('/api/tv/eventos')!.responder(200, respuestaEventos([], 1))
        expect(e.pantalla.html).toContain('Muela conectada')
        const esperas: number[] = []
        for (let i = 0; i < 6; i++) {
            const antes = e.reloj()
            e.ultima('/api/tv/eventos')!.fallarRed()
            expect(e.pantalla.html).toContain('Reconectando')
            // medir cuánto tarda en reintentar
            let paso = 0
            const n = e.pedidos('/api/tv/eventos').length
            while (e.pedidos('/api/tv/eventos').length === n && paso < 20_000) { e.avanzar(100); paso += 100 }
            esperas.push(e.reloj() - antes)
        }
        expect(esperas).toEqual([1000, 2000, 4000, 8000, 15000, 15000])
        e.ultima('/api/tv/eventos')!.responder(200, respuestaEventos([], 1))
        expect(e.pantalla.html).toContain('Muela conectada')
        // y la espera vuelve a empezar de 1 s
        e.ultima('/api/tv/eventos')!.vencer()
        const n = e.pedidos('/api/tv/eventos').length
        e.avanzar(1000)
        expect(e.pedidos('/api/tv/eventos').length).toBe(n + 1)
        tele.detener()
    })
    it('un timeout o un 500 también cuentan como falla de red', () => {
        tele = TV.iniciar(e.entorno)
        e.ultima('/api/tv/eventos')!.responder(500, { error: 'x' })
        expect(e.pantalla.html).toContain('Reconectando')
        tele.detener()
    })
    it('detener() corta los timers y aborta lo pendiente', () => {
        tele = TV.iniciar(e.entorno)
        const x = e.ultima('/api/tv/eventos')!
        tele.detener()
        expect(x.abortado).toBe(true)
        const n = e.banco.todos.length
        e.avanzar(60_000)
        expect(e.banco.todos.length).toBe(n)
    })
})

describe('actualización automática', () => {
    beforeEach(() => { e = crearEntorno({ pase: PASE }) })
    it('si la versión del servidor cambió y la tele está en reposo, se recarga sola', () => {
        tele = TV.iniciar(e.entorno)
        e.ultima('/api/tv/eventos')!.responder(200, respuestaEventos([], 1, { v: 'otra-version' }))
        expect(e.llamadas.recargar).toBe(1)
        tele.detener()
    })
    it('con algo en pantalla espera a volver a reposo para recargarse', () => {
        tele = TV.iniciar(e.entorno)
        e.ultima('/api/tv/eventos')!.responder(200, respuestaEventos([], 1))
        e.ultima('/api/tv/eventos')!.responder(200, respuestaEventos([{ seq: 2, tipo: 'escuchando' }], 2, { v: 'otra-version' }))
        expect(e.llamadas.recargar).toBe(0)
        e.avanzar(44_000)
        expect(e.llamadas.recargar).toBe(0)
        e.avanzar(1_000)
        expect(e.llamadas.recargar).toBe(1)
        tele.detener()
    })
    it('la misma versión no recarga', () => {
        tele = TV.iniciar(e.entorno)
        e.ultima('/api/tv/eventos')!.responder(200, respuestaEventos([], 1))
        e.avanzar(10_000)
        expect(e.llamadas.recargar).toBe(0)
        tele.detener()
    })
})

describe('Review Focus 2: sin almacenamiento', () => {
    it('si getItem tira error, se comporta como sin pase (muestra el QR)', () => {
        e = crearEntorno({ storage: 'getItemFalla' })
        tele = TV.iniciar(e.entorno)
        expect(e.ultima('/api/tv/vinculo')!.url).toBe('/api/tv/vinculo')
        tele.detener()
    })
    it('si setItem tira error, igual se vincula y sigue funcionando en memoria en esa carga', () => {
        e = crearEntorno({ storage: 'setItemFalla' })
        tele = TV.iniciar(e.entorno)
        e.ultima('/api/tv/vinculo')!.responder(200, VINCULO)
        e.avanzar(2000)
        e.ultima('/vinculo/estado')!.responder(200, { estado: 'aprobado', pase: PASE, consultorio: CONSULTORIO })
        const ev = e.ultima('/api/tv/eventos')!
        expect(ev.cabeceras.Authorization).toBe(`Bearer ${PASE}`)
        ev.responder(200, respuestaEventos([{ seq: 1, tipo: 'escuchando' }], 1))
        expect(e.pantalla.html).toContain('Escuchando')
        tele.detener()
    })
})

describe('Final #2: sin almacenamiento no se recarga por versión (se perdería el pase)', () => {
    it('vinculada en memoria (setItem falla) y con versión nueva en reposo: NO recarga, sigue funcionando', () => {
        e = crearEntorno({ storage: 'setItemFalla' })
        tele = TV.iniciar(e.entorno)
        e.ultima('/api/tv/vinculo')!.responder(200, VINCULO)
        e.avanzar(2000)
        e.ultima('/vinculo/estado')!.responder(200, { estado: 'aprobado', pase: PASE, consultorio: CONSULTORIO })
        e.ultima('/api/tv/eventos')!.responder(200, respuestaEventos([], 1, { v: 'otra-version' }))
        e.avanzar(120_000)
        expect(e.llamadas.recargar).toBe(0)
        expect(e.pantalla.html).toContain('Muela está lista')
        tele.detener()
    })
    it('con almacenamiento que funciona, la versión nueva sí recarga (comportamiento normal)', () => {
        e = crearEntorno({ pase: PASE })
        tele = TV.iniciar(e.entorno)
        e.ultima('/api/tv/eventos')!.responder(200, respuestaEventos([], 1, { v: 'otra-version' }))
        expect(e.llamadas.recargar).toBe(1)
        tele.detener()
    })
})

describe('tamaño y reloj', () => {
    beforeEach(() => { e = crearEntorno({ pase: PASE }) })
    it('1 rem = 1 % del ancho de la pantalla (1920 → 19.2px; 3840 → 38.4px)', () => {
        tele = TV.iniciar(e.entorno)
        expect(e.entorno.doc.documentElement.style.fontSize).toBe('19.2px')
        tele.detener()
        const e4k = crearEntorno({ pase: PASE, ancho: 3840 })
        TV.iniciar(e4k.entorno).detener()
        expect(e4k.entorno.doc.documentElement.style.fontSize).toBe('38.4px')
    })
    it('el reloj de reposo muestra la hora de Argentina y avanza cada minuto', () => {
        tele = TV.iniciar(e.entorno)
        e.ultima('/api/tv/eventos')!.responder(200, respuestaEventos([], 1))
        expect(e.pantalla.html).toContain('10:30')
        expect(e.pantalla.html).toContain('Jueves 10 de diciembre')
        e.avanzar(60_000)
        expect(e.pantalla.html).toContain('10:31')
        tele.detener()
    })
    it('si el reloj de la tele está mal, se corrige con la hora que manda el servidor', () => {
        tele = TV.iniciar(e.entorno)
        e.ultima('/api/tv/eventos')!.responder(200, respuestaEventos([], 1, { ahora: T0 + 2 * 3_600_000 }))
        expect(e.pantalla.html).toContain('12:30')
        tele.detener()
    })
    it('una respuesta de 14 s vuelve sola a reposo', () => {
        tele = TV.iniciar(e.entorno)
        e.ultima('/api/tv/eventos')!.responder(200, respuestaEventos([], 1))
        e.ultima('/api/tv/eventos')!.responder(200, respuestaEventos([{ seq: 2, tipo: 'respuesta', kind: 'texto', texto: 'Hola' }], 2))
        e.avanzar(13_000)
        expect(e.pantalla.html).toContain('Hola')
        e.avanzar(1_000)
        expect(e.pantalla.html).toContain('Muela está lista')
        tele.detener()
    })
    it('el color del consultorio llega como variable CSS (--p), aclarado si es oscuro, y solo si es un hexadecimal válido', () => {
        tele = TV.iniciar(e.entorno)
        e.ultima('/api/tv/eventos')!.responder(200, respuestaEventos([], 1))
        const m = /<div class="tv" style="--p:(#[0-9a-f]{6})">/.exec(e.pantalla.html)
        expect(m).not.toBeNull()
        expect(m![1]).not.toBe('#113569') // el azul marino de la marca se aclara para verse sobre el fondo de la tele
        e.ultima('/api/tv/eventos')!.responder(200, respuestaEventos([], 1, { consultorio: { nombre: 'X', logoUrl: null, color: 'red;background:url(//evil)' } }))
        expect(e.pantalla.html).toContain('<div class="tv">')
        expect(e.pantalla.html).not.toContain('evil')
        tele.detener()
    })
    it('Review Focus 5: un nombre de consultorio malicioso llega escapado a la pantalla', () => {
        tele = TV.iniciar(e.entorno)
        e.ultima('/api/tv/eventos')!.responder(200, respuestaEventos([], 1, { consultorio: { nombre: '<img src=x onerror=alert(1)>', logoUrl: null, color: null } }))
        expect(e.pantalla.html).not.toContain('<img src=x')
        expect(e.pantalla.html).toContain('&lt;img')
        tele.detener()
    })
})

// ── Color de la marca sobre fondo oscuro ──
const hsl = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2
    const d = max - min
    const s = d === 0 ? 0 : l > 0.5 ? d / (2 - max - min) : d / (max + min)
    const h = d === 0 ? 0 : (max === r ? ((g - b) / d + (g < b ? 6 : 0)) : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60
    return { h, s, l }
}
describe('aclararColor (el color de marca tiene que verse sobre el fondo oscuro de la tele)', () => {
    it('un color oscuro sube a luminosidad media conservando el tono (azul marino → azul)', () => {
        const orig = hsl('#113569')
        const nuevo = hsl(TV.aclararColor('#113569'))
        expect(nuevo.l).toBeGreaterThanOrEqual(0.5)
        expect(Math.abs(nuevo.h - orig.h)).toBeLessThan(4)
        expect(nuevo.s).toBeGreaterThan(0.4)
    })
    it('un color que ya se ve (luminosidad ≥ 0.5) queda igual', () => {
        expect(TV.aclararColor('#f59e0b')).toBe('#f59e0b')
        expect(TV.aclararColor('#2563EB')).toBe('#2563eb')
    })
    it('acepta #rgb y devuelve #rrggbb en minúsculas', () => {
        expect(TV.aclararColor('#fff')).toBe('#ffffff')
        expect(TV.aclararColor('#F00')).toBe('#ff0000')
    })
    it.each([[null], [undefined], [''], ['red'], ['#12'], ['#1234567'], ['#113569ff'], ['#11356;'], ['red;background:url(//x)'], [5]])('%j → null (nunca CSS arbitrario)', (c) => {
        expect(TV.aclararColor(c)).toBeNull()
    })
    it('un negro puro también se aclara (gris visible)', () => {
        expect(hsl(TV.aclararColor('#000000')).l).toBeGreaterThanOrEqual(0.5)
    })
})
