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
 * Clave fonética del español rioplatense (seseo): palabras que SUENAN igual dan la misma clave.
 * Sirve para los errores de oído del reconocimiento de voz ("Massa" por "Maza", "Cebastián" por "Sebastián").
 * s/z/c(e,i) → s · c/qu/k → k · v → b · ll → y · h muda · g(e,i) → j · letras dobles → una.
 */
export function claveFonetica(texto: string): string {
    return norm(texto)
        .split(' ')
        .filter(Boolean)
        .map((w) => w
            .replace(/ch/g, '#')
            .replace(/h/g, '')
            .replace(/ll/g, 'y')
            .replace(/qu/g, 'k')
            .replace(/c(?=[ei])/g, 's')
            .replace(/c/g, 'k')
            .replace(/z/g, 's')
            .replace(/v/g, 'b')
            .replace(/g(?=[ei])/g, 'j')
            .replace(/(.)\1+/g, '$1'))
        .join(' ')
}

const MAX_VARIANTES = 24

/**
 * Ortografías alternativas de una palabra dicha, para BUSCAR en la base (que filtra por texto, no por sonido):
 * letras dobles colapsadas y s/z/c intercambiadas ("massa" → masa, maza, maca). Acotada.
 */
export function variantesOrtograficas(palabra: string): string[] {
    const base = norm(palabra).replace(/\s/g, '')
    if (!base) return []
    const colapsada = base.replace(/(.)\1+/g, '$1')
    const resultado = new Set<string>([base, colapsada])
    let parciales = [colapsada]
    for (let i = 0; i < colapsada.length && parciales.length < MAX_VARIANTES; i++) {
        if (!'szc'.includes(colapsada[i])) continue
        parciales = parciales.flatMap((v) => ['s', 'z', 'c'].map((l) => v.slice(0, i) + l + v.slice(i + 1))).slice(0, MAX_VARIANTES)
        parciales.forEach((v) => resultado.add(v))
    }
    return [...resultado].slice(0, MAX_VARIANTES)
}

function elegir<T>(items: T[], tokens: string[], etiqueta: (t: T) => string, forma: (s: string) => string, maxOpciones: number): Resolucion<T> {
    const buscados = tokens.map(forma)
    const candidatos = items.filter((it) => {
        const e = forma(etiqueta(it))
        const palabras = e.split(' ')
        return buscados.every((t) => tokenCoincide(t, palabras, e))
    })
    if (candidatos.length === 0) return { tipo: 'ninguno' }
    if (candidatos.length === 1) return { tipo: 'unico', item: candidatos[0] }

    const buscado = [...buscados].sort().join(' ')
    const exactos = candidatos.filter((it) => [...forma(etiqueta(it)).split(' ')].sort().join(' ') === buscado)
    if (exactos.length === 1) return { tipo: 'unico', item: exactos[0] }
    return { tipo: 'ambiguo', opciones: candidatos.slice(0, maxOpciones) }
}

/**
 * Busca `texto` entre `items` (cada uno con su etiqueta, p. ej. "Juan Pablo Caserli").
 * Todos los tokens del texto tienen que aparecer. Si hay varios, un match exacto de
 * etiqueta (en cualquier orden nombre/apellido) desempata; si no, es ambiguo.
 * Si por escritura no hay nadie, se reintenta por SONIDO (un error de oído no debe dejar al paciente "inexistente").
 */
export function resolverPorNombre<T>(items: T[], texto: string, etiqueta: (t: T) => string, maxOpciones = 5): Resolucion<T> {
    const tokens = tokensDeNombre(texto)
    if (tokens.length === 0) return { tipo: 'ninguno' }

    const porTexto = elegir(items, tokens, etiqueta, norm, maxOpciones)
    return porTexto.tipo !== 'ninguno' ? porTexto : elegir(items, tokens, etiqueta, claveFonetica, maxOpciones)
}

/** "Hay dos Juan Pablo: Caserli y Casermeiro. ¿Cuál?" */
export function preguntaAmbiguedad(que: string, etiquetas: string[]): string {
    const lista = etiquetas.length > 1 ? `${etiquetas.slice(0, -1).join(', ')} o ${etiquetas[etiquetas.length - 1]}` : etiquetas[0]
    return `Encontré más de ${que}: ${lista}. ¿Cuál es?`
}
