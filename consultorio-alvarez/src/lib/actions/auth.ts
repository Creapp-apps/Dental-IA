'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { esEmailSuperadmin } from '@/lib/auth/superadmins'
import {
    normalizarEmail,
    superaUmbralLogin,
    LOGIN_MAX_FALLOS_EMAIL,
    LOGIN_MAX_FALLOS_IP,
    LOGIN_VENTANA_MS,
} from '@/lib/auth/login-rate-core'
import { verificarTurnstile } from '@/lib/security/turnstile'

/** Primer IP de la cadena x-forwarded-for (Vercel lo setea confiable). null si no se puede leer. */
async function getRequestIp(): Promise<string | null> {
    try {
        const h = await headers()
        const fwd = h.get('x-forwarded-for')
        if (fwd) return fwd.split(',')[0].trim()
        return h.get('x-real-ip')
    } catch {
        return null
    }
}

/**
 * ¿El login está bloqueado por demasiados fallos recientes? Cuenta en la ventana
 * por email e IP. Fail-open: si la consulta falla (p. ej. tabla ausente), NO
 * bloquea — el throttle es defensa en profundidad y no debe tumbar el login.
 */
async function loginBloqueado(emailNorm: string, ip: string | null): Promise<boolean> {
    try {
        const admin = createAdminClient()
        const desde = new Date(Date.now() - LOGIN_VENTANA_MS).toISOString()
        const [{ count: porEmail }, { count: porIp }] = await Promise.all([
            admin
                .from('login_intentos')
                .select('id', { count: 'exact', head: true })
                .eq('email_norm', emailNorm)
                .gte('created_at', desde),
            ip
                ? admin
                      .from('login_intentos')
                      .select('id', { count: 'exact', head: true })
                      .eq('ip', ip)
                      .gte('created_at', desde)
                : Promise.resolve({ count: 0 } as { count: number }),
        ])
        return (
            superaUmbralLogin(porEmail ?? 0, LOGIN_MAX_FALLOS_EMAIL) ||
            superaUmbralLogin(porIp ?? 0, LOGIN_MAX_FALLOS_IP)
        )
    } catch (e) {
        console.error('[login] no se pudo evaluar rate-limit (fail-open):', e)
        return false
    }
}

async function registrarLoginFallido(emailNorm: string, ip: string | null): Promise<void> {
    try {
        await createAdminClient().from('login_intentos').insert({ email_norm: emailNorm, ip })
    } catch (e) {
        console.error('[login] no se pudo registrar intento fallido:', e)
    }
}

async function limpiarIntentosLogin(emailNorm: string): Promise<void> {
    try {
        await createAdminClient().from('login_intentos').delete().eq('email_norm', emailNorm)
    } catch {
        // Best-effort: si falla, las filas caducan solas al salir de la ventana.
    }
}

// ── LOGIN ──────────────────────────────────────────────────────
export interface MarcaTenant {
    nombre: string
    slug: string
    logo_url: string | null
    color_primario: string | null
}

export async function loginAction(formData: FormData): Promise<{
    success?: boolean
    redirectTo?: string
    error?: string
    /** Marca del consultorio del usuario, para la pantalla de ingreso. */
    tenant?: MarcaTenant | null
}> {
    const email = formData.get('email') as string
    const password = formData.get('password') as string

    if (!email || !password) {
        return { error: 'Por favor completá todos los campos requeridos.' }
    }

    const emailNorm = normalizarEmail(email)
    const ip = await getRequestIp()

    // Captcha anti-bot (finding #6). Fail-open: sin TURNSTILE_SECRET_KEY no bloquea.
    const captchaToken = formData.get('cf-turnstile-response') as string | null
    if (!(await verificarTurnstile(captchaToken, ip))) {
        return { error: 'No pudimos verificar que no seas un bot. Recargá la página e intentá de nuevo.' }
    }

    // Throttle/lockout a nivel app (finding #5): freno a password spraying online.
    if (await loginBloqueado(emailNorm, ip)) {
        return { error: 'Demasiados intentos fallidos. Esperá unos minutos e intentá de nuevo.' }
    }

    const supabase = await createClient()

    const { data, error } = await supabase.auth.signInWithPassword({ email, password })

    if (error) {
        // Registra el fallo para el contador y devuelve un mensaje genérico fijo
        // (no se filtra error.message crudo: evita volver el login un oráculo de
        // estado de cuenta —existe / no confirmada / baneada—).
        await registrarLoginFallido(emailNorm, ip)
        console.error('[login] fallo de autenticación:', error.message)
        return { error: 'Email o contraseña incorrectos.' }
    }

    if (!data.user) {
        return { error: 'No se pudo verificar la sesión.' }
    }

    // Login correcto: resetea el contador de fallos de este email.
    await limpiarIntentosLogin(emailNorm)

    // Verificar si el usuario autenticado tiene rol de superadmin o es email propietario
    const userEmail = data.user?.email || email
    const { data: profile } = await supabase
        .from('usuarios')
        .select('rol, tenant_id')
        .eq('id', data.user.id)
        .maybeSingle()

    const isSuperadmin = profile?.rol === 'superadmin' || esEmailSuperadmin(userEmail)

    // La marca que corresponde mostrar mientras se entra sólo se conoce acá:
    // en el dominio de la plataforma el formulario no sabe de qué consultorio
    // es quien está escribiendo su email.
    let tenant: MarcaTenant | null = null
    if (profile?.tenant_id) {
        const { data } = await supabase
            .from('tenants')
            .select('nombre, slug, logo_url, color_primario')
            .eq('id', profile.tenant_id)
            .maybeSingle()
        tenant = (data as MarcaTenant | null) ?? null
    }

    revalidatePath('/', 'layout')

    return {
        success: true,
        redirectTo: isSuperadmin ? '/superadmin' : '/admin',
        tenant
    }
}

// ── LOGOUT ─────────────────────────────────────────────────────
export async function logoutAction() {
    const supabase = await createClient()
    await supabase.auth.signOut()
    revalidatePath('/', 'layout')
    redirect('/login')
}
