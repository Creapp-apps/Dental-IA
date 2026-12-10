/*
 * Muela — modo TV (la pantalla del consultorio). Diseño: docs/superpowers/specs/2026-12-10-muela-modo-tv-design.md
 *
 * JavaScript ES2015 escrito A MANO y servido tal cual (sin compilar), para que corra en el navegador de una smart TV
 * vieja (motor equivalente a Chrome 51+). Reglas que vigila el test tv-js-sintaxis.test.ts:
 *   - nada posterior a ES2015: sin async/await, ?., ??, **, spread de objetos, campos de clase;
 *   - nada de fetch (la red va con XMLHttpRequest), Intl (la hora de Argentina se calcula a mano), Object.entries/values, padStart…
 * Las funciones puras se prueban en Node (este archivo exporta con module.exports si existe).
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.MuelaTV = factory();
    }
})(typeof window !== 'undefined' ? window : this, function () {
    'use strict';

    // ── Estado de la pantalla (mismas reglas y valores que src/lib/muela/pantalla-estado-core.ts; hay un test de paridad) ──

    /** Cuánto dura cada vista antes de volver a reposo (ms). */
    var DURACION_MS = {
        escuchando: 45000,
        pensando: 20000,
        respuesta: 14000,
        agenda: 30000,
        ocupacion: 30000,
        paciente: 12000,
        propuesta: 130000,
        ejecutado: 15000
    };
    /** La ficha del paciente se mira mientras se lo atiende: queda mucho más que un aviso. */
    var DURACION_FICHA_MS = 120000;

    var REPOSO = { modo: 'reposo', desde: 0, ultimoSeq: 0 };

    /** evento del servidor → nueva vista. Los eventos viejos, repetidos o de un tipo desconocido no cambian nada. */
    function reducir(v, e, ahoraMs) {
        if (!e || typeof e.seq !== 'number' || e.seq <= v.ultimoSeq) return v;
        var base = { desde: ahoraMs, ultimoSeq: e.seq };
        switch (e.tipo) {
            case 'escuchando':
                return Object.assign({}, base, { modo: 'escuchando' });
            case 'cancelado':
                return Object.assign({}, base, { modo: 'reposo' });
            case 'pensando':
                return Object.assign({}, base, { modo: 'pensando', transcripcion: e.transcripcion });
            case 'respuesta':
                return Object.assign({}, base, { modo: 'respuesta', kind: e.kind, texto: e.texto, opciones: e.opciones, transcripcion: v.transcripcion });
            case 'agenda':
                return Object.assign({}, base, { modo: 'agenda', texto: e.texto, fecha: e.fecha, items: e.items, transcripcion: v.transcripcion });
            case 'ocupacion':
                return Object.assign({}, base, { modo: 'ocupacion', texto: e.texto, fecha: e.fecha, franjas: e.franjas, transcripcion: v.transcripcion });
            case 'paciente':
                return Object.assign({}, base, { modo: 'paciente', texto: e.texto, pacienteId: e.pacienteId, transcripcion: v.transcripcion });
            case 'propuesta':
                return Object.assign({}, base, { modo: 'propuesta', texto: e.texto, transcripcion: v.transcripcion });
            case 'ejecutado':
                return Object.assign({}, base, {
                    modo: 'ejecutado',
                    texto: e.texto,
                    fecha: e.agenda ? e.agenda.fecha : undefined,
                    items: e.agenda ? e.agenda.items : undefined,
                    transcripcion: v.transcripcion
                });
            default:
                return v;
        }
    }

    /** Si la vista actual ya cumplió su tiempo, vuelve a reposo conservando el último seq. */
    function conVencimiento(v, ahoraMs) {
        if (v.modo === 'reposo') return v;
        var duracion = v.modo === 'paciente' && v.pacienteId ? DURACION_FICHA_MS : DURACION_MS[v.modo];
        return ahoraMs - v.desde >= duracion ? Object.assign({}, REPOSO, { desde: ahoraMs, ultimoSeq: v.ultimoSeq }) : v;
    }

    // ── Texto y fechas ──

    /** Escapa todo texto dinámico antes de meterlo en HTML. */
    function esc(texto) {
        return String(texto === null || texto === undefined ? '' : texto)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    var DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
    var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

    function mayuscula(t) {
        return t.charAt(0).toUpperCase() + t.slice(1);
    }
    function dosDigitos(n) {
        return (n < 10 ? '0' : '') + n;
    }
    /** Fecha corrida a hora de Argentina (UTC−3 fija): se leen los campos UTC del resultado. */
    function aAR(ms) {
        return new Date(ms - 3 * 3600000);
    }

    /** "10:30" en hora de Argentina. */
    function horaAR(ms) {
        var d = aAR(ms);
        return dosDigitos(d.getUTCHours()) + ':' + dosDigitos(d.getUTCMinutes());
    }
    /** "Jueves 10 de diciembre" (el día de hoy en Argentina). */
    function diaLargoAR(ms) {
        var d = aAR(ms);
        return mayuscula(DIAS[d.getUTCDay()]) + ' ' + d.getUTCDate() + ' de ' + MESES[d.getUTCMonth()];
    }
    /** "Viernes 11 de diciembre" para una fecha YYYY-MM-DD ('' si no es una fecha). */
    function fechaLarga(iso) {
        var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
        if (!m) return '';
        var d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12));
        return mayuscula(DIAS[d.getUTCDay()]) + ' ' + Number(m[3]) + ' de ' + MESES[Number(m[2]) - 1];
    }
    /** "vie 11/12" para una fecha YYYY-MM-DD (igual que etiquetaFecha de ficha-tv-core.ts). */
    function etiquetaFecha(iso) {
        var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
        if (!m) return iso;
        var d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12));
        return DIAS[d.getUTCDay()].slice(0, 3) + ' ' + m[3] + '/' + m[2];
    }

    return {
        DURACION_MS: DURACION_MS,
        DURACION_FICHA_MS: DURACION_FICHA_MS,
        REPOSO: REPOSO,
        reducir: reducir,
        conVencimiento: conVencimiento,
        esc: esc,
        horaAR: horaAR,
        diaLargoAR: diaLargoAR,
        fechaLarga: fechaLarga,
        etiquetaFecha: etiquetaFecha
    };
});
