'use client'

import { useState, useTransition, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Palmtree, Save, Eye, X, Trash } from 'lucide-react'
import { GlassButton } from '@/components/ui/glass-button'
import { Input } from '@/components/ui/input'
import { GlassDatePicker } from '@/components/ui/glass-date-picker'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { glassAlert } from '@/components/ui/glass-alert'
import { actualizarTenant } from '@/lib/actions/config'
import { RecesoScreen } from '@/components/receso/RecesoScreen'

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/

/** YYYY-MM-DD -> DD/MM (sin pasar por Date, evita corrimientos de zona). */
function corto(s: string): string {
    const m = ISO.exec(s)
    return m ? `${m[3]}/${m[2]}` : s
}

function diaSiguiente(s: string): string {
    const m = ISO.exec(s)
    if (!m) return s
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1))
    return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

interface RecesoTenant {
    nombre?: string | null
    logo_url?: string | null
    receso_desde?: string | null
    receso_hasta?: string | null
    receso_titulo?: string | null
    receso_mensaje?: string | null
}

export function RecesoSection({ tenant }: { tenant: RecesoTenant }) {
    const [isPending, startTransition] = useTransition()
    const [desde, setDesde] = useState(tenant.receso_desde ?? '')
    const [hasta, setHasta] = useState(tenant.receso_hasta ?? '')
    const [titulo, setTitulo] = useState(tenant.receso_titulo ?? '')
    const [mensaje, setMensaje] = useState(tenant.receso_mensaje ?? '')
    const [preview, setPreview] = useState(false)

    // Bloquea el scroll del fondo mientras la vista previa está abierta.
    useEffect(() => {
        if (!preview) return
        const prev = document.body.style.overflow
        document.body.style.overflow = 'hidden'
        return () => { document.body.style.overflow = prev }
    }, [preview])

    const estado = desde && hasta
        ? `Cerrado del ${corto(desde)} al ${corto(hasta)} — reabre ${diaSiguiente(hasta)}`
        : 'Sin receso programado'

    function validar(): string | null {
        if (!!desde !== !!hasta) return 'Completá las dos fechas (desde y hasta) o dejá ambas vacías.'
        if (desde && hasta && hasta < desde) return 'La fecha "hasta" no puede ser anterior a la fecha "desde".'
        return null
    }

    function persistir(valores: { desde: string; hasta: string }, okMsg: string, onOk?: () => void) {
        startTransition(async () => {
            const r = await actualizarTenant({
                receso_desde: valores.desde || null,
                receso_hasta: valores.hasta || null,
                receso_titulo: titulo.trim() || null,
                receso_mensaje: mensaje.trim() || null,
            })
            if (r.error) {
                glassAlert.error({ title: 'Error', description: r.error })
                return
            }
            onOk?.()
            glassAlert.success({ title: okMsg })
        })
    }

    function guardar() {
        const err = validar()
        if (err) {
            glassAlert.error({ title: 'Revisá las fechas', description: err })
            return
        }
        persistir({ desde, hasta }, 'Receso actualizado correctamente')
    }

    function quitar() {
        persistir({ desde: '', hasta: '' }, 'Receso quitado', () => {
            setDesde('')
            setHasta('')
        })
    }

    return (
        <div className="glass rounded-2xl shadow-glass border border-border/60 p-6 space-y-5 mt-6">
            <div className="flex items-center gap-3.5 border-b border-border/40 pb-5">
                <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20 shrink-0">
                    <Palmtree className="h-5 w-5" />
                </div>
                <div>
                    <h2 className="text-lg font-semibold text-foreground">Receso / Vacaciones</h2>
                    <p className="text-xs text-muted-foreground mt-0.5">
                        Durante el receso la web pública muestra un cartel y el bot de WhatsApp deja de tomar turnos
                    </p>
                </div>
            </div>

            <p className="text-sm font-medium text-foreground">{estado}</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                    <Label className="text-xs font-medium">Desde (primer día cerrado)</Label>
                    <GlassDatePicker fecha={desde} onChange={setDesde} placeholder="Elegí la fecha" />
                </div>
                <div className="space-y-1.5">
                    <Label className="text-xs font-medium">Hasta (último día cerrado)</Label>
                    <GlassDatePicker fecha={hasta} onChange={setHasta} placeholder="Elegí la fecha" />
                </div>
            </div>

            <div className="space-y-1.5">
                <Label htmlFor="receso-titulo" className="text-xs font-medium">Título</Label>
                <Input id="receso-titulo" value={titulo} maxLength={80} placeholder="Estamos de receso" onChange={e => setTitulo(e.target.value)} />
            </div>
            <div className="space-y-1.5">
                <Label htmlFor="receso-mensaje" className="text-xs font-medium">Mensaje para los pacientes</Label>
                <Textarea id="receso-mensaje" value={mensaje} rows={3} maxLength={500} placeholder="Por el momento no estamos atendiendo ni tomando turnos. ¡Te esperamos a la vuelta!" onChange={e => setMensaje(e.target.value)} />
                <p className="text-[11px] text-muted-foreground">Si dejás título o mensaje vacíos, se usa el texto por defecto.</p>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-border/40">
                <GlassButton variant="outline" onClick={() => setPreview(true)}><Eye className="h-4 w-4 mr-2" />Vista previa</GlassButton>
                <GlassButton variant="outline" onClick={quitar} disabled={isPending || (!desde && !hasta)}><Trash className="h-4 w-4 mr-2" />Quitar receso</GlassButton>
                <GlassButton onClick={guardar} loading={isPending}><Save className="h-4 w-4 mr-2" />Guardar receso</GlassButton>
            </div>

            {preview && typeof document !== 'undefined' && createPortal(
                <div className="fixed inset-0 z-[100] overflow-auto bg-[#113569]" role="dialog" aria-label="Vista previa del receso">
                    <button
                        type="button"
                        onClick={() => setPreview(false)}
                        className="fixed top-4 right-4 z-[110] flex items-center gap-2 rounded-full bg-white/90 text-black px-4 py-2 text-sm font-medium shadow-lg hover:bg-white"
                    >
                        <X className="h-4 w-4" />Cerrar vista previa
                    </button>
                    <RecesoScreen
                        titulo={titulo.trim() || null}
                        mensaje={mensaje.trim() || null}
                        desde={desde || null}
                        hasta={hasta || null}
                        logoUrl={tenant.logo_url ?? null}
                    />
                </div>,
                document.body
            )}
        </div>
    )
}
