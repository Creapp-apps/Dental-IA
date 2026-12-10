import { describe, it, expect } from 'vitest'
import { NextRequest } from 'next/server'
import { construirConfigTV, construirPaginaTV } from './tv-pagina'
import { GET } from '../../app/tv/route'

const NONCE = 'a1b2c3d4e5f60718293a4b5c6d7e8f90'
const html = (o: Partial<{ nonce: string; version: string }> = {}) => construirPaginaTV({ nonce: NONCE, version: 'abc123', ...o })
const contar = (texto: string, sub: string) => texto.split(sub).length - 1

describe('construirConfigTV', () => {
    it('trae la versión, los 9 estados del odontograma con color y los cuadrantes de las tres denticiones (fuente única de la lib)', () => {
        const c = construirConfigTV('v1')
        expect(c.version).toBe('v1')
        expect(c.estados).toHaveLength(9)
        expect(c.estados[1]).toEqual({ value: 'CARIES', label: 'Caries', color: '#ef4444' })
        const dientes = (t: 'ADULTO' | 'NINO' | 'MIXTO') => c.cuadrantes[t].flatMap((q) => q.dientes).length
        expect([dientes('ADULTO'), dientes('NINO'), dientes('MIXTO')]).toEqual([32, 20, 52])
        expect(Object.keys(c.cuadrantes.ADULTO[0]).sort()).toEqual(['denticion', 'dientes', 'lado', 'posicion'])
    })
})

describe('construirPaginaTV', () => {
    it('documento completo en español, sin indexar y con viewport', () => {
        const h = html()
        expect(h.startsWith('<!doctype html>')).toBe(true)
        expect(h).toContain('<html lang="es">')
        expect(h).toContain('<meta name="viewport"')
        expect(h).toContain('<meta name="robots" content="noindex, nofollow">')
        expect(h).toContain('<div id="muela-tv">')
    })
    it('carga el script y la hoja de estilos propios con la versión en la dirección (para que las teles tomen las actualizaciones)', () => {
        const h = html()
        expect(h).toContain(`<script nonce="${NONCE}" src="/tv/tv.js?v=abc123"></script>`)
        expect(h).toContain('<link rel="stylesheet" href="/tv/tv.css?v=abc123">')
    })
    it('el detector ES5 y la configuración llevan el mismo nonce que el script (3 bloques con nonce)', () => {
        expect(contar(html(), `nonce="${NONCE}"`)).toBe(3)
        expect(html()).toContain('window.MUELA_TV = ')
    })
    it('avisa si el navegador es demasiado viejo, también sin JavaScript', () => {
        const h = html()
        expect(h).toContain('<noscript>')
        expect(h).toContain('demasiado viejo')
        expect(h).toContain('MUELA_VIEJO')
        for (const api of ['Promise', 'Symbol', 'Object.assign']) expect(h).toContain(api)
    })
    it('sin botones, campos ni enlaces; nada externo (autocontenida)', () => {
        const h = html()
        expect(h).not.toMatch(/<(button|input|select|textarea|a\s)/i)
        expect(h).not.toMatch(/https?:\/\//)
    })
    it('Review Focus 5: una versión maliciosa no puede cerrar el script ni inyectar etiquetas', () => {
        const mala = '</script><script>alert(1)</script>'
        const h = html({ version: mala })
        expect(h).not.toContain(mala)
        expect(h).not.toContain('<script>alert(1)')
        expect(contar(h, '</script>')).toBe(3) // detector + configuración + script externo, nada más
        expect(h).toContain('\\u003c') // la configuración JSON escapa "<"
        expect(h).toContain(`src="/tv/tv.js?v=${encodeURIComponent(mala)}"`)
    })
    it('Review Focus 5: un nonce raro no rompe el atributo (se descarta)', () => {
        const h = html({ nonce: 'x"><script>alert(1)</script>' })
        expect(h).not.toContain('<script>alert(1)')
        expect(h).not.toContain('nonce="x"')
    })
    it('los separadores de línea unicode (que rompen JavaScript viejo) también se escapan en la configuración', () => {
        const h = html({ version: 'a\u2028b\u2029c' })
        expect(h).not.toContain('\u2028')
        expect(h).not.toContain('\u2029')
    })
})

describe('GET /tv', () => {
    const pedir = (cabeceras: Record<string, string> = {}) => GET(new NextRequest('http://localhost/tv', { headers: cabeceras }))
    it('responde HTML sin cache, con el nonce que reenvía el proxy', async () => {
        const r = await pedir({ 'x-nonce': NONCE })
        expect(r.status).toBe(200)
        expect(r.headers.get('content-type')).toBe('text/html; charset=utf-8')
        expect(r.headers.get('cache-control')).toBe('no-store')
        expect(await r.text()).toContain(`nonce="${NONCE}"`)
    })
    it('sin nonce (desarrollo) igual responde', async () => {
        const r = await pedir()
        expect(r.status).toBe(200)
        expect(await r.text()).toContain('/tv/tv.js?v=')
    })
})
