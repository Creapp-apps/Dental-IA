// "Sí / no" dichos de viva voz o escritos, para confirmar o descartar la propuesta pendiente.
// Solo cuenta si el mensaje ENTERO es una confirmación corta: "sí, agendalo" sí; "sí, y además
// cancelá a Pérez" no (eso es otro pedido y NO debe confirmar nada).
import { norm } from './resolucion-core'

const SI = new Set(['si', 'dale', 'ok', 'okey', 'okay', 'confirmo', 'confirma', 'confirmalo', 'confirmar', 'listo', 'perfecto', 'adelante', 'hacelo', 'agendalo', 'anotalo', 'de_una', 'claro', 'correcto', 'exacto', 'vale', 'aja'])
const NO = new Set(['no', 'cancela', 'cancelalo', 'cancelar', 'dejalo', 'olvidalo', 'mejor_no', 'no_gracias', 'para', 'pará', 'anula', 'anulalo', 'descartalo'])
const RELLENO = new Set(['muela', 'por', 'favor', 'gracias', 'si', 'dale', 'muchas', 'hola', 'porfa', 'que', 'se', 'lo', 'asi', 'esta', 'bien', 'esta_bien', 'eso', 'y'])

// Frases de varias palabras ("de una", "mejor no") se tratan como un solo token.
const FRASES = ['de una', 'mejor no', 'no gracias', 'esta bien']

export function interpretarConfirmacion(texto: string): 'si' | 'no' | null {
    let t = norm(texto)
    if (!t) return null
    for (const f of FRASES) t = t.replace(new RegExp(`\\b${f}\\b`, 'g'), f.replace(' ', '_'))
    const palabras = t.split(' ')
    if (palabras.length > 5) return null

    const contiene = (set: Set<string>) => palabras.some((p) => set.has(p))
    const quiereSi = contiene(SI) && !(palabras[0] === 'no' && !t.startsWith('no se'))
    const quiereNo = contiene(NO)

    // Todas las palabras tienen que ser confirmación/negación o relleno: nada de pedidos nuevos.
    const resto = palabras.filter((p) => !SI.has(p) && !NO.has(p) && !RELLENO.has(p))
    if (resto.length > 0) return null

    if (quiereNo && !quiereSi) return 'no'
    if (quiereSi && !quiereNo) return 'si'
    if (quiereNo && quiereSi) return palabras[0] === 'no' || palabras[0] === 'cancela' ? 'no' : null
    return null
}
