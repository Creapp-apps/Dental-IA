// Resolución de nombres dichos de viva voz → registros reales. Puro, sin base.
// El modelo manda texto ("Caserli", "doctora Pérez", "limpieza"); acá se decide si es
// un único registro, si es ambiguo (Muela pregunta) o si no existe.

export type Resolucion<T> =
    | { tipo: 'unico'; item: T }
    | { tipo: 'ambiguo'; opciones: T[] }
    | { tipo: 'ninguno' }

export const norm = (s: string): string =>
    (s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ\s]/g, ' ').replace(/\s+/g, ' ').trim()

const TITULOS = new Set(['doctor', 'doctora', 'dr', 'dra', 'senor', 'senora', 'sr', 'sra', 'el', 'la', 'al', 'del', 'de', 'don', 'dona'])

export function tokensDeNombre(texto: string): string[] {
    return norm(texto).split(' ').filter((t) => t && !TITULOS.has(t))
}

/** Distancia de edición, con corte temprano (solo importa si es ≤ 1). */
export function distanciaEdicion(a: string, b: string): number {
    if (a === b) return 0
    if (Math.abs(a.length - b.length) > 1) return 2
    const prev = Array.from({ length: b.length + 1 }, (_, j) => j)
    for (let i = 1; i <= a.length; i++) {
        let diag = prev[0]
        prev[0] = i
        for (let j = 1; j <= b.length; j++) {
            const tmp = prev[j]
            prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1))
            diag = tmp
        }
    }
    return prev[b.length]
}

function tokenCoincide(token: string, palabras: string[], etiquetaNorm: string): boolean {
    if (etiquetaNorm.includes(token)) return true
    // Tolerancia a una letra de diferencia ("Caserly" ≈ "Caserli"), solo en palabras largas:
    // en las cortas ("ana"/"ani") dos personas distintas se confundirían.
    return token.length >= 5 && palabras.some((p) => p.length >= 5 && distanciaEdicion(token, p) <= 1)
}

/**
 * Busca `texto` entre `items` (cada uno con su etiqueta, p. ej. "Juan Pablo Caserli").
 * Todos los tokens del texto tienen que aparecer. Si hay varios, un match exacto de
 * etiqueta (en cualquier orden nombre/apellido) desempata; si no, es ambiguo.
 */
export function resolverPorNombre<T>(items: T[], texto: string, etiqueta: (t: T) => string, maxOpciones = 5): Resolucion<T> {
    const tokens = tokensDeNombre(texto)
    if (tokens.length === 0) return { tipo: 'ninguno' }

    const candidatos = items.filter((it) => {
        const e = norm(etiqueta(it))
        const palabras = e.split(' ')
        return tokens.every((t) => tokenCoincide(t, palabras, e))
    })
    if (candidatos.length === 0) return { tipo: 'ninguno' }
    if (candidatos.length === 1) return { tipo: 'unico', item: candidatos[0] }

    const buscado = [...tokens].sort().join(' ')
    const exactos = candidatos.filter((it) => [...norm(etiqueta(it)).split(' ')].sort().join(' ') === buscado)
    if (exactos.length === 1) return { tipo: 'unico', item: exactos[0] }
    return { tipo: 'ambiguo', opciones: candidatos.slice(0, maxOpciones) }
}

/** "Hay dos Juan Pablo: Caserli y Casermeiro. ¿Cuál?" */
export function preguntaAmbiguedad(que: string, etiquetas: string[]): string {
    const lista = etiquetas.length > 1 ? `${etiquetas.slice(0, -1).join(', ')} o ${etiquetas[etiquetas.length - 1]}` : etiquetas[0]
    return `Encontré más de ${que}: ${lista}. ¿Cuál es?`
}
