import {
    TURNSTILE_SITEVERIFY_URL,
    turnstileHabilitado,
    interpretarSiteverify,
} from './turnstile-core'

// Interruptor maestro del captcha.
const CAPTCHA_ACTIVO = false

/**
 * Verifica un token de Cloudflare Turnstile server-side (finding #6).
 *
 * Política de fallo (defensa en profundidad, no gate de auth):
 *   - Sin secret configurado  → DESHABILITADO: permite (fail-open). La
 *     protección se activa recién al setear TURNSTILE_SECRET_KEY.
 *   - Habilitado y sin token   → BLOQUEA (el usuario no resolvió el captcha).
 *   - Cloudflare no responde / error de red → permite (fail-open): no se bloquea
 *     una reserva legítima por una caída de un tercero.
 *
 * @param token  el `cf-turnstile-response` que envía el widget.
 * @param ip     IP del cliente (opcional, mejora el scoring de Cloudflare).
 */
export async function verificarTurnstile(
    token: string | null | undefined,
    ip?: string | null
): Promise<boolean> {
    // Captcha DESACTIVADO globalmente (2026-12-03): fallaba en curadent.com.ar y
    // arriesgaba bloquear logins/reservas. Para reactivar: poner en true.
    if (!CAPTCHA_ACTIVO) return true
    const secret = process.env.TURNSTILE_SECRET_KEY
    if (!turnstileHabilitado(secret)) return true // captcha apagado
    if (!token) return false // habilitado pero sin resolver

    try {
        const body = new URLSearchParams()
        body.set('secret', secret as string)
        body.set('response', token)
        if (ip) body.set('remoteip', ip)

        const r = await fetch(TURNSTILE_SITEVERIFY_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body,
            cache: 'no-store',
        })
        if (!r.ok) return true // outage de Cloudflare → fail-open
        const data = (await r.json()) as { success?: boolean }
        return interpretarSiteverify(data)
    } catch {
        return true // error de red → fail-open
    }
}
