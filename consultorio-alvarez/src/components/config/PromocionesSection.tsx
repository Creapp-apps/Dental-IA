'use client'

import { useCallback, useEffect, useRef, useState, useTransition } from 'react'
import { createPortal } from 'react-dom'
import { Megaphone, Save, Eye, ImagePlus, Trash, RefreshCw, MessageCircle } from 'lucide-react'
import { GlassButton } from '@/components/ui/glass-button'
import { Input } from '@/components/ui/input'
import { GlassDatePicker } from '@/components/ui/glass-date-picker'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { glassAlert } from '@/components/ui/glass-alert'
import { actualizarTenant } from '@/lib/actions/config'
import { listarLeadsPromo, actualizarEstadoLeadPromo, type LeadPromoFila } from '@/lib/actions/promociones'
import { createClient } from '@/lib/supabase/client'
import { rutaTenant } from '@/lib/storage/rutas'
import { hoyEnAR } from '@/lib/receso/receso-core'
import { promoVigente, rangoPromoTexto } from '@/lib/promociones/promo-core'
import { PromoModal } from '@/components/promociones/PromoModal'

const MAX_IMG_BYTES = 3 * 1024 * 1024

interface PromoTenant {
    id: string
    slug?: string | null
    promo_activa?: boolean | null
    promo_titulo?: string | null
    promo_descripcion?: string | null
    promo_condiciones?: string | null
    promo_desde?: string | null
    promo_hasta?: string | null
    promo_imagen_url?: string | null
    promo_cta_texto?: string | null
}

type EstadoLead = LeadPromoFila['estado']

function fechaCorta(iso: string): string {
    try {
        return new Intl.DateTimeFormat('es-AR', {
            timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
        }).format(new Date(iso))
    } catch {
        return ''
    }
}

