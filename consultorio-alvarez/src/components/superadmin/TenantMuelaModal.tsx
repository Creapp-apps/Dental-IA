'use client'

import { useEffect, useState, useTransition } from 'react'
import { SaasTenantSummary, actualizarMuelaTenant, getUsoMuelaTenant } from '@/lib/actions/superadmin'
import { MUELA_TOPE_DIARIO_DEFAULT } from '@/lib/muela/limites-core'
import { X, Mic, Check, Loader2 } from 'lucide-react'

interface TenantMuelaModalProps {
    tenant: SaasTenantSummary
    isOpen: boolean
    onClose: () => void
    onSuccess: () => void
}

/** Add-on Muela por consultorio: lo activa el superadmin (no el cliente) y fija el tope diario de comandos. */
export function TenantMuelaModal({ tenant, isOpen, onClose, onSuccess }: TenantMuelaModalProps) {
    const [addon, setAddon] = useState(tenant.addon_muela)
    const [tope, setTope] = useState(tenant.muela_tope_diario === null ? '' : String(tenant.muela_tope_diario))
    const [uso, setUso] = useState<{ hoy: number; ultimos30: number; tope: number } | null>(null)
    const [isPending, startTransition] = useTransition()
    const [errorMsg, setErrorMsg] = useState('')

    useEffect(() => {
        if (!isOpen) return
        let cancelado = false
        getUsoMuelaTenant(tenant.id).then((r) => { if (!cancelado && !('error' in r)) setUso(r) }).catch(() => {})
        return () => { cancelado = true }
    }, [isOpen, tenant.id])

    if (!isOpen) return null

    const guardar = (e: React.FormEvent) => {
        e.preventDefault()
        setErrorMsg('')
        startTransition(async () => {
            const res = await actualizarMuelaTenant(tenant.id, { addon, topeDiario: tope.trim() === '' ? null : tope.trim() })
            if (!res.success) {
                setErrorMsg(res.error || 'No se pudo guardar.')
                return
            }
            onSuccess()
            onClose()
        })
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="relative w-full max-w-md rounded-2xl border border-white/10 bg-slate-900 shadow-2xl overflow-hidden">
                <div className="flex items-center justify-between p-5 border-b border-white/10 bg-slate-950/40">
                    <div>
                        <h3 className="text-base font-bold text-white flex items-center gap-2"><Mic className="w-4 h-4 text-cyan-400" /> Muela · asistente de voz</h3>
                        <p className="text-xs text-slate-400 mt-0.5">{tenant.nombre} <span className="text-cyan-400">({tenant.slug})</span></p>
                    </div>
                    <button onClick={onClose} aria-label="Cerrar" className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors"><X className="w-4 h-4" /></button>
                </div>

                <form onSubmit={guardar} className="p-6 space-y-4">
                    {errorMsg && <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300">{errorMsg}</div>}

                    <label className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-950/40 px-3 py-3 cursor-pointer">
                        <span>
                            <span className="block text-sm font-semibold text-white">Add-on activo</span>
                            <span className="block text-[11px] text-slate-400">Habilita el botón de voz, la pantalla espejo y su configuración.</span>
                        </span>
                        <input type="checkbox" checked={addon} onChange={(e) => setAddon(e.target.checked)} className="h-5 w-5 accent-cyan-500" />
                    </label>

                    <div>
                        <label htmlFor="muela-tope" className="block text-xs font-semibold text-slate-300 mb-1.5">Tope diario de comandos</label>
                        <input
                            id="muela-tope"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={100000}
                            step={1}
                            value={tope}
                            onChange={(e) => setTope(e.target.value)}
                            placeholder={`Estándar: ${MUELA_TOPE_DIARIO_DEFAULT}`}
                            className="w-full px-3 py-2 text-sm bg-slate-950/60 border border-white/10 rounded-xl text-white focus:outline-none focus:border-cyan-500"
                        />
                        <p className="mt-1.5 text-[11px] text-slate-500">Vacío = estándar de {MUELA_TOPE_DIARIO_DEFAULT}. El consultorio recibe una alerta al 80 % y al 100 %.</p>
                    </div>

                    {uso && (
                        <div className="grid grid-cols-2 gap-3 text-xs">
                            <div className="rounded-xl bg-slate-950/40 border border-white/10 px-3 py-2"><div className="text-slate-400">Hoy</div><div className="text-base font-semibold text-white tabular-nums">{uso.hoy} <span className="text-xs font-normal text-slate-500">/ {uso.tope}</span></div></div>
                            <div className="rounded-xl bg-slate-950/40 border border-white/10 px-3 py-2"><div className="text-slate-400">Últimos 30 días</div><div className="text-base font-semibold text-white tabular-nums">{uso.ultimos30}</div></div>
                        </div>
                    )}

                    <div className="flex justify-end gap-2 pt-2">
                        <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-sm text-slate-300 hover:bg-white/5">Cancelar</button>
                        <button type="submit" disabled={isPending} className="px-4 py-2 rounded-xl text-sm font-semibold bg-cyan-500 hover:bg-cyan-400 text-slate-950 disabled:opacity-60 inline-flex items-center gap-2">
                            {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Guardar
                        </button>
                    </div>
                </form>
            </div>
        </div>
    )
}
