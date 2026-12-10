import { NextRequest } from 'next/server'
import { construirPaginaTV } from '@/lib/muela/tv-pagina'

export const dynamic = 'force-dynamic'

// GET /tv — página pública de la tele del consultorio (modo TV). Es un route handler (no una página de React) a propósito:
// devuelve HTML mínimo con CSS/JS propios que corren en navegadores de smart TV viejos. No requiere sesión: la tele se
// vincula por QR (ver /api/tv/vinculo). El nonce de la CSP lo reenvía proxy.ts en `x-nonce`.
export async function GET(request: NextRequest) {
    const html = construirPaginaTV({ nonce: request.headers.get('x-nonce') ?? '', version: process.env.VERCEL_GIT_COMMIT_SHA ?? 'dev' })
    return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } })
}