export function PromocionesSection({ tenant, slug }: { tenant: PromoTenant; slug: string }) {
    const [isPending, startTransition] = useTransition()
    const [activa, setActiva] = useState(tenant.promo_activa === true)
    const [titulo, setTitulo] = useState(tenant.promo_titulo ?? '')
    const [descripcion, setDescripcion] = useState(tenant.promo_descripcion ?? '')
    const [condiciones, setCondiciones] = useState(tenant.promo_condiciones ?? '')
    const [desde, setDesde] = useState(tenant.promo_desde ?? '')
    const [hasta, setHasta] = useState(tenant.promo_hasta ?? '')
    const [imagenUrl, setImagenUrl] = useState(tenant.promo_imagen_url ?? '')
    const [cta, setCta] = useState(tenant.promo_cta_texto ?? '')
    const [subiendo, setSubiendo] = useState(false)
    const [preview, setPreview] = useState(false)
    const [leads, setLeads] = useState<LeadPromoFila[]>([])
    const [cargandoLeads, setCargandoLeads] = useState(false)
    const fileRef = useRef<HTMLInputElement>(null)

    const cargarLeads = useCallback(async () => {
        setCargandoLeads(true)
        try { setLeads(await listarLeadsPromo()) } finally { setCargandoLeads(false) }
    }, [])
    useEffect(() => { void cargarLeads() }, [cargarLeads])

    // Bloquea el scroll del fondo mientras la vista previa está abierta.
    useEffect(() => {
        if (!preview) return
        const prev = document.body.style.overflow
        document.body.style.overflow = 'hidden'
        return () => { document.body.style.overflow = prev }
    }, [preview])

    const hoy = hoyEnAR()
    const guardadaVigente = promoVigente({ activa: tenant.promo_activa, desde: tenant.promo_desde, hasta: tenant.promo_hasta }, hoy)
    const estado = !activa
        ? 'Desactivada: el sitio no muestra ninguna promo'
        : !desde || !hasta
            ? 'Faltan las fechas: sin "desde" y "hasta" la promo no se muestra'
            : hoy < desde
                ? `Programada: empieza el ${desde.split('-').reverse().slice(0, 2).join('/')}`
                : hoy > hasta
                    ? 'Vencida: ya pasó la fecha "hasta"'
                    : guardadaVigente
                        ? 'Activa ahora: se muestra a quienes entran al sitio'
                        : 'Activa con los cambios actuales: guardá para publicarla'

    async function subirImagen(file: File) {
        if (!file.type.startsWith('image/')) {
            glassAlert.error({ title: 'Archivo inválido', description: 'Elegí una imagen (JPG, PNG o WebP).' })
            return
        }
        if (file.size > MAX_IMG_BYTES) {
            glassAlert.error({ title: 'Imagen muy pesada', description: 'El máximo es 3 MB. Probá comprimirla o reducir su tamaño.' })
            return
        }
        setSubiendo(true)
        try {
            const supabase = createClient()
            const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '')
            const ruta = rutaTenant(tenant.id, 'promos', `${Date.now()}.${ext || 'jpg'}`)
            const { error } = await supabase.storage.from('tenant_assets').upload(ruta, file, { upsert: true, contentType: file.type })
            if (error) throw error
            const { data } = supabase.storage.from('tenant_assets').getPublicUrl(ruta)
            setImagenUrl(data.publicUrl)
        } catch (e: any) {
            glassAlert.error({ title: 'No se pudo subir la imagen', description: e?.message ?? 'Probá de nuevo.' })
        } finally {
            setSubiendo(false)
            if (fileRef.current) fileRef.current.value = ''
        }
    }

    function validar(): string | null {
        if (activa && !titulo.trim()) return 'Poné un título para la promo.'
        if (activa && (!desde || !hasta)) return 'Completá las fechas "desde" y "hasta" para activar la promo.'
        if (!!desde !== !!hasta) return 'Completá las dos fechas (desde y hasta) o dejá ambas vacías.'
        if (desde && hasta && hasta < desde) return 'La fecha "hasta" no puede ser anterior a la fecha "desde".'
        return null
    }

    function guardar() {
        const err = validar()
        if (err) {
            glassAlert.error({ title: 'Revisá la promo', description: err })
            return
        }
        startTransition(async () => {
            const r = await actualizarTenant({
                promo_activa: activa,
                promo_titulo: titulo.trim() || null,
                promo_descripcion: descripcion.trim() || null,
                promo_condiciones: condiciones.trim() || null,
                promo_desde: desde || null,
                promo_hasta: hasta || null,
                promo_imagen_url: imagenUrl || null,
                promo_cta_texto: cta.trim() || null,
            })
            if (r.error) {
                glassAlert.error({ title: 'Error', description: r.error })
                return
            }
            glassAlert.success({ title: 'Promoción guardada' })
        })
    }

    async function cambiarEstado(id: string, nuevo: EstadoLead) {
        const antes = leads
        setLeads(ls => ls.map(l => (l.id === id ? { ...l, estado: nuevo } : l)))
        const r = await actualizarEstadoLeadPromo(id, nuevo)
        if (r.error) {
            setLeads(antes)
            glassAlert.error({ title: 'No se pudo actualizar', description: r.error })
        }
    }

    const puedeVerPrevia = titulo.trim().length > 0 && !!desde && !!hasta

    return (
        <div className="space-y-6">
            <div className="glass rounded-2xl shadow-glass border border-border/60 p-6 space-y-5">
                <div className="flex items-center gap-3.5 border-b border-border/40 pb-5">
                    <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20 shrink-0">
                        <Megaphone className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                        <h2 className="text-lg font-semibold text-foreground">Promoción del sitio web</h2>
                        <p className="text-xs text-muted-foreground mt-0.5">
                            Al entrar a tu web se abre un anuncio con la promo vigente, con formulario para dejar nombre y teléfono
                        </p>
                    </div>
                </div>

                <label className="flex items-center justify-between gap-4 rounded-xl border border-border/60 p-4 cursor-pointer">
                    <div>
                        <p className="text-sm font-semibold text-foreground">Mostrar la promoción en el sitio</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{estado}</p>
                    </div>
                    <input
                        type="checkbox" checked={activa} onChange={e => setActiva(e.target.checked)}
                        className="h-5 w-5 accent-primary shrink-0" aria-label="Activar promoción"
                    />
                </label>

                <div className="space-y-1.5">
                    <Label htmlFor="promo-titulo" className="text-xs font-medium">Título</Label>
                    <Input id="promo-titulo" value={titulo} maxLength={80} placeholder="Blanqueamiento dental en 6 cuotas sin interés" onChange={e => setTitulo(e.target.value)} />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                        <Label className="text-xs font-medium">Vigente desde</Label>
                        <GlassDatePicker fecha={desde} onChange={setDesde} placeholder="Elegí la fecha" />
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-xs font-medium">Vigente hasta (inclusive)</Label>
                        <GlassDatePicker fecha={hasta} onChange={setHasta} placeholder="Elegí la fecha" />
                    </div>
                </div>

                <div className="space-y-1.5">
                    <Label htmlFor="promo-desc" className="text-xs font-medium">Descripción</Label>
                    <Textarea id="promo-desc" value={descripcion} rows={3} maxLength={400} placeholder="Qué incluye la promo y por qué aprovecharla." onChange={e => setDescripcion(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                    <Label htmlFor="promo-cond" className="text-xs font-medium">Condiciones (letra chica)</Label>
                    <Textarea id="promo-cond" value={condiciones} rows={2} maxLength={400} placeholder="Ej: Tarjetas de crédito bancarias. Sujeto a aprobación. Promoción válida hasta el 31/12." onChange={e => setCondiciones(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                    <Label htmlFor="promo-cta" className="text-xs font-medium">Texto del botón</Label>
                    <Input id="promo-cta" value={cta} maxLength={40} placeholder="Quiero la promo" onChange={e => setCta(e.target.value)} />
                </div>

                <div className="space-y-2">
                    <Label className="text-xs font-medium">Imagen (opcional, máx. 3 MB)</Label>
                    {imagenUrl ? (
                        <div className="flex items-center gap-4">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={imagenUrl} alt="Imagen de la promoción" className="h-24 w-40 rounded-xl object-cover border border-border/60" />
                            <GlassButton variant="outline" onClick={() => setImagenUrl('')}><Trash className="h-4 w-4 mr-2" />Quitar imagen</GlassButton>
                        </div>
                    ) : (
                        <GlassButton variant="outline" onClick={() => fileRef.current?.click()} loading={subiendo}>
                            <ImagePlus className="h-4 w-4 mr-2" />Subir imagen
                        </GlassButton>
                    )}
                    <input
                        ref={fileRef} type="file" accept="image/*" className="hidden"
                        onChange={e => { const f = e.target.files?.[0]; if (f) void subirImagen(f) }}
                    />
                    <p className="text-[11px] text-muted-foreground">Recomendado: horizontal, proporción 16:10. Sin imagen, el anuncio muestra una franja de color.</p>
                </div>

                <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-border/40">
                    <GlassButton variant="outline" onClick={() => setPreview(true)} disabled={!puedeVerPrevia}>
                        <Eye className="h-4 w-4 mr-2" />Vista previa
                    </GlassButton>
                    <GlassButton onClick={guardar} loading={isPending}><Save className="h-4 w-4 mr-2" />Guardar promoción</GlassButton>
                </div>
            </div>

            <div className="glass rounded-2xl shadow-glass border border-border/60 p-6 space-y-4">
                <div className="flex items-center justify-between gap-3">
                    <div>
                        <h3 className="text-base font-semibold text-foreground">Leads de la promo</h3>
                        <p className="text-xs text-muted-foreground mt-0.5">Personas que dejaron sus datos en el anuncio (últimos 30)</p>
                    </div>
                    <GlassButton variant="outline" onClick={() => void cargarLeads()} loading={cargandoLeads}>
                        <RefreshCw className="h-4 w-4 mr-2" />Actualizar
                    </GlassButton>
                </div>

                {leads.length === 0 ? (
                    <p className="text-sm text-muted-foreground py-4 text-center">Todavía no hay leads.</p>
                ) : (
                    <ul className="divide-y divide-border/40">
                        {leads.map(l => (
                            <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                                <div className="min-w-0">
                                    <p className="text-sm font-semibold text-foreground truncate">{l.nombre}</p>
                                    <p className="text-xs text-muted-foreground">
                                        {l.telefono} · {fechaCorta(l.created_at)}{l.utm_campaign ? ` · ${l.utm_campaign}` : ''}
                                    </p>
                                </div>
                                <div className="flex items-center gap-2">
                                    <select
                                        value={l.estado}
                                        onChange={e => void cambiarEstado(l.id, e.target.value as EstadoLead)}
                                        className="rounded-lg border border-border/60 bg-background px-2 py-1.5 text-xs"
                                        aria-label={`Estado del lead ${l.nombre}`}
                                    >
                                        <option value="nuevo">Nuevo</option>
                                        <option value="contactado">Contactado</option>
                                        <option value="descartado">Descartado</option>
                                    </select>
                                    <a
                                        href={`https://wa.me/${l.telefono}`} target="_blank" rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors"
                                    >
                                        <MessageCircle className="h-3.5 w-3.5" />WhatsApp
                                    </a>
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            {preview && typeof document !== 'undefined' && createPortal(
                <div className="fixed inset-0 z-[100] overflow-hidden" role="dialog" aria-label="Vista previa de la promoción">
                    <PromoModal
                        preview
                        slug={slug}
                        titulo={titulo.trim()}
                        descripcion={descripcion.trim() || null}
                        condiciones={condiciones.trim() || null}
                        desde={desde}
                        hasta={hasta}
                        imagenUrl={imagenUrl || null}
                        ctaTexto={cta.trim() || null}
                        onClose={() => setPreview(false)}
                    />
                </div>,
                document.body
            )}
            {/* Aviso accesible del rango, útil para lectores de pantalla en la vista previa */}
            <span className="sr-only">{rangoPromoTexto(desde, hasta)}</span>
        </div>
    )
}
