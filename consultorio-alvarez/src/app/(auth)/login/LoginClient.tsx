'use client'

import { useState, useEffect } from 'react'
import dynamic from 'next/dynamic'
import { AlertCircle, Eye, EyeOff, ArrowRight, Loader2 } from 'lucide-react'
import { AnimatePresence } from 'framer-motion'
import { loginAction } from '@/lib/actions/auth'
import { TurnstileWidget } from '@/components/security/TurnstileWidget'
import { hexToHsl } from '@/lib/theme'
import { LoginCinematicLoader } from '@/components/auth/LoginCinematicLoader'

const FloatingLines = dynamic(() => import('@/components/FloatingLines'), { ssr: false })

export default function LoginClient({ 
    errorMsg, 
    tenantNombre, 
    colorPrimary = '#2563eb', 
    logoUrl,
    slug 
}: { 
    errorMsg: string | null
    tenantNombre?: string
    colorPrimary?: string
    logoUrl?: string | null
    slug?: string 
}) {
    const [showPassword, setShowPassword] = useState(false)
    const [status, setStatus] = useState<'idle' | 'verificando' | 'ingresando'>('idle')
    const [localError, setLocalError] = useState<string | null>(null)
    const [email, setEmail] = useState('')
    const [rememberEmail, setRememberEmail] = useState(false)

    // Precarga el email recordado (solo email, nunca la contraseña).
    // La contraseña queda a cargo del gestor cifrado del navegador.
    useEffect(() => {
        try {
            const saved = localStorage.getItem('rememberEmail')
            if (saved) {
                setEmail(saved)
                setRememberEmail(true)
            }
        } catch {
            // localStorage inaccesible (modo privado / bloqueado): ignorar.
        }
    }, [])
    // Marca del consultorio del usuario, que se conoce recién al autenticar:
    // en dentalia.com.ar el formulario no sabe de qué clínica es quien entra.
    const [marcaUsuario, setMarcaUsuario] = useState<{
        nombre?: string
        slug?: string
        logo_url?: string | null
        color_primario?: string | null
    } | null>(null)

    // Alvarez y el dominio de la plataforma muestran la marca Dental-IA en el
    // encabezado; el resto de los consultorios, la suya. No confundir con el
    // logo del loader, que ahora sale del consultorio del usuario.
    const usaMarcaPlataforma = !slug || slug === 'alvarez'
    const { h, r, g, b } = hexToHsl(colorPrimary)

    const activeError = localError || (errorMsg?.includes('Invalid login credentials')
        ? 'Email o contraseña incorrectos.'
        : errorMsg ?? null)

    // Paleta armónica dinámica para las líneas fluidas de fondo (FloatingLines)
    const linesGradient = [
        `hsl(${h}, 35%, 8%)`,
        `hsl(${h}, 60%, 22%)`,
        colorPrimary,
        `hsl(${h}, 85%, 55%)`,
        `hsl(${h}, 90%, 80%)`,
        '#ffffff',
    ]

    // Diferencia de tono respecto al azul nativo del icono (#2563eb -> hue 221°)
    const hueDelta = (h - 221) % 360

    // El login es una superficie oscura: usamos el logo de marca en versión
    // clara/transparente (flota, sin recuadro). Para Dentalva es el isotipo
    // blanco de /LOGO-ALVAREZ.png (mismo asset que el loader cinematográfico).
    // `config.logo_url`/`tenant.logo_url` apuntan al tile navy (favicon/PWA),
    // que sobre fondo oscuro se veía como caja; por eso no lo usamos acá.
    const loginLogoSrc = slug === 'alvarez'
        ? '/LOGO-ALVAREZ.png'
        : (logoUrl || '/LOGO-DENTAL.png')
    const loginLogoIsBrand = slug === 'alvarez' || !!logoUrl

    return (
        <div 
            className="relative min-h-screen flex items-center justify-center overflow-hidden transition-colors duration-500"
            style={{
                backgroundColor: `hsl(${h}, 30%, 4%)`
            }}
        >
            <AnimatePresence>
                {status === 'ingresando' && (
                    <LoginCinematicLoader 
                        colorPrimary={marcaUsuario?.color_primario || colorPrimary}
                        logoUrl={marcaUsuario?.logo_url ?? logoUrl}
                        tenantNombre={marcaUsuario?.nombre || tenantNombre}
                        slug={marcaUsuario?.slug || slug}
                        esPlataforma={!slug && !marcaUsuario}
                    />
                )}
            </AnimatePresence>

            {/* Animated background — mixBlendMode "normal" avoids GPU re-compositing on CSS repaints */}
            <div className="absolute inset-0 z-0" style={{ willChange: 'transform' }}>
                <FloatingLines
                    linesGradient={linesGradient}
                    enabledWaves={['top', 'middle', 'bottom']}
                    lineCount={[8, 8, 6]}
                    lineDistance={[8, 6, 8]}
                    topWavePosition={{ x: 10.0, y: 0.5, rotate: -0.4 }}
                    middleWavePosition={{ x: 5.0, y: 0.0, rotate: 0.2 }}
                    bottomWavePosition={{ x: 2.0, y: -0.7, rotate: -1 }}
                    animationSpeed={0.8}
                    interactive={true}
                    bendRadius={4.0}
                    bendStrength={-0.4}
                    parallax={true}
                    parallaxStrength={0.15}
                    mixBlendMode="normal"
                />
            </div>

            {/* Dark brand overlay */}
            <div 
                className="absolute inset-0 z-[1] pointer-events-none" 
                style={{
                    background: `linear-gradient(135deg, hsl(${h}, 30%, 4%, 0.88) 0%, hsl(${h}, 26%, 7%, 0.65) 50%, hsl(${h}, 32%, 11%, 0.78) 100%)`
                }}
            />
            <div 
                className="absolute inset-0 z-[1] pointer-events-none" 
                style={{
                    background: `radial-gradient(ellipse 60% 50% at 50% 50%, rgba(${r}, ${g}, ${b}, 0.12), transparent)`
                }}
            />

            {/* Form container — isolated stacking context */}
            <div className="relative z-10 w-full max-w-md px-6" style={{ isolation: 'isolate' }}>

                {/* Logo & brand */}
                <div className="flex flex-col items-center gap-4 mb-8">
                    <div className="relative group">
                        <div 
                            className="absolute -inset-3 rounded-3xl blur-2xl opacity-40 group-hover:opacity-100 transition-opacity duration-700" 
                            style={{
                                background: `radial-gradient(circle, ${colorPrimary}66 0%, transparent 70%)`
                            }}
                        />
                        <img
                            src={loginLogoSrc}
                            alt={tenantNombre || "Dental-IA"}
                            className="relative h-16 w-auto object-contain transition-all duration-300"
                            style={{
                                filter: loginLogoIsBrand
                                    ? `drop-shadow(0 0 16px ${colorPrimary}40)`
                                    : `hue-rotate(${hueDelta}deg) drop-shadow(0 0 20px ${colorPrimary}66)`
                            }}
                        />
                    </div>
                    <div className="text-center">
                        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                            {usaMarcaPlataforma ? (
                                <>
                                    Dental
                                    <span 
                                        className="bg-clip-text text-transparent"
                                        style={{
                                            backgroundImage: `linear-gradient(to right, ${colorPrimary}, hsl(${h}, 90%, 80%))`
                                        }}
                                    >
                                        -IA
                                    </span>
                                </>
                            ) : (
                                tenantNombre || 'Consultorio Odontológico'
                            )}
                        </h1>
                        <p 
                            className="text-sm mt-1.5 font-medium tracking-wide"
                            style={{ color: `hsl(${h}, 40%, 82%, 0.75)` }}
                        >
                            {usaMarcaPlataforma ? 'Plataforma de gestión odontológica' : 'Panel de Gestión Odontológica'}
                        </p>
                    </div>
                </div>

                {/* Glass card */}
                <div className="relative">
                    <div 
                        className="absolute -inset-px rounded-2xl" 
                        style={{
                            background: `linear-gradient(135deg, ${colorPrimary}40 0%, transparent 50%, ${colorPrimary}20 100%)`
                        }}
                    />
                    <div className="relative rounded-2xl bg-white/[0.04] backdrop-blur-2xl border border-white/10 shadow-2xl shadow-black/50 p-8">

                        <div className="mb-6">
                            <h2 className="text-lg font-semibold text-white">Iniciar sesión</h2>
                            <p 
                                className="text-sm mt-0.5"
                                style={{ color: `hsl(${h}, 30%, 80%, 0.6)` }}
                            >
                                {usaMarcaPlataforma ? 'Ingresá con tus credenciales de acceso' : `Ingresá al panel de ${tenantNombre || 'tu consultorio'}`}
                            </p>
                        </div>

                        {activeError && (
                            <div className="flex items-center gap-2.5 mb-5 rounded-xl bg-red-500/10 text-red-300 px-4 py-3 text-sm border border-red-500/20 animate-in slide-in-from-top-2 duration-300">
                                <AlertCircle className="h-4 w-4 shrink-0" />
                                <span>{activeError}</span>
                            </div>
                        )}

                        <form
                            method="POST"
                            onSubmit={async (e) => {
                                e.preventDefault()
                                if (status !== 'idle') return
                                setStatus('verificando')
                                setLocalError(null)
                                try {
                                    if (rememberEmail) localStorage.setItem('rememberEmail', email)
                                    else localStorage.removeItem('rememberEmail')
                                } catch {
                                    // localStorage inaccesible: no bloquear el login.
                                }
                                const formData = new FormData(e.currentTarget)
                                try {
                                    const result = await loginAction(formData)
                                    if (result?.error) {
                                        setLocalError(
                                            result.error.includes('Invalid login credentials')
                                                ? 'Email o contraseña incorrectos.'
                                                : result.error
                                        )
                                        setStatus('idle')
                                        return
                                    }

                                    if (result?.success && result?.redirectTo) {
                                        const targetUrl = result.redirectTo
                                        if (result.tenant) setMarcaUsuario(result.tenant)
                                        setStatus('ingresando')
                                        setTimeout(() => {
                                            window.location.assign(targetUrl)
                                        }, 1200)
                                        return
                                    }

                                    setStatus('idle')
                                } catch (err: any) {
                                    console.error('Error en login:', err)
                                    setLocalError(err?.message || 'Error de conexión con el servidor. Intente nuevamente.')
                                    setStatus('idle')
                                }
                            }}
                            className="space-y-4"
                        >
            {/* Anular autofill azul nativo del navegador e inyectar estilos de marca */}
            <style>{`
                .login-tenant-input:-webkit-autofill,
                .login-tenant-input:-webkit-autofill:hover, 
                .login-tenant-input:-webkit-autofill:focus, 
                .login-tenant-input:-webkit-autofill:active {
                    -webkit-box-shadow: 0 0 0 1000px hsl(${h}, 22%, 11%) inset !important;
                    -webkit-text-fill-color: #ffffff !important;
                    caret-color: #ffffff !important;
                    transition: background-color 5000s ease-in-out 0s;
                }
            `}</style>

            {/* Email */}
            <div className="space-y-1.5">
                <label
                    htmlFor="email"
                    className="block text-xs font-semibold uppercase tracking-widest transition-colors duration-200"
                    style={{ color: `hsl(${h}, 35%, 75%, 0.6)` }}
                >
                    Email
                </label>
                <input
                    id="email"
                    name="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={status !== 'idle'}
                    placeholder="admin@consultorio.com"
                    autoComplete="email"
                    required
                    className="
                        login-tenant-input w-full px-4 py-3 rounded-xl text-sm text-white placeholder:text-white/25
                        transition-[border-color,background-color,box-shadow] duration-200 outline-none
                        disabled:opacity-60 disabled:cursor-not-allowed
                    "
                    style={{
                        backgroundColor: `hsl(${h}, 22%, 11%, 0.75)`,
                        border: `1px solid hsl(${h}, 25%, 22%, 0.6)`,
                    }}
                    onFocus={(e) => {
                        e.currentTarget.style.borderColor = `${colorPrimary}cc`
                        e.currentTarget.style.boxShadow = `0 0 0 2px ${colorPrimary}40`
                        e.currentTarget.style.backgroundColor = `hsl(${h}, 25%, 14%, 0.95)`
                    }}
                    onBlur={(e) => {
                        e.currentTarget.style.borderColor = `hsl(${h}, 25%, 22%, 0.6)`
                        e.currentTarget.style.boxShadow = 'none'
                        e.currentTarget.style.backgroundColor = `hsl(${h}, 22%, 11%, 0.75)`
                    }}
                />
            </div>

            {/* Password */}
            <div className="space-y-1.5">
                <label
                    htmlFor="password"
                    className="block text-xs font-semibold uppercase tracking-widest transition-colors duration-200"
                    style={{ color: `hsl(${h}, 35%, 75%, 0.6)` }}
                >
                    Contraseña
                </label>
                <div className="relative">
                    <input
                        id="password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        disabled={status !== 'idle'}
                        autoComplete="current-password"
                        placeholder="••••••••"
                        required
                        className="
                            login-tenant-input w-full px-4 py-3 pr-11 rounded-xl text-sm text-white placeholder:text-white/25
                            transition-[border-color,background-color,box-shadow] duration-200 outline-none
                            disabled:opacity-60 disabled:cursor-not-allowed
                        "
                        style={{
                            backgroundColor: `hsl(${h}, 22%, 11%, 0.75)`,
                            border: `1px solid hsl(${h}, 25%, 22%, 0.6)`,
                        }}
                        onFocus={(e) => {
                            e.currentTarget.style.borderColor = `${colorPrimary}cc`
                            e.currentTarget.style.boxShadow = `0 0 0 2px ${colorPrimary}40`
                            e.currentTarget.style.backgroundColor = `hsl(${h}, 25%, 14%, 0.95)`
                        }}
                        onBlur={(e) => {
                            e.currentTarget.style.borderColor = `hsl(${h}, 25%, 22%, 0.6)`
                            e.currentTarget.style.boxShadow = 'none'
                            e.currentTarget.style.backgroundColor = `hsl(${h}, 22%, 11%, 0.75)`
                        }}
                    />
                    <button
                        type="button"
                        tabIndex={-1}
                        disabled={status !== 'idle'}
                        onClick={() => setShowPassword(v => !v)}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 transition-colors duration-200 disabled:opacity-40"
                        style={{ color: `hsl(${h}, 40%, 80%, 0.5)` }}
                        onMouseEnter={(e) => { e.currentTarget.style.color = colorPrimary }}
                        onMouseLeave={(e) => { e.currentTarget.style.color = `hsl(${h}, 40%, 80%, 0.5)` }}
                    >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                </div>
                            </div>

                            {/* Recordar email (solo el email, nunca la contraseña) */}
                            <label
                                htmlFor="rememberEmail"
                                className="flex items-center gap-2.5 cursor-pointer select-none pt-0.5"
                            >
                                <input
                                    id="rememberEmail"
                                    name="rememberEmail"
                                    type="checkbox"
                                    checked={rememberEmail}
                                    disabled={status !== 'idle'}
                                    onChange={(e) => setRememberEmail(e.target.checked)}
                                    className="h-4 w-4 rounded border-white/20 bg-white/[0.04] cursor-pointer disabled:cursor-not-allowed"
                                    style={{ accentColor: colorPrimary }}
                                />
                                <span
                                    className="text-sm"
                                    style={{ color: `hsl(${h}, 30%, 80%, 0.7)` }}
                                >
                                    Recordar mi email
                                </span>
                            </label>

                            {/* Captcha anti-bot (finding #6). Sólo aparece si hay site key;
                                inyecta el hidden input cf-turnstile-response en este form. */}
                            <TurnstileWidget className="pt-1" theme="dark" />

                            {/* Submit */}
                            <div className="pt-2">
                                <button
                                    type="submit"
                                    disabled={status !== 'idle'}
                                    className="group relative w-full py-3.5 px-6 rounded-xl text-sm font-semibold text-white overflow-hidden transition-all duration-200 hover:scale-[1.01] active:scale-[0.99] disabled:opacity-85 disabled:cursor-wait disabled:hover:scale-100"
                                    style={{
                                        boxShadow: `0 10px 25px -5px ${colorPrimary}40`
                                    }}
                                >
                                    <div 
                                        className="absolute inset-0 transition-all duration-300 group-hover:brightness-110" 
                                        style={{
                                            background: `linear-gradient(135deg, ${colorPrimary} 0%, ${colorPrimary}dd 100%)`
                                        }}
                                    />
                                    <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-700" />
                                    <span className="relative flex items-center justify-center gap-2.5">
                                        {status === 'verificando' && (
                                            <>
                                                <Loader2 className="h-4 w-4 animate-spin text-white" />
                                                <span>Verificando credenciales...</span>
                                            </>
                                        )}
                                        {status === 'ingresando' && (
                                            <>
                                                <Loader2 className="h-4 w-4 animate-spin text-white" />
                                                <span>Ingresando al panel...</span>
                                            </>
                                        )}
                                        {status === 'idle' && (
                                            <>
                                                <span>Ingresar al sistema</span>
                                                <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
                                            </>
                                        )}
                                    </span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>

                <p 
                    className="text-center text-xs mt-5 tracking-wide"
                    style={{ color: `hsl(${h}, 30%, 80%, 0.35)` }}
                >
                    🔒 Acceso restringido — solo personal autorizado
                </p>
            </div>

            {/* Decorative orbs in brand color */}
            <div 
                className="pointer-events-none absolute top-1/4 -left-20 w-80 h-80 rounded-full blur-3xl z-[1]" 
                style={{ backgroundColor: colorPrimary, opacity: 0.12 }}
            />
            <div 
                className="pointer-events-none absolute bottom-1/4 -right-20 w-80 h-80 rounded-full blur-3xl z-[1]" 
                style={{ backgroundColor: colorPrimary, opacity: 0.10 }}
            />
        </div>
    )
}
