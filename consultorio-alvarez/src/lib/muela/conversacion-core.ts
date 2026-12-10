// Memoria de conversación de Muela (pura): un pedido A MEDIAS que espera un dato.
//
// Problema: Muela preguntaba "¿cuál Juan Pablo?" y la respuesta "el Caserli" no se entendía porque no había contexto:
// había que repetir el pedido entero. Ahora el SERVIDOR recuerda el pedido incompleto (qué herramienta, qué datos ya
// dijo el usuario y cuál falta) y completa con la respuesta corta. No depende del modelo: anda igual con el motor
// simulado y con el real, y no mete datos de la base en el prompt (ver piloto: inyección por nombre de paciente).
//
// El borrador guarda SOLO lo que dijo el propio usuario y los nombres de las opciones que Muela le ofreció (para
// poder elegir "el segundo"). Vive 3 minutos. Nunca ejecuta nada: completar un pedido termina, como siempre, en una
// PROPUESTA que hay que confirmar.
import { normHabla, resolverFecha, resolverHora } from './habla-core'
import { ARGS_REQUERIDOS, type NombreTool } from './muela-core'
import { resolverPorNombre } from './resolucion-core'

export type Faltante = 'paciente' | 'profesional' | 'tratamiento' | 'fecha' | 'hora' | 'fecha_hora' | 'turno'

export interface Borrador {
    herramienta: NombreTool
    args: Record<string, string>
    faltante: Faltante
    /** Nombres que Muela ofreció ("Juan Pablo Caserli", "Juan Pablo Casermeiro"). */
    opciones?: string[]
}

export const BORRADOR_TTL_MS = 3 * 60_000

/** Qué dato falta primero: paciente → día/hora → tratamiento (el orden natural de un pedido). */
export function faltanteDe(nombre: NombreTool, args: Record<string, string | undefined>): Faltante | null {
    const f = (ARGS_REQUERIDOS[nombre] ?? []).filter((k) => !args[k]?.trim())
    if (f.length === 0) return null
    if (f.includes('paciente')) return 'paciente'
    if (f.includes('fecha') && f.includes('hora')) return 'fecha_hora'
    if (f.includes('fecha')) return 'fecha'
    if (f.includes('hora')) return 'hora'
    if (f.includes('tratamiento')) return 'tratamiento'
    return null
}

/** La pregunta de siempre para cada dato que falta. */
export function preguntaFaltante(nombre: NombreTool, args: Record<string, string | undefined>, faltante: Faltante): string {
    const q = args.paciente
    switch (faltante) {
        case 'paciente':
            return nombre === 'cancelar_turno' ? '¿De qué paciente querés cancelar el turno?'
                : nombre === 'reprogramar_turno' ? '¿De qué paciente es el turno que querés mover?'
                : nombre === 'mostrar_paciente' ? '¿De qué paciente querés ver la ficha?'
                : '¿Para qué paciente es el turno?'
        case 'fecha_hora':
            return nombre === 'reprogramar_turno' ? `¿Para qué día y hora querés pasar el turno${q ? ` de ${q}` : ''}?` : `¿Qué día y a qué hora agendo${q ? ` a ${q}` : ''}?`
        case 'fecha':
            return nombre === 'cancelar_turno' ? `¿Qué día es el turno${q ? ` de ${q}` : ''} que querés cancelar?`
                : nombre === 'reprogramar_turno' ? `¿Para qué día querés pasar el turno${q ? ` de ${q}` : ''}?`
                : nombre === 'consultar_disponibilidad' ? '¿Para qué día querés ver la disponibilidad?'
                : nombre === 'mostrar_agenda' ? '¿A qué día querés ir?'
                : `¿Qué día agendo${q ? ` a ${q}` : ''}?`
        case 'hora':
            return nombre === 'reprogramar_turno' ? `¿A qué hora querés pasar el turno${q ? ` de ${q}` : ''}?` : `¿A qué hora agendo${q ? ` a ${q}` : ''}?`
        case 'tratamiento':
            return `¿Para qué tratamiento agendo${q ? ` a ${q}` : ''}?`
        case 'profesional':
            return '¿Con qué profesional?'
        case 'turno':
            return nombre === 'cancelar_turno' ? `¿A qué hora es el turno${q ? ` de ${q}` : ''} que querés cancelar?` : `¿De qué día y hora es el turno${q ? ` de ${q}` : ''} que querés mover?`
    }
}

