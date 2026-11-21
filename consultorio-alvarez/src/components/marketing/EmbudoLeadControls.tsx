'use client'

import { useEffect, useState, useTransition } from 'react'
import { actualizarEstadoLead, marcarLeadAtendido, obtenerEstadoLead } from '@/lib/actions/marketing-leads'
import type { EstadoFunnel } from '@/lib/marketing/atribucion'
import { transicionValida } from '@/lib/marketing/funnel'

const ETIQUETAS: Record<EstadoFunnel, string> = {
    nuevo: 'Nuevo',
    calificado: 'Calificado',
    cita: 'Con cita',
    venta: 'Venta',
    perdido: 'Perdido',
}

const ORDEN: EstadoFunnel[] = ['nuevo', 'calificado', 'cita', 'venta', 'perdido']

interface Props {
    turnoId: string
    /** Flag del add-on, resuelto en el server. Sin add-on no se renderiza nada. */
    habilitado: boolean
}

export function EmbudoLeadControls({ turnoId, habilitado }: Props) {
    const [estado, setEstado] = useState<EstadoFunnel | null>(null)
    const [cargado, setCargado] = useState(false)
    const [atendido, setAtendido] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [pending, startTransition] = useTransition()

    useEffect(() => {
        if (!habilitado) return
        let activo = true
        setEstado(null); setAtendido(false); setCargado(false)
        obtenerEstadoLead(turnoId).then(r => {
            if (!activo) return
            if (r) { setEstado(r.estado); setAtendido(r.atendido) }
            setCargado(true)
        })
        return () => { activo = false }
    }, [turnoId, habilitado])

    if (!habilitado || !cargado) return null
    // Turno sin lead de publicidad asociado: no hay nada que seguir.
    if (!estado) return null

    const mover = (nuevo: EstadoFunnel) => {
        setError(null)
        startTransition(async () => {
            const res = await actualizarEstadoLead(turnoId, nuevo)
            if ('error' in res && res.error) setError(res.error)
            else setEstado(nuevo)
        })
    }

    const atender = () => {
        setError(null)
        startTransition(async () => {
            const res = await marcarLeadAtendido(turnoId)
            if ('error' in res && res.error) setError(res.error)
            else setAtendido(true)
        })
    }

    return (
        <div className="space-y-2 rounded-lg border border-white/10 p-3">
            <p className="text-xs font-semibold text-slate-400">Seguimiento del lead (Google Ads)</p>
            <div className="flex flex-wrap gap-1.5">
                {ORDEN.map(e => (
                    <button
                        key={e}
                        type="button"
                        disabled={pending || !transicionValida(estado!, e)}
                        onClick={() => mover(e)}
                        className={`rounded-md px-2 py-1 text-xs border transition-colors disabled:opacity-40 ${
                            e === estado ? 'bg-sky-500/20 border-sky-400/50 text-sky-200' : 'border-white/15 text-slate-200 hover:bg-white/10'
                        }`}
                    >
                        {ETIQUETAS[e]}
                    </button>
                ))}
            </div>
            <button
                type="button"
                disabled={pending || atendido}
                onClick={atender}
                className="rounded-md px-2 py-1 text-xs border border-white/15 text-slate-200 hover:bg-white/10 disabled:opacity-50"
            >
                {atendido ? 'Atendido' : 'Marcar atendido'}
            </button>
            {error && <p className="text-xs text-red-400">{error}</p>}
        </div>
    )
}
