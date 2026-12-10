// Resumen de uso de Muela para el panel (puro). Entra: filas de muela_log. Sale: números listos para mostrar.
// Los tokens se muestran tal cual: el costo en plata depende del modelo que se enchufe (Fase 6).
import { nivelUso, type NivelUso } from './limites-core'
import { sumarDias } from './muela-core'

export interface FilaUso {
    created_at: string
    resultado: string | null
    entrada: string | null
    latencia_ms: number | null
    tokens_in: number | null
    tokens_out: number | null
}

export interface ResumenUso {
    hoy: number
    tope: number
    nivel: NivelUso
    /** 0–100, tope en 100. */
    porcentajeHoy: number
    ultimos7: number
    ultimos30: number
    resultados: { ok: number; propuesta: number; pregunta: number; rechazado: number; error: number; otros: number }
    entradas: { audio: number; texto: number }
    latenciaP50: number | null
    latenciaP95: number | null
    tokensIn: number
    tokensOut: number
    /** Últimos 14 días (incluye hoy), del más viejo al más nuevo. */
    porDia: Array<{ fecha: string; total: number }>
}

const fechaAR = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date(iso))

function percentil(valores: number[], p: number): number | null {
    if (valores.length === 0) return null
    const orden = [...valores].sort((a, b) => a - b)
    return orden[Math.min(orden.length - 1, Math.floor(p * orden.length))]
}

export function resumirUso(filas: FilaUso[], hoyAR: string, tope: number): ResumenUso {
    const desde30 = sumarDias(hoyAR, -29)
    const desde7 = sumarDias(hoyAR, -6)
    const dias14 = Array.from({ length: 14 }, (_, i) => sumarDias(hoyAR, i - 13))
    const porDia = new Map(dias14.map((f) => [f, 0]))

    const r: ResumenUso = {
        hoy: 0, tope, nivel: 'normal', porcentajeHoy: 0, ultimos7: 0, ultimos30: 0,
        resultados: { ok: 0, propuesta: 0, pregunta: 0, rechazado: 0, error: 0, otros: 0 },
        entradas: { audio: 0, texto: 0 },
        latenciaP50: null, latenciaP95: null, tokensIn: 0, tokensOut: 0, porDia: [],
    }
    const latencias: number[] = []

    for (const f of filas) {
        const dia = fechaAR(f.created_at)
        if (dia < desde30 || dia > hoyAR) continue
        r.ultimos30++
        if (dia >= desde7) r.ultimos7++
        if (dia === hoyAR) r.hoy++
        if (porDia.has(dia)) porDia.set(dia, (porDia.get(dia) ?? 0) + 1)

        const res = f.resultado as keyof ResumenUso['resultados'] | null
        if (res && res in r.resultados && res !== 'otros') r.resultados[res]++
        else r.resultados.otros++

        if (f.entrada === 'audio') r.entradas.audio++
        else if (f.entrada === 'texto') r.entradas.texto++

        if (typeof f.latencia_ms === 'number' && f.latencia_ms >= 0) latencias.push(f.latencia_ms)
        r.tokensIn += f.tokens_in ?? 0
        r.tokensOut += f.tokens_out ?? 0
    }

    r.latenciaP50 = percentil(latencias, 0.5)
    r.latenciaP95 = percentil(latencias, 0.95)
    r.nivel = nivelUso(r.hoy, tope)
    r.porcentajeHoy = Math.min(100, Math.round((r.hoy / tope) * 100))
    r.porDia = dias14.map((fecha) => ({ fecha, total: porDia.get(fecha) ?? 0 }))
    return r
}