const ACCION: Partial<Record<NombreTool, string>> = {
    agendar_turno: 'agendar un turno', reprogramar_turno: 'mover un turno', cancelar_turno: 'cancelar un turno',
    ver_agenda: 'ver la agenda', consultar_disponibilidad: 'ver la disponibilidad', mostrar_paciente: 'mostrar un paciente', mostrar_agenda: 'mostrar la agenda',
}
const DATO: Record<Faltante, string> = { paciente: 'el paciente', profesional: 'el profesional', tratamiento: 'el tratamiento', fecha: 'el día', hora: 'la hora', fecha_hora: 'el día y la hora', turno: 'de cuál turno se trata' }

/** Frase FIJA para el prompt del modelo: dice que hay un pedido en curso sin incluir ningún dato de nadie. */
export function descripcionPedidoEnCurso(b: Pick<Borrador, 'herramienta' | 'faltante'> | null | undefined): string | undefined {
    if (!b) return undefined
    return `${ACCION[b.herramienta] ?? 'un pedido'}; falta ${DATO[b.faltante]}`
}

/** Suma lo nuevo a lo recordado (lo nuevo manda). Si cambió de paciente es otro pedido: no se mezcla. */
export function combinarArgs(viejo: Record<string, string>, nuevo: Record<string, unknown>): Record<string, string> {
    const limpio: Record<string, string> = {}
    for (const [k, v] of Object.entries(nuevo ?? {})) if (typeof v === 'string' && v.trim() && k !== 'transcripcion') limpio[k] = v.trim()
    const viejoSin = Object.fromEntries(Object.entries(viejo).filter(([k]) => k !== 'transcripcion'))
    if (limpio.paciente && viejoSin.paciente && normHabla(limpio.paciente) !== normHabla(viejoSin.paciente)) return limpio
    return { ...viejoSin, ...limpio }
}

// ── Respuestas cortas ───────────────────────────────────────────────────────────────────────────
const RELLENO = /^(?:es|era|ser[ií]a|son|el|la|los|las|lo|de|del|al|a|para|por|con|un|una|unos|unas|quiero|quer[ií]a|necesito|que sea|sea|me refiero a|me refiero|hablo de|paciente|doctor|doctora|dr|dra|se[nñ]or|se[nñ]ora|sr|sra|ese|esa|y|bueno|este|eh|ah|ok|dale)\b[\s,.:;]*/i

/** "una limpieza" → "limpieza"; "con la doctora Pérez" → "Pérez"; "a Camila Rossi" → "Camila Rossi". */
export function limpiarRespuesta(texto: string): string {
    let t = texto.normalize('NFC').trim()
    for (let i = 0; i < 8; i++) {
        const m = RELLENO.exec(normHabla(t))
        if (!m || m[0].length === 0 || m[0].length >= t.length) break
        t = t.slice(m[0].length)
    }
    t = t.replace(/\b(por favor|gracias)\b[\s.!?]*$/i, '').replace(/[\s,.;:!?¡¿]+$/g, '').trim()
    // Si lo único que quedó es relleno ("para el"), no hay respuesta: se devuelve lo dicho tal cual.
    const resto = RELLENO.exec(normHabla(t))
    if (!t || (resto && resto[0].trim().length >= t.length)) return texto.trim()
    return t
}

const ORDINALES: Record<string, number> = {
    primero: 0, primera: 0, uno: 0, '1': 0, segundo: 1, segunda: 1, dos: 1, '2': 1, tercero: 2, tercera: 2, tres: 2, '3': 2,
    cuarto: 3, cuarta: 3, cuatro: 3, '4': 3, quinto: 4, quinta: 4, cinco: 4, '5': 4,
}
const MUDOS = new Set(['el', 'la', 'los', 'las', 'es', 'sera', 'seria', 'de', 'del', 'al', 'a', 'me', 'refiero', 'por', 'favor', 'ese', 'esa', 'numero', 'opcion', 'n', 'ahi', 'ese'])

