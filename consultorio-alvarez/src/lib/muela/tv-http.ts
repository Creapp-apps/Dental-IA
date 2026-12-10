// Utilidades HTTP de las rutas /api/tv/* (la tele no usa cookies ni sesión: solo un pase o un secreto de vinculación).
import { NextResponse } from 'next/server'

const SIN_CACHE = { 'Cache-Control': 'no-store' }

export const respuestaTV = (cuerpo: unknown, status = 200): NextResponse => NextResponse.json(cuerpo, { status, headers: SIN_CACHE })

/** Respuesta a un pase rechazado: `{ revocado: true }` (401) o `{ sinAddon: true }` (403); nunca filtra el resto del resultado interno. */
export function respuestaRechazoPase(auth: { ok: false; status: number } & Record<string, unknown>): NextResponse {
    const { ok: _ok, status, ...resto } = auth
    return respuestaTV(resto, status)
}

/** Primera IP de `x-forwarded-for`; si no hay, un valor fijo (el límite de ritmo igual funciona, agrupando lo desconocido). */
export function ipDe(h: { get(n: string): string | null }): string {
    return (h.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'desconocida'
}

/** Cuerpo JSON como objeto, o `null` si no hay o no es un objeto. */
export async function leerCuerpo(request: Request): Promise<Record<string, unknown> | null> {
    const j: unknown = await request.json().catch(() => null)
    return j && typeof j === 'object' && !Array.isArray(j) ? (j as Record<string, unknown>) : null
}
