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
        root.MuelaTV.arrancar();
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


    // ── Escenas: cada función devuelve HTML como texto. TODO texto que venga del servidor pasa por esc(). ──

    var ICONO_MIC = '<svg class="icono" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z"/></svg>';
    var ICONO_CHECK = '<svg class="icono" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l4 4L19 7" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';

    function escena(clase, interior) {
        return '<div class="escena' + (clase ? ' ' + clase : '') + '">' + interior + '</div>';
    }
    function tarjetaTexto(texto, extra, nota) {
        return escena('', '<div class="tarjeta' + (extra ? ' ' + extra : '') + '"><p class="texto-grande">' + esc(texto) + '</p>' + (nota ? '<p class="nota">' + nota + '</p>' : '') + '</div>');
    }
    /** Solo direcciones http(s) sin espacios ni comillas: nada de javascript:, data: ni relativas al protocolo. */
    function urlSegura(u) {
        return /^https?:\/\/[^\s"'<>]+$/i.test(u || '') ? u : null;
    }

    /** Barra superior: logo y nombre del consultorio + estado de la conexión. */
    function renderEncabezado(consultorio, conexion) {
        var logo = consultorio ? urlSegura(consultorio.logoUrl) : null;
        var texto = conexion === 'conectada' ? 'Muela conectada' : conexion === 'reconectando' ? 'Reconectando…' : 'Conectando…';
        return '<header class="encabezado"><div class="marca">' +
            (logo ? '<img class="logo" src="' + esc(logo) + '" alt="">' : '') +
            '<span class="consultorio">' + esc(consultorio ? consultorio.nombre : 'Muela') + '</span></div>' +
            '<div class="estado-conexion' + (conexion === 'conectada' ? ' ok' : '') + '"><span class="punto-conexion"></span>' + texto + '</div></header>';
    }

    function fila(i) {
        return '<li class="turno' + (i.resaltado ? ' resaltado' : '') + '"><span class="turno-hora">' + esc(i.hora) + '</span><span class="turno-paciente">' + esc(i.paciente) + '</span><span class="turno-detalle">' +
            esc([i.tratamiento, i.profesional].filter(function (x) { return !!x; }).join(' · ')) + '</span></li>';
    }
    /** Lista de turnos del día: hasta 8 filas (6 en la versión compacta) y "y N más…". */
    function renderLista(titulo, items, compacta) {
        var lista = items || [];
        var tope = compacta ? 6 : 8;
        var n = lista.length;
        var cuerpo;
        if (n === 0) {
            cuerpo = '<p class="vacio">No hay turnos.</p>';
        } else {
            var filas = lista.slice(0, tope).map(fila).join('');
            if (n > tope) filas += '<li class="mas">y ' + (n - tope) + ' más…</li>';
            cuerpo = '<ul class="turnos">' + filas + '</ul>';
        }
        return '<div class="lista' + (compacta ? ' lista-compacta' : '') + '"><h2 class="lista-titulo">' + esc(titulo) + '</h2>' +
            (!compacta && n > 0 ? '<p class="lista-sub">' + n + ' ' + (n === 1 ? 'turno' : 'turnos') + '</p>' : '') + cuerpo + '</div>';
    }

    // Odontograma de solo lectura (misma geometría que OdontogramaTV.tsx). Los estados y los dientes vienen de la
    // configuración que inyecta /tv (fuente única en la app): acá no se duplican.
    var TRAZO = '#94a3b8';

    function renderDiente(pieza, estado, colores) {
        var global = estado ? estado.global : 'SANO';
        var ausente = global === 'AUSENTE';
        var colorGlobal = colores[global] || 'transparent';
        function cara(c) {
            if (ausente) return 'transparent';
            var e = estado ? estado.caras[c] : undefined;
            if (e && e !== 'SANO') return colores[e] || 'transparent';
            return global !== 'SANO' ? colorGlobal : 'transparent';
        }
        var caras = ausente ? '' :
            '<path d="M 2,2 L 32,2 L 17,15 Z" fill="' + esc(cara('top')) + '" stroke="' + TRAZO + '" stroke-width="1"/>' +
            '<path d="M 2,28 L 32,28 L 17,15 Z" fill="' + esc(cara('bottom')) + '" stroke="' + TRAZO + '" stroke-width="1"/>' +
            '<path d="M 2,2 L 17,15 L 2,28 Z" fill="' + esc(cara('left')) + '" stroke="' + TRAZO + '" stroke-width="1"/>' +
            '<path d="M 32,2 L 17,15 L 32,28 Z" fill="' + esc(cara('right')) + '" stroke="' + TRAZO + '" stroke-width="1"/>';
        var cruz = ausente ? '<line x1="2" y1="2" x2="32" y2="28" stroke="#ef4444" stroke-width="3"/><line x1="32" y1="2" x2="2" y2="28" stroke="#ef4444" stroke-width="3"/>' : '';
        return '<div class="diente"><svg class="diente-svg" viewBox="0 0 34 44" aria-label="Pieza ' + esc(pieza) + '">' +
            '<path d="M 12,28 L 14,40 Q 17,44 20,40 L 22,28" fill="' + (ausente ? 'none' : global !== 'SANO' ? esc(colorGlobal) : '#cbd5e1') + '" stroke="' + TRAZO + '" stroke-width="1" opacity="' + (ausente ? '0' : '0.7') + '"/>' +
            '<rect x="2" y="2" width="30" height="26" rx="4" fill="' + (ausente ? 'none' : '#f8fafc') + '" stroke="' + TRAZO + '" stroke-width="1" stroke-dasharray="' + (ausente ? '4 2' : '0') + '"/>' +
            caras + cruz + '</svg><span class="diente-num">' + esc(pieza) + '</span></div>';
    }

    function renderOdontograma(tipo, piezas, config) {
        var colores = Object.create(null);
        for (var k = 0; k < config.estados.length; k++) colores[config.estados[k].value] = config.estados[k].color;

        var mapa = Object.create(null);
        (piezas || []).forEach(function (p) {
            var clave = String(p.pieza);
            if (!mapa[clave]) mapa[clave] = { global: 'SANO', caras: Object.create(null) };
            if (p.cara && p.cara !== 'GLOBAL') mapa[clave].caras[p.cara] = p.estado;
            else mapa[clave].global = p.estado;
        });

        var cuadrantes = Object.prototype.hasOwnProperty.call(config.cuadrantes, tipo) ? config.cuadrantes[tipo] : config.cuadrantes.ADULTO;
        var bloques = [];
        cuadrantes.forEach(function (c) {
            var b = null;
            for (var i = 0; i < bloques.length; i++) if (bloques[i].denticion === c.denticion) b = bloques[i];
            if (!b) { b = { denticion: c.denticion, cuadrantes: [] }; bloques.push(b); }
            b.cuadrantes.push(c);
        });
        function dientesDe(cs, posicion, lado) {
            for (var i = 0; i < cs.length; i++) if (cs[i].posicion === posicion && cs[i].lado === lado) return cs[i].dientes;
            return [];
        }
        function dientes(lista) {
            return lista.map(function (d) { return renderDiente(d, mapa[d], colores); }).join('');
        }
        function arcada(cs, posicion) {
            return '<div class="arcada">' + dientes(dientesDe(cs, posicion, 'derecho')) + '<span class="divisor"></span>' + dientes(dientesDe(cs, posicion, 'izquierdo')) + '</div>';
        }
        var cuerpo = bloques.map(function (b) {
            return '<div class="odonto-bloque">' +
                (bloques.length > 1 ? '<p class="odonto-etq">' + (b.denticion === 'permanente' ? 'Permanentes' : 'Temporarios') + '</p>' : '') +
                arcada(b.cuadrantes, 'superior') + '<div class="linea-media"></div>' + arcada(b.cuadrantes, 'inferior') + '</div>';
        }).join('');
        var leyenda = config.estados.map(function (e) {
            return '<li class="leyenda-item"><span class="punto-estado" style="background-color:' + esc(e.color) + '"></span>' + esc(e.label) + '</li>';
        }).join('');
        return '<div class="odonto' + (bloques.length > 1 ? ' odonto-chico' : '') + '">' + cuerpo + '<ul class="leyenda">' + leyenda + '</ul></div>';
    }

    function filaTurno(t, previo) {
        return '<p class="fila-turno' + (previo ? ' previo' : '') + '"><span class="ft-fecha">' + (previo ? 'Último ' : '') + esc(etiquetaFecha(t.fecha)) + '</span><span class="ft-hora">' + esc(t.hora) +
            '</span><span class="ft-detalle">' + esc([t.tratamiento, t.profesional].filter(function (x) { return !!x; }).join(' · ')) + '</span></p>';
    }
    function bloque(titulo, interior, crece) {
        return '<div class="tarjeta bloque' + (crece ? ' crece' : '') + '"><p class="bloque-titulo">' + titulo + '</p><div class="bloque-cuerpo">' + interior + '</div></div>';
    }

    /** Ficha resumida del paciente: nombre, edad, historia, turnos, historia clínica reciente y odontograma. */
    function renderFicha(f, config) {
        var sub = [f.edad !== null && f.edad !== undefined ? f.edad + ' años' : null, f.nroHistoria ? 'HC N° ' + f.nroHistoria : null].filter(function (x) { return !!x; }).join(' · ');
        var turnos = (f.proximosTurnos || []).map(function (t) { return filaTurno(t, false); }).join('') + (f.ultimoTurno ? filaTurno(f.ultimoTurno, true) : '');
        if (!turnos) turnos = '<p class="vacio-chico">Sin turnos registrados.</p>';
        var historia = (f.historial || []).map(function (h) {
            return '<div class="evo"><p class="evo-linea"><span class="evo-fecha">' + esc(etiquetaFecha(h.fecha)) + '</span><span class="evo-proc">' + esc(h.procedimiento || 'Evolución') + '</span>' +
                ((h.piezas || []).length ? '<span class="evo-piezas">' + (h.piezas || []).map(esc).join(', ') + '</span>' : '') + '</p>' +
                (h.observaciones ? '<p class="evo-obs">' + esc(h.observaciones) + '</p>' : '') + '</div>';
        }).join('');
        if (!historia) historia = '<p class="vacio-chico">Sin evoluciones registradas.</p>';
        return '<div class="ficha"><div class="ficha-izq"><div class="tarjeta ficha-cabecera"><p class="ficha-nombre">' + esc(f.nombre) + '</p>' + (sub ? '<p class="ficha-sub">' + esc(sub) + '</p>' : '') + '</div>' +
            bloque('Turnos', turnos, false) + bloque('Historia clínica', historia, true) + '</div>' +
            '<div class="tarjeta ficha-der"><p class="ficha-odonto-titulo">Odontograma</p>' + renderOdontograma(f.odontogramaTipo, f.piezas, config) + '</div></div>';
    }

    function cuerpoEscena(v, ctx) {
        switch (v.modo) {
            case 'reposo':
                return escena('reposo', '<div class="circulo-mic">' + ICONO_MIC + '</div><p class="reloj">' + esc(ctx.hora) + '</p><p class="dia">' + esc(ctx.dia) + '</p><p class="ayuda">Muela está lista. Tocá el micrófono en tu celular y hablame.</p>');
            case 'escuchando': {
                var barras = '';
                for (var i = 0; i < 21; i++) barras += '<span class="barra" style="height:' + (30 + ((i * 37) % 70)) + '%;animation-delay:' + ((i % 7) * 0.12).toFixed(2) + 's"></span>';
                return escena('escuchando', '<div class="barras" aria-hidden="true">' + barras + '</div><p class="titulo">Escuchando…</p>');
            }
            case 'pensando':
                return escena('pensando', (v.transcripcion ? '<p class="texto-grande transcripcion-grande">“' + esc(v.transcripcion) + '”</p>' : '') +
                    '<div class="puntos" aria-label="Pensando"><span class="punto" style="animation-delay:0s"></span><span class="punto" style="animation-delay:0.2s"></span><span class="punto" style="animation-delay:0.4s"></span></div>');
            case 'respuesta': {
                var opciones = v.opciones && v.opciones.length ? '<ul class="opciones">' + v.opciones.map(function (o) { return '<li class="opcion">' + esc(o) + '</li>'; }).join('') + '</ul>' : '';
                return escena('', '<div class="tarjeta' + (v.kind === 'error' ? ' tarjeta-error' : '') + '"><p class="texto-grande">' + esc(v.texto) + '</p>' + opciones + '</div>');
            }
            case 'paciente':
                if (!v.pacienteId) return tarjetaTexto(v.texto);
                if (ctx.estadoFicha === 'ok' && ctx.ficha) return escena('escena-ficha', renderFicha(ctx.ficha, ctx.config));
                return tarjetaTexto(v.texto, '', ctx.estadoFicha === 'error' ? 'No pude cargar la ficha en esta pantalla.' : 'Cargando la ficha…');
            case 'propuesta':
                return tarjetaTexto(v.texto, 'tarjeta-propuesta', 'Esperando confirmación…');
            case 'agenda':
                return escena('', renderLista(fechaLarga(v.fecha), v.items, false));
            case 'ocupacion': {
                var franjas = v.franjas || [];
                var interior = franjas.length === 0 ? '<p class="vacio">El día está libre.</p>' :
                    '<ul class="franjas">' + franjas.map(function (f) { return '<li class="franja"><span class="franja-hora">' + esc(f.desde) + ' – ' + esc(f.hasta) + '</span><span class="franja-prof">' + esc(f.profesional) + '</span></li>'; }).join('') + '</ul>';
                return escena('', '<div class="lista"><h2 class="lista-titulo">' + esc(fechaLarga(v.fecha)) + '</h2>' + interior + '</div>');
            }
            case 'ejecutado':
                return escena('ejecutado', '<div class="ejecutado-cabecera"><span class="check">' + ICONO_CHECK + '</span><p class="texto-grande">' + esc(v.texto) + '</p></div>' +
                    (v.items && v.items.length ? renderLista(fechaLarga(v.fecha), v.items, true) : ''));
            default:
                return '';
        }
    }

    /** La escena completa de una vista; encima va la frase que se le dijo a Muela (salvo en reposo y pensando). */
    function renderEscena(v, ctx) {
        var cita = v.modo !== 'reposo' && v.modo !== 'pensando' && v.transcripcion ? '<p class="transcripcion">“' + esc(v.transcripcion) + '”</p>' : '';
        return cita + cuerpoEscena(v, ctx);
    }


    // ── La tele: vinculación por QR, consulta de eventos y ciclo de vida ──

    var CLAVE_PASE = 'muelaTvPase';
    var ESPERAS = [1000, 2000, 4000, 8000, 15000]; // espera creciente ante fallas de red

    /** Pantalla de vinculación: QR + código + tres pasos. El SVG del QR lo genera nuestro servidor; igual se valida que parezca uno. */
    function renderVinculacion(v) {
        var qr = typeof v.qrSvg === 'string' && /^\s*<svg[\s>]/i.test(v.qrSvg) && !/<script|\son\w+\s*=|javascript:/i.test(v.qrSvg) ? v.qrSvg : '';
        return '<div class="vinculo"><h1 class="vinculo-titulo">Vinculá esta pantalla</h1><div class="vinculo-cuerpo">' +
            (qr ? '<div class="qr-caja">' + qr + '</div>' : '') +
            '<div class="vinculo-datos"><p class="vinculo-etq">Código</p><p class="vinculo-codigo">' + esc(v.codigoFormateado) + '</p>' +
            '<ol class="pasos"><li>Abrí Muela en tu celular</li><li>Escaneá el código</li><li>Confirmá</li></ol></div></div></div>';
    }
    function renderMensajeTV(texto) {
        return '<div class="mensaje"><p class="texto-grande">' + esc(texto) + '</p></div>';
    }
    /**
     * El color de marca (p. ej. un azul marino) casi no se ve sobre el fondo oscuro de la tele: si es oscuro se sube su
     * luminosidad conservando tono y saturación. Devuelve "#rrggbb" o null si no es un color hexadecimal válido (nunca CSS arbitrario).
     */
    function aclararColor(hex) {
        var m = typeof hex === 'string' ? /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(hex) : null;
        if (!m) return null;
        var h = m[1].length === 3 ? m[1].replace(/(.)/g, '$1$1') : m[1];
        var r = parseInt(h.substr(0, 2), 16) / 255;
        var g = parseInt(h.substr(2, 2), 16) / 255;
        var b = parseInt(h.substr(4, 2), 16) / 255;
        var max = Math.max(r, g, b);
        var min = Math.min(r, g, b);
        var l = (max + min) / 2;
        if (l >= 0.5) return '#' + h.toLowerCase();
        var d = max - min;
        var s = d === 0 ? 0 : d / (max + min);
        var t = 0;
        if (d !== 0) {
            t = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
            t /= 6;
        }
        l = 0.55; // misma saturación y tono, luminosidad media
        var q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        var p = 2 * l - q;
        function canal(x) {
            if (x < 0) x += 1;
            if (x > 1) x -= 1;
            var v = x < 1 / 6 ? p + (q - p) * 6 * x : x < 1 / 2 ? q : x < 2 / 3 ? p + (q - p) * (2 / 3 - x) * 6 : p;
            var n = Math.round(v * 255).toString(16);
            return n.length === 1 ? '0' + n : n;
        }
        return '#' + canal(t + 1 / 3) + canal(t) + canal(t - 1 / 3);
    }
    /** Color del consultorio como variable CSS (--p), ya aclarado si hace falta. */
    function estiloColor(consultorio) {
        var c = consultorio ? aclararColor(consultorio.color) : null;
        return c ? ' style="--p:' + c + '"' : '';
    }
    /** Marco de la pantalla en uso: barra superior (consultorio y conexión) + contenido. */
    function renderMarco(consultorio, conexion, interior) {
        return '<div class="tv"' + estiloColor(consultorio) + '>' + renderEncabezado(consultorio, conexion) + '<main class="principal">' + interior + '</main></div>';
    }

    /**
     * Arranca la tele con un entorno inyectado (en el navegador es el real; en los tests, uno falso con reloj y red simulados):
     * { doc, ventana, xhr(), storage, setTimeout, clearTimeout, ahora(), recargar(), config }.
     */
    function iniciar(env) {
        var detenido = false;
        var pase = null;          // en memoria; localStorage es el respaldo para la próxima carga
        var modo = 'inicio';      // 'vinculacion' | 'uso' | 'mensaje'
        var vinculo = null;
        var mensaje = null;
        var conexion = 'conectando';
        var consultorio = null;
        var vista = REPOSO;
        var cursor = null;        // último seq de evento recibido
        var offset = 0;           // corrección del reloj de la tele con la hora del servidor
        var fichaId = null;
        var ficha = null;
        var estadoFicha = 'cargando';
        var pendienteRecarga = false;
        var recargando = false;
        var pasePersistente = true; // false si el pase quedó solo en memoria: recargar la página lo perdería
        var espera = 0;
        var ultimoHtml = null;
        var timers = {};
        var enVuelo = [];

        function ahoraMs() { return env.ahora() + offset; }

        function programar(fn, ms) {
            var id = env.setTimeout(function () {
                delete timers[id];
                if (!detenido) fn();
            }, ms);
            timers[id] = true;
            return id;
        }

        // localStorage puede no existir o tirar error en algunos navegadores de tele: se usa memoria como respaldo.
        function leerPase() { try { return env.storage.getItem(CLAVE_PASE) || null; } catch (err) { return null; } }
        function guardarPase(p) { try { env.storage.setItem(CLAVE_PASE, p); } catch (err) { pasePersistente = false; /* queda solo en memoria */ } }
        function borrarPase() { try { env.storage.removeItem(CLAVE_PASE); } catch (err) { /* nada */ } }

        function post(url, cuerpo, conPase, timeoutMs, cb) {
            var x = env.xhr();
            var listo = false;
            function fin(status, json) {
                if (listo) return;
                listo = true;
                enVuelo = enVuelo.filter(function (o) { return o !== x; });
                if (!detenido) cb(status, json);
            }
            x.open('POST', url);
            x.setRequestHeader('Content-Type', 'application/json');
            if (conPase) x.setRequestHeader('Authorization', 'Bearer ' + conPase);
            x.timeout = timeoutMs;
            x.onload = function () {
                var j = null;
                try { j = JSON.parse(x.responseText); } catch (err) { j = null; }
                fin(x.status, j);
            };
            x.onerror = function () { fin(0, null); };
            x.ontimeout = function () { fin(0, null); };
            enVuelo.push(x);
            x.send(cuerpo === null ? undefined : JSON.stringify(cuerpo));
        }

        function proximaEspera() {
            var ms = ESPERAS[Math.min(espera, ESPERAS.length - 1)];
            espera++;
            return ms;
        }

        function render() {
            var html;
            if (modo === 'vinculacion') {
                html = '<div class="tv">' + (vinculo ? renderVinculacion(vinculo) : renderMensajeTV(mensaje || 'Preparando la vinculación…')) + '</div>';
            } else if (modo === 'mensaje') {
                html = renderMarco(consultorio, conexion, renderMensajeTV(mensaje));
            } else {
                var ahora = ahoraMs();
                html = renderMarco(consultorio, conexion,
                    renderEscena(vista, { hora: horaAR(ahora), dia: diaLargoAR(ahora), consultorio: consultorio, ficha: ficha, estadoFicha: estadoFicha, config: env.config }));
            }
            if (html !== ultimoHtml) {
                var raiz = env.doc.getElementById('muela-tv');
                if (raiz) {
                    raiz.innerHTML = html;
                    ultimoHtml = html;
                }
            }
        }

        // ── Vinculación ──
        function arrancarVinculacion() {
            modo = 'vinculacion';
            vinculo = null;
            mensaje = null;
            pase = null;
            consultorio = null;
            vista = REPOSO;
            ficha = null;
            fichaId = null;
            render();
            pedirVinculo();
        }
        function pedirVinculo() {
            post('/api/tv/vinculo', null, null, 10000, function (status, j) {
                if (status === 200 && j && j.secreto) {
                    espera = 0;
                    vinculo = j;
                    mensaje = null;
                    render();
                    programar(consultarEstado, 2000);
                } else if (status === 429) {
                    vinculo = null;
                    mensaje = (j && j.error) || 'Demasiados intentos. Probá de nuevo en un rato.';
                    render();
                    programar(pedirVinculo, 30000);
                } else {
                    vinculo = null;
                    mensaje = 'Reconectando…';
                    render();
                    programar(pedirVinculo, proximaEspera());
                }
            });
        }
        function consultarEstado() {
            if (!vinculo) return;
            post('/api/tv/vinculo/estado', { secreto: vinculo.secreto }, null, 10000, function (status, j) {
                if (status === 200 && j) {
                    if (j.estado === 'pendiente') {
                        espera = 0;
                        programar(consultarEstado, 2000);
                    } else if (j.estado === 'aprobado' && j.pase) {
                        pase = j.pase;
                        guardarPase(j.pase);
                        if (j.consultorio) consultorio = j.consultorio;
                        vinculo = null;
                        arrancarUso();
                    } else {
                        pedirVinculo(); // expirado o inválido: código nuevo
                    }
                } else {
                    programar(consultarEstado, proximaEspera());
                }
            });
        }

        // ── Uso normal: consulta larga de eventos ──
        function arrancarUso() {
            modo = 'uso';
            vista = REPOSO;
            cursor = null;
            conexion = 'conectando';
            espera = 0;
            render();
            pedirEventos();
        }
        function pedirEventos() {
            post('/api/tv/eventos', { desde: cursor }, pase, 25000, function (status, j) {
                if (status === 200 && j) {
                    recibirEventos(j);
                } else if (status === 401 && j && j.revocado === true) {
                    borrarPase(); // pase revocado o inexistente (rechazo definitivo): hay que vincular de nuevo
                    arrancarVinculacion();
                } else if (status === 403 && j && j.sinAddon) {
                    conexion = 'conectada';
                    modo = 'mensaje';
                    mensaje = 'Muela no está habilitado en este consultorio.';
                    render();
                    programar(pedirEventos, 30000);
                } else {
                    conexion = 'reconectando';
                    render();
                    programar(pedirEventos, proximaEspera());
                }
            });
        }
        function recibirEventos(j) {
            espera = 0;
            conexion = 'conectada';
            modo = 'uso';
            mensaje = null;
            if (j.consultorio) consultorio = j.consultorio;
            if (typeof j.ahora === 'number') offset = j.ahora - env.ahora();
            if (typeof j.seq === 'number') cursor = j.seq;
            var ahora = ahoraMs();
            (j.eventos || []).forEach(function (ev) {
                vista = reducir(vista, ev, ahora);
                if (ev && ev.tipo === 'paciente' && ev.pacienteId && vista.pacienteId === ev.pacienteId) cargarFicha(ev.pacienteId);
            });
            if (typeof j.v === 'string' && j.v !== env.config.version) pendienteRecarga = true;
            revisarRecarga();
            render();
            pedirEventos();
        }
        function cargarFicha(id) {
            fichaId = id;
            ficha = null;
            estadoFicha = 'cargando';
            post('/api/tv/ficha', { id: id }, pase, 10000, function (status, j) {
                if (fichaId !== id) return; // llegó tarde: ya se abrió otra
                if (status === 200 && j && j.ficha) {
                    ficha = j.ficha;
                    estadoFicha = 'ok';
                } else {
                    estadoFicha = 'error';
                }
                render();
            });
        }

        /** Si el servidor tiene una versión nueva de la tele, se recarga sola, pero nunca cortando lo que se está mostrando. */
        function revisarRecarga() {
            if (pendienteRecarga && pasePersistente && !recargando && vista.modo === 'reposo') {
                recargando = true;
                env.recargar();
            }
        }

        function tick() {
            vista = conVencimiento(vista, ahoraMs());
            revisarRecarga();
            render();
            programar(tick, 1000);
        }

        // 1 rem = 1 % del ancho de la pantalla: todo el CSS escala igual en cualquier resolución.
        env.doc.documentElement.style.fontSize = (env.ventana.innerWidth / 100) + 'px';
        pase = leerPase();
        programar(tick, 1000);
        if (pase) arrancarUso();
        else arrancarVinculacion();

        return {
            detener: function () {
                detenido = true;
                Object.keys(timers).forEach(function (id) { env.clearTimeout(Number(id)); });
                timers = {};
                enVuelo.forEach(function (x) { x.abort(); });
                enVuelo = [];
            }
        };
    }

    /** Entorno real del navegador de la tele. localStorage puede faltar o fallar: cada acceso lo informa con un error que iniciar() tolera. */
    function entornoReal() {
        var almacen = null;
        try { almacen = window.localStorage; } catch (err) { almacen = null; }
        function a() {
            if (!almacen) throw new Error('sin almacenamiento');
            return almacen;
        }
        return {
            doc: document,
            ventana: window,
            xhr: function () { return new XMLHttpRequest(); },
            storage: {
                getItem: function (k) { return a().getItem(k); },
                setItem: function (k, v) { a().setItem(k, v); },
                removeItem: function (k) { a().removeItem(k); }
            },
            setTimeout: function (fn, ms) { return window.setTimeout(fn, ms); },
            clearTimeout: function (id) { window.clearTimeout(id); },
            ahora: function () { return Date.now(); },
            recargar: function () { window.location.reload(); },
            config: window.MUELA_TV
        };
    }

    /** Se llama solo en el navegador (nunca al cargar el archivo en los tests). */
    function arrancar() {
        if (typeof window === 'undefined' || typeof document === 'undefined') return null;
        if (window.MUELA_VIEJO || !window.MUELA_TV || !document.getElementById('muela-tv')) return null;
        return iniciar(entornoReal());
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
        etiquetaFecha: etiquetaFecha,
        renderEncabezado: renderEncabezado,
        renderEscena: renderEscena,
        renderLista: renderLista,
        renderFicha: renderFicha,
        renderOdontograma: renderOdontograma,
        renderVinculacion: renderVinculacion,
        renderMensajeTV: renderMensajeTV,
        renderMarco: renderMarco,
        aclararColor: aclararColor,
        iniciar: iniciar,
        arrancar: arrancar
    };
});