export type Eleccion = { tipo: 'unico'; indice: number } | { tipo: 'ambiguo'; opciones: string[] } | { tipo: 'ninguno' }

/** "el segundo", "la última", "el Caserli", "Juan Pablo Casermeiro" → cuál de las opciones ofrecidas. */
export function elegirOpcion(texto: string, opciones: string[]): Eleccion {
    const palabras = normHabla(texto).replace(/[^a-z0-9ñ\s]/g, ' ').split(/\s+/).filter((w) => w && !MUDOS.has(w))
    if (palabras.length === 1) {
        const p = palabras[0]
        if (p in ORDINALES && ORDINALES[p] < opciones.length) return { tipo: 'unico', indice: ORDINALES[p] }
        if ((p === 'ultimo' || p === 'ultima') && opciones.length > 0) return { tipo: 'unico', indice: opciones.length - 1 }
    }
    const r = resolverPorNombre(opciones, texto, (x) => x)
    if (r.tipo === 'unico') return { tipo: 'unico', indice: opciones.indexOf(r.item) }
    if (r.tipo === 'ambiguo') return { tipo: 'ambiguo', opciones: r.opciones }
    return { tipo: 'ninguno' }
}

export type ResultadoCompletar =
    | { ok: true; args: Record<string, string> }
    | { ok: false; motivo: 'ambiguo'; opciones: string[] }
    | { ok: false; motivo: 'no_entendi' }

/** Completa el dato que faltaba con lo que el usuario acaba de decir. No ejecuta nada: devuelve los args nuevos. */
export function completarBorrador(b: Borrador, transcripcion: string | null | undefined, hoy: string): ResultadoCompletar {
    const texto = (transcripcion ?? '').trim()
    if (!texto) return { ok: false, motivo: 'no_entendi' }
    const args = { ...b.args }
    const t = normHabla(texto)

    switch (b.faltante) {
        case 'paciente':
        case 'profesional':
        case 'tratamiento': {
            if (b.opciones?.length) {
                const e = elegirOpcion(texto, b.opciones)
                if (e.tipo === 'unico') { args[b.faltante] = b.opciones[e.indice]; return { ok: true, args } }
                if (e.tipo === 'ambiguo') return { ok: false, motivo: 'ambiguo', opciones: e.opciones }
                // ninguna coincide: puede ser un nombre nuevo, se prueba abajo
            }
            const v = limpiarRespuesta(texto)
            if (!/[a-zñáéíóúü]{2}/i.test(v)) return { ok: false, motivo: 'no_entendi' }
            args[b.faltante] = v
            return { ok: true, args }
        }
        case 'fecha':
        case 'hora':
        case 'fecha_hora': {
            const f = resolverFecha(t, hoy)
            const h = resolverHora(t)
            if (!f && !h) return { ok: false, motivo: 'no_entendi' }
            if (f) args.fecha = f
            if (h) args.hora = h
            return { ok: true, args }
        }
        case 'turno': {
            const f = resolverFecha(t, hoy)
            const h = resolverHora(t)
            if (!f && !h) return { ok: false, motivo: 'no_entendi' }
            if (b.herramienta === 'cancelar_turno') {
                if (f) args.fecha = f
                if (h) args.hora = h
            } else {
                if (f) args.fecha_actual = f
                if (h) args.hora_actual = h
            }
            return { ok: true, args }
        }
    }
}

/** Frase para volver a preguntar cuando la respuesta sigue siendo ambigua. */
export function preguntaAmbiguaOtraVez(opciones: string[]): string {
    const lista = opciones.length > 1 ? `${opciones.slice(0, -1).join(', ')} o ${opciones[opciones.length - 1]}` : opciones[0]
    return `Sigo sin saber cuál: ${lista}. Decime el apellido completo o "el primero", "el segundo".`
}
