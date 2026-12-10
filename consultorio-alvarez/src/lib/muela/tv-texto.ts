// Textos de presentación del modo TV. Sin dependencias de Node: se usa también desde componentes de cliente.

/** "visto hace …" para la lista de pantallas. */
export function textoVistoHace(ultimoVisto: string | null, ahora: Date): string {
    const t = ultimoVisto ? new Date(ultimoVisto).getTime() : NaN
    if (Number.isNaN(t)) return 'nunca'
    const min = Math.floor(Math.max(0, ahora.getTime() - t) / 60_000)
    if (min < 2) return 'hace un momento'
    if (min < 60) return `hace ${min} min`
    const h = Math.floor(min / 60)
    if (h < 24) return `hace ${h} h`
    const d = Math.floor(h / 24)
    return d === 1 ? 'hace 1 día' : `hace ${d} días`
}
