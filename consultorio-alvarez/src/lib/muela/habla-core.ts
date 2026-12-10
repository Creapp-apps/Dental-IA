// Parseadores de habla en español rioplatense (puros): fechas y horas dichas de viva voz.
// Los usa el motor simulado y, sobre todo, el SERVIDOR para completar un pedido a medias con la respuesta corta
// del usuario ("el lunes", "a las 10") sin depender del modelo.
import { sumarDias } from './muela-core'

/** minúsculas y sin tildes (no toca la puntuación). */
export const normHabla = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

const NUM: Record<string, number> = {
    una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12,
    trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20,
}
const DIAS_IDX: Record<string, number> = { domingo: 0, lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6 }

function dow(iso: string): number {
    const [y, m, d] = iso.split('-').map(Number)
    return new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay()
}

/** "hoy" | "mañana" | "pasado mañana" | "[el] viernes" (si es hoy, el próximo) | "YYYY-MM-DD". null si no hay. */
export function resolverFecha(textoNormCrudo: string, hoy: string): string | null {
    const textoNorm = textoNormCrudo.replace(/\bde la manana\b/g, ' ') // "9 de la mañana" es hora, no "mañana"
    const iso = /\b(\d{4}-\d{2}-\d{2})\b/.exec(textoNorm)
    if (iso) return iso[1]
    if (/\bpasado manana\b/.test(textoNorm)) return sumarDias(hoy, 2)
    if (/\bmanana\b/.test(textoNorm)) return sumarDias(hoy, 1)
    if (/\bhoy\b/.test(textoNorm)) return hoy
    for (const [nombre, idx] of Object.entries(DIAS_IDX)) {
        if (new RegExp(`\\b${nombre}\\b`).test(textoNorm)) {
            let delta = (idx - dow(hoy) + 7) % 7
            if (delta === 0) delta = 7 // "el miércoles" dicho un miércoles = el próximo
            return sumarDias(hoy, delta)
        }
    }
    return null
}

const pad = (n: number) => String(n).padStart(2, '0')

/** "a las 19", "19:30", "a las diez y media", "cuatro de la tarde", "doce y cuarto". null si no hay. */
export function resolverHora(textoNorm: string): string | null {
    const hhmm = /\b([01]?\d|2[0-3]):([0-5]\d)\b/.exec(textoNorm)
    if (hhmm) return `${pad(Number(hhmm[1]))}:${hhmm[2]}`

    const numPalabras = Object.keys(NUM).join('|')
    const m = new RegExp(`(?:a las|las|a la|la)\\s+(\\d{1,2}|${numPalabras})(?:\\s+(?:horas|hs))?(?:\\s*(?:y\\s+(media|cuarto)|y\\s+(\\d{1,2})|(treinta|quince)))?`).exec(textoNorm)
        || new RegExp(`\\b(${numPalabras})\\s+(?:y\\s+(media|cuarto)|(treinta))\\b`).exec(textoNorm)
    if (!m) return null

    const crudo = m[1]
    let h = /^\d+$/.test(crudo) ? Number(crudo) : NUM[crudo]
    const extra = m[2] || m[3] || m[4] || m[5]
    let min = 0
    if (extra === 'media' || extra === 'treinta') min = 30
    else if (extra === 'cuarto' || extra === 'quince') min = 15
    else if (extra && /^\d+$/.test(extra)) min = Number(extra)

    const tarde = /\b(de la tarde|de la noche|pm)\b/.test(textoNorm)
    const manana = /\bde la manana\b/.test(textoNorm)
    if (tarde && h < 12) h += 12
    if (manana && h === 12) h = 0
    if (h > 23 || min > 59) return null
    return `${pad(h)}:${pad(min)}`
}
