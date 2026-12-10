// Núcleo puro del modo TV de Muela: constantes, códigos de vinculación, hashes y helpers de presentación.
// Diseño: docs/superpowers/specs/2026-12-10-muela-modo-tv-design.md
// Sin dependencias de Next ni de la base: se usa desde el servidor (rutas, vinculación) y desde la administración.
import { createHash, randomBytes, randomInt } from 'node:crypto'

/** Alfabeto del código de vinculación: sin 0, O, 1, I ni L (se confunden al leerlos en una tele). 31 símbolos. */
export const ALFABETO_CODIGO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const LARGO_CODIGO = 8

export const VINCULO_TTL_MS = 600_000
export const LIMITE_VINCULOS_POR_IP_HORA = 10
export const LIMITE_PENDIENTES = 200
/** Una ficha solo se entrega si Muela la abrió hace menos que esto. */
export const VENTANA_FICHA_MS = 300_000
export const ESPERA_MAX_MS = 20_000
export const INTERVALO_CONSULTA_MS = 1_000
/** Al reconectar, la tele ignora eventos más viejos que esto (un "escuchando" de hace una hora no tiene sentido). */
export const EDAD_MAX_EVENTO_MS = 120_000
export const RETENCION_TV_DIAS = 1

export interface ConsultorioTV {
    nombre: string
    logoUrl: string | null
    color: string | null
}

/** `azar(n)` devuelve un entero en [0, n). Inyectable para tests. */
export function generarCodigo(azar: (n: number) => number = (n) => randomInt(n)): string {
    let c = ''
    for (let i = 0; i < LARGO_CODIGO; i++) c += ALFABETO_CODIGO[azar(ALFABETO_CODIGO.length)]
    return c
}

export function formatearCodigo(codigo: string): string {
    return `${codigo.slice(0, 4)} ${codigo.slice(4)}`
}

/** Mayúsculas, sin espacios ni guiones. `null` si no son exactamente 8 símbolos del alfabeto (p. ej. una O en vez de un 0). */
export function normalizarCodigo(entrada: string): string | null {
    const limpio = String(entrada ?? '').toUpperCase().replace(/[\s-]+/g, '')
    if (limpio.length !== LARGO_CODIGO) return null
    for (const ch of limpio) if (!ALFABETO_CODIGO.includes(ch)) return null
    return limpio
}

export const generarSecreto = (): string => randomBytes(16).toString('base64url')
export const generarPase = (): string => randomBytes(32).toString('base64url')

export const hashToken = (valor: string): string => createHash('sha256').update(valor).digest('hex')
/** Hash de la IP: sirve para limitar el ritmo sin guardar la IP en claro. */
export const hashIp = (ip: string): string => createHash('sha256').update(`muela-tv:${ip}`).digest('hex')

const HOST_VALIDO = /^[a-z0-9.-]+(:\d{1,5})?$/

/** Origen (`https://host`) con el que se abrió `/tv`. Un host raro cae a localhost: nunca se refleja texto arbitrario. */
export function origenDe(h: { get(n: string): string | null }): string {
    const crudo = (h.get('x-forwarded-host') ?? h.get('host') ?? '').split(',')[0].trim().toLowerCase()
    const host = HOST_VALIDO.test(crudo) ? crudo : 'localhost'
    return `${host.startsWith('localhost') ? 'http' : 'https'}://${host}`
}

export const urlVincular = (origen: string, codigo: string): string => `${origen}/muela/vincular?c=${codigo}`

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
