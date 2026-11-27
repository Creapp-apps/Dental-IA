import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

/**
 * Proxy (ex-middleware; renombrado en Next 16). Hace dos cosas de seguridad:
 *
 *  1. CSRF defensa-en-profundidad (finding #3): bloquea 403 toda mutación
 *     (POST/PUT/PATCH/DELETE) que el navegador marque `Sec-Fetch-Site: cross-site`
 *     —exactamente el caso CSRF—. Conservador: deja pasar same-origin/same-site/
 *     none/sin-header, así no rompe booking anónimo ni webhooks server-to-server.
 *
 *  2. CSP con nonce (finding #8): en producción emite `script-src` con nonce +
 *     'strict-dynamic' (sin 'unsafe-inline'/'unsafe-eval'), cerrando la vía
 *     principal de XSS por inyección de scripts. El nonce se pasa en `x-nonce`
 *     para que Next lo aplique a sus bundles y los client components lo lean
 *     (NonceProvider) y se lo pongan a GTM/Turnstile. `style-src` mantiene
 *     'unsafe-inline' a propósito: el nonce no cubre atributos `style={{}}` y la
 *     app los usa en todos lados (inyección de estilo = bajo riesgo XSS).
 *     En desarrollo la CSP queda permisiva para no romper HMR/overlay de Next.
 */
const METODOS_MUTANTES = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

const SUPABASE_ORIGIN = (() => {
    try {
        return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || '').origin
    } catch {
        return ''
    }
})()

function construirCsp(nonce: string, isDev: boolean): string {
    const scriptSrc = isDev
        ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
        : `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`

    return [
        "default-src 'self'",
        "base-uri 'self'",
        "object-src 'none'",
        // Anti-clickjacking: sólo el propio sitio y el showcase de CreAPP.
        "frame-ancestors 'self' https://creapp.com.ar https://www.creapp.com.ar http://localhost:5199",
        // Supabase (visor de PDF de la ficha) + iframe del captcha Turnstile.
        `frame-src 'self' blob:${SUPABASE_ORIGIN ? ' ' + SUPABASE_ORIGIN : ''} https://challenges.cloudflare.com`,
        scriptSrc,
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob: https:",
        "font-src 'self' data:",
        "connect-src 'self' https: wss:",
        "media-src 'self' blob: data: https:",
        "worker-src 'self' blob:",
        "child-src 'self' blob:",
        "manifest-src 'self'",
        "form-action 'self' https:",
    ].join('; ')
}

export function proxy(request: NextRequest) {
    // 1. CSRF: cortar mutaciones cross-site.
    if (METODOS_MUTANTES.has(request.method)) {
        if (request.headers.get('sec-fetch-site') === 'cross-site') {
            return new NextResponse('Cross-site request bloqueado.', { status: 403 })
        }
    }

    // 2. CSP con nonce por request.
    const isDev = process.env.NODE_ENV === 'development'
    const nonce = crypto.randomUUID().replace(/-/g, '')
    const csp = construirCsp(nonce, isDev)

    // Reenvía el nonce al render (Next lo aplica a sus scripts; el root layout lo
    // expone por contexto a los client components).
    const requestHeaders = new Headers(request.headers)
    requestHeaders.set('x-nonce', nonce)

    const response = NextResponse.next({ request: { headers: requestHeaders } })
    response.headers.set('Content-Security-Policy', csp)
    return response
}

export const config = {
    // Corre en páginas, no en API ni assets de Next; se saltea prefetches.
    matcher: [
        {
            source: '/((?!api|_next/static|_next/image|favicon.ico).*)',
            missing: [
                { type: 'header', key: 'next-router-prefetch' },
                { type: 'header', key: 'purpose', value: 'prefetch' },
            ],
        },
    ],
}
