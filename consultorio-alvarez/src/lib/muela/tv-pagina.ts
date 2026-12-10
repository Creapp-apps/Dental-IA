// HTML de la página pública /tv (modo TV). Es un documento mínimo con HTML/CSS/JS propios: NO usa React, Next ni Tailwind,
// para que corra en navegadores de smart TV viejos. Diseño: docs/superpowers/specs/2026-12-10-muela-modo-tv-design.md
import { cuadrantesPorTipo, ESTADOS_ODONTOGRAMA } from '@/lib/pacientes/odontograma'

type Denticion = 'ADULTO' | 'NINO' | 'MIXTO'

export interface ConfigTV {
    version: string
    estados: Array<{ value: string; label: string; color: string }>
    cuadrantes: Record<Denticion, Array<{ posicion: string; lado: string; denticion: string; dientes: string[] }>>
}

/** Lo que el script de la tele necesita de la app y que NO se duplica allá: estados del odontograma y dientes por dentición. */
export function construirConfigTV(version: string): ConfigTV {
    const cuadrantes = (t: Denticion) => cuadrantesPorTipo(t).map(({ posicion, lado, denticion, dientes }) => ({ posicion, lado, denticion, dientes: [...dientes] }))
    return {
        version,
        estados: ESTADOS_ODONTOGRAMA.map(({ value, label, color }) => ({ value, label, color })),
        cuadrantes: { ADULTO: cuadrantes('ADULTO'), NINO: cuadrantes('NINO'), MIXTO: cuadrantes('MIXTO') },
    }
}

/** JSON seguro para incrustar en un <script>: nada de "<" (cierra etiquetas) ni separadores de línea unicode (rompen JS viejo). */
function jsonSeguro(valor: unknown): string {
    return JSON.stringify(valor).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
}

/** El nonce lo genera proxy.ts (hex). Si llega algo raro se descarta en vez de arriesgar el atributo. */
const atributoNonce = (nonce: string) => (/^[A-Za-z0-9+/=_-]{8,128}$/.test(nonce) ? ` nonce="${nonce}"` : '')

const MENSAJE_VIEJO = 'Este navegador es demasiado viejo para Muela. Probá con otro dispositivo.'

// ES5 puro a propósito: tiene que ejecutarse en navegadores que no entienden el JavaScript del resto de la página.
const DETECTOR_ES5 = `(function(){var ok=false;try{ok=typeof Promise==='function'&&typeof Symbol==='function'&&typeof Object.assign==='function'&&typeof Array.prototype.find==='function';}catch(e){}if(!ok){window.MUELA_VIEJO=true;var el=document.getElementById('muela-tv');if(el){el.innerHTML='<div class="viejo">${MENSAJE_VIEJO}</div>';}}})();`

export function construirPaginaTV({ nonce, version }: { nonce: string; version: string }): string {
    const n = atributoNonce(nonce)
    const v = encodeURIComponent(version)
    return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Muela · Pantalla</title>
<style>html,body{margin:0;height:100%;background:#070d1a;color:#fff;font-family:Arial,sans-serif}</style>
<link rel="stylesheet" href="/tv/tv.css?v=${v}">
</head>
<body>
<div id="muela-tv"></div>
<noscript><p style="padding:2em;font-size:1.5em">Muela necesita JavaScript para mostrarse en esta pantalla. ${MENSAJE_VIEJO}</p></noscript>
<script${n}>${DETECTOR_ES5}</script>
<script${n}>window.MUELA_TV = ${jsonSeguro(construirConfigTV(version))};</script>
<script${n} src="/tv/tv.js?v=${v}"></script>
</body>
</html>
`
}
