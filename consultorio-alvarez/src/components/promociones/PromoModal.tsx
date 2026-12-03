'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { X, Sparkles, CheckCircle2, CalendarCheck } from 'lucide-react'
import { crearLeadPromo } from '@/lib/actions/promociones'
import { claveSesionPromo, rangoPromoTexto } from '@/lib/promociones/promo-core'
import { leerAtribucionCookie } from '@/lib/marketing/leer-atribucion-cliente'
import { pushEvento } from '@/lib/marketing/eventos'

export interface PromoModalProps {
    slug: string
    titulo: string
    descripcion?: string | null
    condiciones?: string | null
    desde: string
    hasta: string
    imagenUrl?: string | null
    ctaTexto?: string | null
    /** Vista previa del admin: se abre sola, sin sessionStorage ni envíos reales. */
    preview?: boolean
    onClose?: () => void
}

const DEMORA_MS = 1500
/** Relación ancho/alto a partir de la cual la imagen se muestra arriba (apaisada) en vez de al costado. */
const RATIO_LADO_MAX = 1.15

/** Carga y decodifica la imagen; devuelve su relación ancho/alto (o null si falla / tarda de más). */
function cargarImagen(url: string): Promise<number | null> {
    return new Promise(resolve => {
        const img = new Image()
        const fin = () => resolve(img.naturalWidth > 0 ? img.naturalWidth / img.naturalHeight : null)
        img.src = url
        if (typeof img.decode === 'function') img.decode().then(fin, fin)
        else { img.onload = fin; img.onerror = fin }
        setTimeout(fin, 4000) // tope: nunca bloquear el modal por una imagen lenta
    })
}
const ACENTO = 'var(--landing-primary, #0d9488)'

/**
 * Modal de bienvenida de la promo activa. En la web pública:
 *  - sólo en la home (`/`), una vez por sesión por promo, con 1,5 s de demora;
 *  - se cierra con la X, el fondo o Escape;
 *  - al enviar el formulario dispara el evento `solicitud_promo` (GTM → Google Ads).
 */
