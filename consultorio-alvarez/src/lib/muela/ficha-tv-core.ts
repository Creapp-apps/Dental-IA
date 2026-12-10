// Ficha del paciente para la TV del consultorio (pura). Es FUNCIÓN ESENCIAL de Muela (decisión del dueño, 2026-12-10;
// no se configura por consultorio): la TV está DENTRO del consultorio, frente al sillón, y muestra la ficha resumida
// del paciente que se está atendiendo.
// A propósito NO lleva datos de contacto ni administrativos: ni DNI, teléfono, email, dirección, obra social,
// notas internas, presupuestos ni importes. `armarFichaTV` elige explícitamente qué copiar: lo que el origen traiga
// de más no sale.
import { horaAR } from './lecturas-core'
import { diaSemanaES } from './muela-core'

export type TipoDenticion = 'ADULTO' | 'NINO' | 'MIXTO'

export interface FichaTV {
    nombre: string
    edad: number | null
    nroHistoria: string | null
    odontogramaTipo: TipoDenticion
    piezas: Array<{ pieza: string; estado: string; cara: string | null }>
    proximosTurnos: TurnoFicha[]
    ultimoTurno: TurnoFicha | null
    historial: EvolucionFicha[]
}

export interface TurnoFicha {
    fecha: string
    hora: string
    tratamiento: string
    profesional: string
}

export interface EvolucionFicha {
    fecha: string
    procedimiento: string
    observaciones: string
    piezas: string[]
    profesional: string
}

type Persona = { nombre?: string | null; apellido?: string | null } | null | undefined

/** Lo que trae la base: puede traer columnas de más, que NO se copian. */
export interface CrudoFicha {
    paciente: { nombre?: string | null; apellido?: string | null; fecha_nacimiento?: string | null; nro_historia_clinica?: number | string | null; odontograma_tipo?: string | null }
    turnos: Array<{ fecha_inicio: string; fecha_fin?: string | null; estado?: string | null; profesional?: Persona; tipo_tratamiento?: { nombre?: string | null } | null }>
    historial: Array<{ fecha: string; observaciones?: string | null; procedimiento_realizado?: string | null; piezas_tratadas?: string[] | null; profesional?: Persona }>
    piezas: Array<{ pieza: string; estado: string; cara?: string | null }>
}

const MAX_PROXIMOS = 3
const MAX_HISTORIAL = 5
const MAX_OBSERVACIONES = 240
const MAX_PROCEDIMIENTO = 120
const MAX_PIEZAS_POR_EVOLUCION = 8

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** ¿Es un UUID? Los ids de paciente se validan acá antes de tocar la base. */
export const esUuid = (s: string): boolean => UUID.test(s)

const nombreDe = (p: Persona) => [p?.nombre, p?.apellido].filter(Boolean).join(' ').trim()
const recortar = (t: string | null | undefined, max: number) => {
    const limpio = (t ?? '').replace(/\s+/g, ' ').trim()
    return limpio.length > max ? `${limpio.slice(0, max - 1)}…` : limpio
}

/** YYYY-MM-DD en hora de Argentina para un instante ISO. */
export function fechaAR(iso: string): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))
}

export function edadAR(nacimiento: string | null | undefined, hoy: string): number | null {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(nacimiento ?? '')
    if (!m) return null
    const [hy, hm, hd] = hoy.split('-').map(Number)
    let edad = hy - Number(m[1])
    if (hm < Number(m[2]) || (hm === Number(m[2]) && hd < Number(m[3]))) edad--
    return edad >= 0 && edad < 130 ? edad : null
}

function aTurnoFicha(t: CrudoFicha['turnos'][number]): TurnoFicha {
    return { fecha: fechaAR(t.fecha_inicio), hora: horaAR(t.fecha_inicio), tratamiento: t.tipo_tratamiento?.nombre ?? '', profesional: nombreDe(t.profesional) }
}

const TIPOS: readonly string[] = ['ADULTO', 'NINO', 'MIXTO']

export function armarFichaTV(c: CrudoFicha, ahoraIso: string): FichaTV {
    const hoy = fechaAR(ahoraIso)
    const ahora = new Date(ahoraIso).getTime()
    const estado = (t: CrudoFicha['turnos'][number]) => String(t.estado ?? '').toUpperCase()

    const proximos = c.turnos
        .filter((t) => new Date(t.fecha_inicio).getTime() >= ahora && !['CANCELADO', 'CANCELADA'].includes(estado(t)))
        .sort((a, b) => a.fecha_inicio.localeCompare(b.fecha_inicio))
        .slice(0, MAX_PROXIMOS)
        .map(aTurnoFicha)

    const ultimo = c.turnos
        .filter((t) => new Date(t.fecha_inicio).getTime() < ahora && estado(t) === 'ATENDIDO')
        .sort((a, b) => b.fecha_inicio.localeCompare(a.fecha_inicio))[0]

    const historial = [...c.historial]
        .sort((a, b) => b.fecha.localeCompare(a.fecha))
        .slice(0, MAX_HISTORIAL)
        .map((h) => ({
            fecha: h.fecha,
            procedimiento: recortar(h.procedimiento_realizado, MAX_PROCEDIMIENTO),
            observaciones: recortar(h.observaciones, MAX_OBSERVACIONES),
            piezas: (h.piezas_tratadas ?? []).filter((p) => typeof p === 'string').slice(0, MAX_PIEZAS_POR_EVOLUCION),
            profesional: nombreDe(h.profesional),
        }))

    const nro = c.paciente.nro_historia_clinica
    return {
        nombre: nombreDe(c.paciente),
        edad: edadAR(c.paciente.fecha_nacimiento, hoy),
        nroHistoria: nro === null || nro === undefined || nro === '' ? null : String(nro),
        odontogramaTipo: TIPOS.includes(String(c.paciente.odontograma_tipo)) ? (c.paciente.odontograma_tipo as TipoDenticion) : 'ADULTO',
        piezas: c.piezas.map((p) => ({ pieza: String(p.pieza), estado: String(p.estado), cara: p.cara ?? null })),
        proximosTurnos: proximos,
        ultimoTurno: ultimo ? aTurnoFicha(ultimo) : null,
        historial,
    }
}

/** "vie 12/12" para una fecha YYYY-MM-DD (para mostrar en la TV). */
export function etiquetaFecha(iso: string): string {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
    if (!m) return iso
    return `${diaSemanaES(iso).slice(0, 3)} ${m[3]}/${m[2]}`
}
