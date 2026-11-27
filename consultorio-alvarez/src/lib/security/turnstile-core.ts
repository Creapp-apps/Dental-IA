// Lógica pura de Cloudflare Turnstile (finding #6 de la auditoría 2026-11-25).
// Sin IO: testeable. El fetch real vive en turnstile.ts.

export const TURNSTILE_SITEVERIFY_URL =
    'https://challenges.cloudflare.com/turnstile/v0/siteverify'

/**
 * ¿Está configurado Turnstile? Sin secret el captcha está DESHABILITADO
 * (fail-open): la protección recién se activa cuando se setea TURNSTILE_SECRET_KEY.
 */
export function turnstileHabilitado(secret: string | undefined | null): boolean {
    return typeof secret === 'string' && secret.trim().length > 0
}

/** Interpreta la respuesta de siteverify: true sólo si Cloudflare confirmó success. */
export function interpretarSiteverify(
    resp: { success?: boolean } | null | undefined
): boolean {
    return resp?.success === true
}
