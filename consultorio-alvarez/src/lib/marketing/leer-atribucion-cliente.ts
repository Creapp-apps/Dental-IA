import type { Atribucion } from './atribucion'

// Lee la cookie da_attrib (escrita por CapturaAtribucion). Solo cliente.
// El server la sanitiza igual: acá no se valida nada.
export function leerAtribucionCookie(): Atribucion | undefined {
    try {
        const par = document.cookie.split('; ').find((c) => c.startsWith('da_attrib='))
        if (!par) return undefined
        return JSON.parse(decodeURIComponent(par.slice('da_attrib='.length))) as Atribucion
    } catch {
        return undefined
    }
}
