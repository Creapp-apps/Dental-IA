'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { motion, AnimatePresence } from 'framer-motion'
import { X, ExternalLink, Loader2 } from 'lucide-react'
import { FichaPacienteTabs } from '@/components/pacientes/FichaPacienteTabs'
import { PacientePerfilOptimistic } from '@/components/pacientes/PacientePerfilOptimistic'
import { getFichaPacienteModalAction } from '@/lib/actions/ficha-paciente'

type FichaData = NonNullable<Awaited<ReturnType<typeof getFichaPacienteModalAction>> extends infer R ? R extends { data: infer D } ? D : never : never>

interface Props {
    /** Id del paciente a mostrar; null mantiene el modal cerrado. */
    pacienteId: string | null
    onClose: () => void
}

/**
 * Ficha completa del paciente en un modal central con animación de entrada,
 * para consultarla sin ir a la sección Pacientes.
 */
export function FichaPacienteModal({ pacienteId, onClose }: Props) {
    const [cargado, setCargado] = useState<{ id: string; data: FichaData | null; error: string | null } | null>(null)

    useEffect(() => {
        if (!pacienteId) return
        let cancelado = false
        getFichaPacienteModalAction(pacienteId)
            .then(res => {
                if (cancelado) return
                if (res.error || !('data' in res) || !res.data) setCargado({ id: pacienteId, data: null, error: res.error ?? 'No se pudo cargar la ficha.' })
                else setCargado({ id: pacienteId, data: res.data as FichaData, error: null })
            })
            .catch(() => { if (!cancelado) setCargado({ id: pacienteId, data: null, error: 'No se pudo cargar la ficha.' }) })
        return () => { cancelado = true }
    }, [pacienteId])

    useEffect(() => {
        if (!pacienteId) return
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
        window.addEventListener('keydown', onKey)
        const prev = document.body.style.overflow
        document.body.style.overflow = 'hidden'
        return () => {
            window.removeEventListener('keydown', onKey)
            document.body.style.overflow = prev
        }
    }, [pacienteId, onClose])

    const actual = cargado && cargado.id === pacienteId ? cargado : null
    const d = actual?.data ?? null

    return (
        <AnimatePresence>
            {pacienteId && (
                <motion.div
                    key="ficha-overlay"
                    className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-6 bg-black/55 backdrop-blur-sm"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={onClose}
                >
                    <motion.div
                        role="dialog"
                        aria-modal="true"
                        aria-label="Ficha del paciente"
                        className="relative flex max-h-[92dvh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl border border-border/60 bg-background shadow-2xl"
                        initial={{ opacity: 0, y: 40, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 24, scale: 0.97 }}
                        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between gap-3 border-b border-border/60 px-5 py-3">
                            <h2 className="text-lg font-bold text-foreground">
                                {d ? `Historia Clínica — N° ${d.paciente.nro_historia_clinica}` : 'Ficha del paciente'}
                            </h2>
                            <div className="flex items-center gap-2">
                                <Link
                                    href={`/pacientes/${pacienteId}`}
                                    className="inline-flex items-center gap-1.5 rounded-xl border border-border/60 px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-muted/40 hover:text-foreground transition-colors"
                                >
                                    <ExternalLink className="h-3.5 w-3.5" />
                                    <span className="hidden sm:inline">Abrir en Pacientes</span>
                                </Link>
                                <button
                                    type="button"
                                    onClick={onClose}
                                    aria-label="Cerrar"
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-full hover:bg-muted/50 transition-colors"
                                >
                                    <X className="h-4 w-4" />
                                </button>
                            </div>
                        </div>

                        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
                            {!actual && (
                                <div className="flex items-center justify-center gap-2 py-24 text-sm text-muted-foreground">
                                    <Loader2 className="h-4 w-4 animate-spin" /> Cargando ficha…
                                </div>
                            )}
                            {actual?.error && (
                                <p className="py-24 text-center text-sm text-muted-foreground">{actual.error}</p>
                            )}
                            {d && (
                                <div className="grid gap-6 min-w-0 lg:grid-cols-[300px_minmax(0,1fr)]">
                                    <PacientePerfilOptimistic
                                        initialPaciente={d.paciente}
                                        esProfesional={d.esProfesional}
                                        comparteClinica={d.comparteClinica}
                                        profesionales={d.profesionales}
                                        ausencias={d.ausencias}
                                        ausenciasConfirmadas={d.ausenciasConfirmadas}
                                    />
                                    <FichaPacienteTabs
                                        pacienteId={d.paciente.id}
                                        tenantId={d.paciente.tenant_id}
                                        turnos={d.turnos}
                                        ausencias={d.ausencias}
                                        ausenciasConfirmadas={d.ausenciasConfirmadas}
                                        historial={d.historial}
                                        odontograma={d.odontograma}
                                        presupuestos={d.presupuestos}
                                        adjuntos={d.adjuntos}
                                        escaneos3d={d.escaneos3d}
                                        motivoConsulta={d.paciente.motivo_consulta}
                                        antecedentesSalud={d.paciente.antecedentes_salud ?? null}
                                        profesionales={d.profesionales}
                                        tiposTratamiento={d.tiposTratamiento}
                                        esProfesional={d.esProfesional}
                                        miProfesionalId={d.miProfesionalId}
                                        odontogramaTipo={d.paciente.odontograma_tipo ?? 'ADULTO'}
                                    />
                                </div>
                            )}
                        </div>
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    )
}
