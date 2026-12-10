// Horario de atención (puro): ¿el turno cae dentro de lo que el profesional atiende?
// Misma lógica que la reserva web (reservas.ts), pero SIN las restricciones "solo web":
// la carga interna puede usar cualquier franja abierta. Para Muela es un AVISO, no un bloqueo
// (igual que la carga manual: el admin puede dar un sobreturno).
import { esquemaFechasAHorario, fechaEnLista } from '@/lib/disponibilidad/disponibilidad-core'
import type { EsquemaHorario } from '@/types'

export interface HorarioDia extends Partial<EsquemaHorario> {
    dia?: number
    profesional_id?: string | null
    activo?: boolean
}

export interface ProfHorario {
    id: string
    modo_disponibilidad?: string | null
    fechas_atencion?: string[] | null
    fechas_horario?: EsquemaHorario | null
}

export function diaDeLaSemana(fechaISO: string): number {
    const [y, m, d] = fechaISO.split('-').map(Number)
    return new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay()
}

/** Horario del profesional ese día: el suyo si tiene personalizado, si no el general del consultorio. */
export function horarioEfectivoDelDia(horarios: HorarioDia[] | null | undefined, prof: ProfHorario, fechaISO: string): HorarioDia | null {
    if (prof.modo_disponibilidad === 'fechas') {
        if (!fechaEnLista(prof.fechas_atencion, fechaISO)) return null
        return esquemaFechasAHorario(prof.fechas_horario)
    }
    const dow = diaDeLaSemana(fechaISO)
    const todos = horarios ?? []
    const propios = todos.filter((h) => h.profesional_id === prof.id)
    if (propios.length > 0) return propios.find((h) => h.dia === dow) ?? null
    return todos.find((h) => !h.profesional_id && h.dia === dow) ?? null
}

/** Franjas [apertura, cierre) activas del horario. */
export function franjasDelHorario(h: HorarioDia): Array<[string, string]> {
    const f: Array<[string, string]> = []
    if (h.apertura_manana || h.apertura_tarde) {
        if (h.activo_manana !== false && h.apertura_manana && h.cierre_manana) f.push([h.apertura_manana, h.cierre_manana])
        if (h.activo_tarde !== false && h.apertura_tarde && h.cierre_tarde) f.push([h.apertura_tarde, h.cierre_tarde])
    } else if (h.apertura && h.cierre) {
        f.push([h.apertura, h.cierre])
    }
    return f
}

const hhmm = (ms: number) => new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms))

/**
 * null si todo bien (o si no hay horarios configurados para opinar); si no, el aviso para decirle al usuario.
 * `nombreProf` es solo para el texto.
 */
export function avisoFueraDeHorario(horarios: HorarioDia[] | null | undefined, prof: ProfHorario, nombreProf: string, fechaISO: string, inicioMs: number, finMs: number): string | null {
    const sinConfig = (!horarios || horarios.length === 0) && prof.modo_disponibilidad !== 'fechas'
    if (sinConfig) return null

    const h = horarioEfectivoDelDia(horarios, prof, fechaISO)
    if (!h || h.activo === false) return `${nombreProf} no atiende ese día.`

    const franjas = franjasDelHorario(h)
    if (franjas.length === 0) return null

    const ini = hhmm(inicioMs)
    const fin = hhmm(finMs)
    const franja = franjas.find(([a, c]) => ini >= a && ini < c)
    if (!franja) return `Ese horario está fuera del horario de atención de ${nombreProf}.`
    if (fin > franja[1] || fin < ini) return `El turno termina después del cierre (${franja[1]}) de ${nombreProf}.`
    return null
}
