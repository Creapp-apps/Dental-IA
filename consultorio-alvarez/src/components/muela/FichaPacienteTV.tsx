'use client'

// Ficha resumida del paciente en la TV del consultorio (frente al sillón). Los datos NO viajan por el canal en tiempo
// real: llega solo el id y la TV los pide a /api/muela/ficha con su sesión (que valida consultorio, add-on y rol).
import { useEffect, useState } from 'react'
import { etiquetaFecha, type FichaTV, type TurnoFicha } from '@/lib/muela/ficha-tv-core'
import { OdontogramaTV } from './OdontogramaTV'

type Estado = { fase: 'cargando' } | { fase: 'ok'; ficha: FichaTV } | { fase: 'error' }

const TARJETA = 'rounded-3xl border border-white/15 bg-white/5'

export function FichaPacienteTV({ pacienteId, texto }: { pacienteId: string; texto: string }) {
    const [estado, setEstado] = useState<Estado>({ fase: 'cargando' })

    useEffect(() => {
        const ctrl = new AbortController()
        setEstado({ fase: 'cargando' })
        fetch(`/api/muela/ficha?id=${encodeURIComponent(pacienteId)}`, { signal: ctrl.signal, cache: 'no-store' })
            .then(async (r) => {
                const j = (await r.json().catch(() => null)) as { ficha?: FichaTV } | null
                if (!r.ok || !j?.ficha) throw new Error('sin ficha')
                setEstado({ fase: 'ok', ficha: j.ficha })
            })
            .catch((e: unknown) => {
                if ((e as { name?: string })?.name !== 'AbortError') setEstado({ fase: 'error' })
            })
        return () => ctrl.abort()
    }, [pacienteId])

    if (estado.fase !== 'ok') {
        return (
            <div className={`pm-entrada max-w-[80vw] px-12 py-10 text-center ${TARJETA}`}>
                <p className="text-[clamp(1.6rem,3.4vw,3rem)] font-medium">{texto}</p>
                <p className="mt-4 text-xl text-white/45">{estado.fase === 'cargando' ? 'Cargando la ficha…' : 'No pude cargar la ficha en esta pantalla.'}</p>
            </div>
        )
    }

    return <FichaVista ficha={estado.ficha} />
}

/** La ficha ya cargada (presentacional, sin red: se puede renderizar y testear en servidor). */
export function FichaVista({ ficha: f }: { ficha: FichaTV }) {
    const subtitulo = [f.edad !== null ? `${f.edad} años` : null, f.nroHistoria ? `HC N° ${f.nroHistoria}` : null].filter(Boolean).join(' · ')
    return (
        <div className="pm-entrada grid h-[76vh] w-full max-w-[94vw] grid-cols-[minmax(0,36%)_minmax(0,1fr)] gap-[1.6vw]">
            <aside className="flex min-h-0 flex-col gap-[1.4vh] overflow-hidden">
                <div className={`${TARJETA} px-[1.6vw] py-[1.8vh]`}>
                    <p className="text-[clamp(1.6rem,3vw,3rem)] font-semibold leading-tight">{f.nombre}</p>
                    {subtitulo && <p className="mt-1 text-[clamp(1rem,1.5vw,1.5rem)] text-white/60">{subtitulo}</p>}
                </div>

                <Bloque titulo="Turnos">
                    {f.proximosTurnos.length === 0 && !f.ultimoTurno && <p className="text-white/55">Sin turnos registrados.</p>}
                    {f.proximosTurnos.map((t, i) => <FilaTurno key={`p${i}`} t={t} />)}
                    {f.ultimoTurno && <FilaTurno t={f.ultimoTurno} previo />}
                </Bloque>

                <Bloque titulo="Historia clínica" crece>
                    {f.historial.length === 0 && <p className="text-white/55">Sin evoluciones registradas.</p>}
                    {f.historial.map((h, i) => (
                        <div key={i} className="border-b border-white/10 pb-[0.8vh] last:border-0">
                            <p className="flex items-baseline gap-3 text-[clamp(0.9rem,1.25vw,1.3rem)]">
                                <span className="font-semibold tabular-nums">{etiquetaFecha(h.fecha)}</span>
                                <span className="min-w-0 flex-1 truncate text-white/85">{h.procedimiento || 'Evolución'}</span>
                                {h.piezas.length > 0 && <span className="flex-none text-white/50">{h.piezas.join(', ')}</span>}
                            </p>
                            {h.observaciones && <p className="mt-0.5 line-clamp-2 text-[clamp(0.8rem,1.05vw,1.1rem)] text-white/55">{h.observaciones}</p>}
                        </div>
                    ))}
                </Bloque>
            </aside>

            <section className={`${TARJETA} flex min-h-0 flex-col justify-center px-[1.6vw] py-[2vh]`}>
                <p className="mb-[1.5vh] text-center text-[clamp(1rem,1.6vw,1.6rem)] font-medium text-white/70">Odontograma</p>
                <OdontogramaTV tipo={f.odontogramaTipo} piezas={f.piezas} />
            </section>
        </div>
    )
}

function Bloque({ titulo, children, crece }: { titulo: string; children: React.ReactNode; crece?: boolean }) {
    return (
        <div className={`${TARJETA} flex min-h-0 flex-col px-[1.6vw] py-[1.6vh] ${crece ? 'flex-1' : ''}`}>
            <p className="mb-[0.8vh] text-[clamp(0.8rem,1.1vw,1.1rem)] font-medium uppercase tracking-wider text-white/45">{titulo}</p>
            <div className="min-h-0 space-y-[0.8vh] overflow-hidden text-[clamp(0.9rem,1.25vw,1.3rem)]">{children}</div>
        </div>
    )
}

function FilaTurno({ t, previo }: { t: TurnoFicha; previo?: boolean }) {
    return (
        <p className="flex items-baseline gap-3">
            <span className={`w-[6.5em] flex-none tabular-nums ${previo ? 'text-white/55' : 'font-semibold'}`}>{previo ? 'Último ' : ''}{etiquetaFecha(t.fecha)}</span>
            <span className="flex-none tabular-nums text-white/70">{t.hora}</span>
            <span className="min-w-0 flex-1 truncate text-white/80">{[t.tratamiento, t.profesional].filter(Boolean).join(' · ')}</span>
        </p>
    )
}