export function PromoModal(props: PromoModalProps) {
    const { slug, titulo, descripcion, condiciones, desde, hasta, imagenUrl, ctaTexto, preview, onClose } = props
    const pathname = usePathname()
    const [abierto, setAbierto] = useState(!!preview)
    const [nombre, setNombre] = useState('')
    const [telefono, setTelefono] = useState('')
    const [web, setWeb] = useState('') // honeypot
    const [enviando, setEnviando] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [enviado, setEnviado] = useState(false)
    const [ratio, setRatio] = useState<number | null>(null)
    const dialogRef = useRef<HTMLDivElement>(null)

    const enHome = preview || pathname === '/'

    // Aparición: demora corta + una sola vez por sesión (y por promo).
    // La imagen se pre-carga y decodifica ANTES de abrir: así el modal entra con todo
    // listo y la animación no compite con la decodificación (causa del "trabado").
    useEffect(() => {
        if (preview || !enHome) return
        let cancelado = false
        let clave = ''
        try {
            clave = claveSesionPromo(titulo, desde, hasta)
            if (sessionStorage.getItem(clave)) return
        } catch {
            // sessionStorage no disponible: se muestra igual, una vez por carga.
        }

        const imagenLista: Promise<void> = imagenUrl
            ? cargarImagen(imagenUrl).then(r => { if (!cancelado) setRatio(r) })
            : Promise.resolve()
        const demora = new Promise<void>(resolve => setTimeout(resolve, DEMORA_MS))

        Promise.all([imagenLista, demora]).then(() => {
            if (cancelado) return
            // Un frame de respiro: que el navegador termine el trabajo pendiente antes de animar.
            requestAnimationFrame(() => {
                if (cancelado) return
                setAbierto(true)
                try { if (clave) sessionStorage.setItem(clave, '1') } catch { /* storage bloqueado */ }
            })
        })
        return () => { cancelado = true }
    }, [preview, enHome, titulo, desde, hasta, imagenUrl])

    // Vista previa del admin: no pasa por la precarga de arriba, así que mide la imagen acá.
    useEffect(() => {
        if (!preview || !imagenUrl) return
        let cancelado = false
        cargarImagen(imagenUrl).then(r => { if (!cancelado) setRatio(r) })
        return () => { cancelado = true }
    }, [preview, imagenUrl])

    function cerrar() {
        setAbierto(false)
        onClose?.()
    }

    // Escape + scroll del fondo bloqueado + foco al diálogo mientras está abierto.
    useEffect(() => {
        if (!abierto) return
        // El scroll del viewport lo maneja <html> (tiene overflow-x:hidden). Se traba ahí y con
        // scrollbar-gutter:stable la barra conserva su espacio: el layout no se mueve ni un px.
        const root = document.documentElement
        const prev = root.style.overflow
        const prevGutter = root.style.scrollbarGutter
        root.style.scrollbarGutter = 'stable'
        root.style.overflow = 'hidden'
        if (!preview) root.classList.add('promo-abierto') // congela blur y pulsos de la página de atrás
        dialogRef.current?.focus({ preventScroll: true })
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrar() }
        window.addEventListener('keydown', onKey)
        return () => {
            root.style.overflow = prev
            root.style.scrollbarGutter = prevGutter
            root.classList.remove('promo-abierto')
            window.removeEventListener('keydown', onKey)
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [abierto])

    async function enviar(e: React.FormEvent) {
        e.preventDefault()
        if (enviando) return
        setError(null)
        if (preview) { setEnviado(true); return }
        setEnviando(true)
        try {
            const r = await crearLeadPromo({
                tenantSlug: slug,
                nombre,
                telefono,
                web,
                atribucion: leerAtribucionCookie(),
                landingUrl: window.location.href,
            })
            if (!r.ok) { setError(r.error); return }
            pushEvento('solicitud_promo', { tenant: slug, promo: titulo })
            setEnviado(true)
        } catch {
            setError('No pudimos enviar tu solicitud. Probá de nuevo en un momento.')
        } finally {
            setEnviando(false)
        }
    }

    if (!abierto || !enHome) return null

    const rango = rangoPromoTexto(desde, hasta)
    // Con imagen vertical o cuadrada y pantalla ancha: foto a la izquierda, texto a la derecha.
    // La altura del modal sale del ancho disponible y de la proporción de la foto, así la
    // imagen se ve entera (sin recorte) y no sobra espacio en blanco. Apaisada: arriba, entera.
    const conImagen = !!imagenUrl && ratio !== null
    const lado = conImagen && (ratio as number) < RATIO_LADO_MAX
    const cardClase = lado
        ? 'w-full max-w-md max-h-[92dvh] overflow-y-auto md:flex md:w-auto md:max-w-none md:max-h-none md:overflow-hidden promo-card-lado'
        : `w-full ${conImagen && (ratio as number) >= 1.6 ? 'max-w-xl' : 'max-w-md'} max-h-[92dvh] overflow-y-auto`

    return (
        <div
            className={`${preview ? 'absolute' : 'fixed'} inset-0 z-[95] flex items-center justify-center p-4`}
            role="presentation"
        >
            <div className="promo-backdrop absolute inset-0 bg-slate-900/70" onClick={cerrar} aria-hidden="true" />
            <div
                ref={dialogRef}
                tabIndex={-1}
                role="dialog"
                aria-modal="true"
                aria-label={`Promoción: ${titulo}`}
                className={`promo-card relative rounded-3xl bg-white text-slate-900 shadow-2xl outline-none ${cardClase}`}
                style={lado ? ({ '--r': ratio } as React.CSSProperties) : undefined}
            >
                <button
                    type="button"
                    onClick={cerrar}
                    aria-label="Cerrar promoción"
                    className="absolute top-3 right-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur hover:bg-black/60 transition-colors"
                >
                    <X className="h-5 w-5" />
                </button>

                {/* Cabecera: imagen entera (sin recorte) o franja de color */}
                {conImagen ? (
                    <div className={lado ? 'promo-img-lado' : ''}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                            src={imagenUrl as string}
                            alt=""
                            className={`block w-full h-auto ${lado ? 'md:h-full md:object-cover' : ''}`}
                            loading="eager"
                            decoding="async"
                        />
                    </div>
                ) : (
                    <div className="w-full h-28" style={{ background: `linear-gradient(135deg, ${ACENTO}, #0b1525)` }} />
                )}

                <div className={`p-6 space-y-4 ${lado ? 'md:w-[380px] md:shrink-0 md:overflow-y-auto md:flex md:flex-col md:justify-center md:space-y-0 md:gap-4' : ''}`}>
                    <div className="flex flex-wrap items-center gap-2">
                        <span
                            className="promo-chip inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-white shadow-lg"
                            style={{ background: ACENTO }}
                        >
                            <Sparkles className="h-3.5 w-3.5" />Promo activa
                        </span>
                        {rango && (
                            <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold text-slate-700">
                                {rango}
                            </span>
                        )}
                    </div>
                    <h2 className="text-2xl font-extrabold leading-tight tracking-tight">{titulo}</h2>
                    {descripcion && <p className="text-sm text-slate-600 whitespace-pre-line">{descripcion}</p>}

                    {enviado ? (
                        <div className="space-y-4 text-center py-2" role="status">
                            <CheckCircle2 className="mx-auto h-12 w-12" style={{ color: ACENTO }} />
                            <p className="text-base font-semibold">¡Listo! Recibimos tu solicitud.</p>
                            <p className="text-sm text-slate-600">Te escribimos por WhatsApp para darte todos los detalles de la promo.</p>
                            <button type="button" onClick={cerrar} className="w-full rounded-xl border border-slate-200 py-3 text-sm font-semibold hover:bg-slate-50 transition-colors">
                                Seguir en el sitio
                            </button>
                        </div>
                    ) : (
                        <form onSubmit={enviar} className="space-y-3" noValidate>
                            <div className="space-y-1">
                                <label htmlFor="promo-nombre" className="text-xs font-semibold text-slate-700">Nombre</label>
                                <input
                                    id="promo-nombre" name="nombre" autoComplete="name" required maxLength={80}
                                    value={nombre} onChange={e => setNombre(e.target.value)}
                                    className="w-full rounded-xl border border-slate-300 px-4 py-3 text-base outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200"
                                    placeholder="Tu nombre"
                                />
                            </div>
                            <div className="space-y-1">
                                <label htmlFor="promo-tel" className="text-xs font-semibold text-slate-700">Teléfono / WhatsApp</label>
                                <input
                                    id="promo-tel" name="telefono" type="tel" inputMode="tel" autoComplete="tel" required maxLength={20}
                                    value={telefono} onChange={e => setTelefono(e.target.value)}
                                    className="w-full rounded-xl border border-slate-300 px-4 py-3 text-base outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200"
                                    placeholder="Ej: 341 555 1234"
                                />
                            </div>
                            {/* Honeypot: invisible para personas, los bots lo completan. */}
                            <div className="absolute -left-[9999px]" aria-hidden="true">
                                <label htmlFor="promo-web">No completar</label>
                                <input id="promo-web" name="web" tabIndex={-1} autoComplete="off" value={web} onChange={e => setWeb(e.target.value)} />
                            </div>

                            {error && <p role="alert" className="text-sm font-medium text-red-600">{error}</p>}

                            <button
                                type="submit" disabled={enviando}
                                className="w-full rounded-xl py-3.5 text-base font-bold text-white shadow-lg transition-opacity disabled:opacity-60"
                                style={{ background: ACENTO }}
                            >
                                {enviando ? 'Enviando…' : (ctaTexto?.trim() || 'Quiero la promo')}
                            </button>
                            <a
                                href="/reservar"
                                className="flex items-center justify-center gap-2 text-sm font-semibold text-slate-600 hover:text-slate-900 transition-colors py-1"
                            >
                                <CalendarCheck className="h-4 w-4" />Prefiero reservar un turno
                            </a>
                        </form>
                    )}

                    {condiciones && (
                        <p className="border-t border-slate-100 pt-3 text-[11px] leading-snug text-slate-500 whitespace-pre-line">{condiciones}</p>
                    )}
                </div>
            </div>
        </div>
    )
}
