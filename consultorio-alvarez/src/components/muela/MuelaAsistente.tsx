'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Mic, Send, Square, Volume2, VolumeX, X, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { iniciarGrabacionVoz, type GrabadorVoz } from '@/lib/audio/grabador-voz'
import { mensajeHttp, urlDestino } from '@/lib/muela/cliente-core'
import { hablar } from '@/lib/muela/voz-cliente'
import type { RespuestaMuela } from '@/lib/muela/orquestador'

/**
 * Muela: asistente de voz del panel (add-on). Botón flotante + panel de conversación.
 *  - Tocar el micrófono empieza a grabar; tocar de nuevo (o a los 30 s) envía el audio.
 *  - También se puede escribir el pedido (modo escribir, y fallback si el micrófono no anda).
 *  - Si el pedido fue por voz, la respuesta se lee en voz alta (silenciable).
 * Backend: POST /api/muela. Diseño: docs/superpowers/specs/2026-12-09-muela-asistente-voz-design.md
 */

type Mensaje = { id: number; de: 'yo' | 'muela'; texto: string; datos?: RespuestaMuela }
type Estado = 'reposo' | 'grabando' | 'pensando'

const MAX_SEGUNDOS = 30
const CLAVE_SILENCIO = 'muela-silenciada'

const BIENVENIDA: Mensaje = {
    id: 0,
    de: 'muela',
    texto: 'Hola, soy Muela. Tocá el micrófono y hablame, o escribí el pedido. Por ejemplo: "¿qué turnos tengo mañana?".',
}

/** Avisa a la pantalla espejo (si hay una abierta) que empezó o se cortó la grabación. Best-effort. */
function avisarTV(tipo: 'escuchando' | 'cancelado') {
    void fetch('/api/muela/evento', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tipo }) }).catch(() => {})
}

export function MuelaAsistente() {
    const router = useRouter()
    const [abierto, setAbierto] = useState(false)
    const [estado, setEstado] = useState<Estado>('reposo')
    const [mensajes, setMensajes] = useState<Mensaje[]>([BIENVENIDA])
    const [texto, setTexto] = useState('')
    const [silenciada, setSilenciada] = useState(false)
    const [segundos, setSegundos] = useState(0)
    const [resueltas, setResueltas] = useState<Set<string>>(new Set())
    const ultimoFueVozRef = useRef(false)

    const grabadorRef = useRef<GrabadorVoz | null>(null)
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
    const idRef = useRef(1)
    const detenerRef = useRef<() => Promise<void>>(async () => {})
    const finRef = useRef<HTMLDivElement | null>(null)
    const inputRef = useRef<HTMLInputElement | null>(null)

    useEffect(() => {
        try {
            setSilenciada(localStorage.getItem(CLAVE_SILENCIO) === '1')
        } catch {
            /* storage bloqueado: arranca con voz */
        }
    }, [])

    useEffect(() => {
        finRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
    }, [mensajes, estado])

    useEffect(() => {
        if (abierto) inputRef.current?.focus()
    }, [abierto])

    const limpiarTimer = () => {
        if (timerRef.current) clearInterval(timerRef.current)
        timerRef.current = null
    }

    // Al desmontar: soltar el micrófono y cortar la voz.
    useEffect(() => () => {
        limpiarTimer()
        grabadorRef.current?.cancel()
        try { window.speechSynthesis?.cancel() } catch { /* nada */ }
    }, [])

    const agregar = useCallback((m: Omit<Mensaje, 'id'>) => {
        setMensajes((prev) => [...prev, { ...m, id: idRef.current++ }])
    }, [])

    const enviar = useCallback(async (entrada: { texto: string } | { audio: File }) => {
        const esAudio = 'audio' in entrada
        ultimoFueVozRef.current = esAudio
        const idYo = idRef.current
        agregar({ de: 'yo', texto: esAudio ? '🎙 Nota de voz…' : entrada.texto })
        setEstado('pensando')
        try {
            let res: Response
            if (esAudio) {
                const fd = new FormData()
                fd.append('audio', entrada.audio)
                res = await fetch('/api/muela', { method: 'POST', body: fd })
            } else {
                res = await fetch('/api/muela', {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ texto: entrada.texto }),
                })
            }
            const json = (await res.json().catch(() => null)) as { respuesta?: RespuestaMuela; transcripcion?: string; error?: string } | null
            const r = json?.respuesta

            if (esAudio && json?.transcripcion) {
                setMensajes((prev) => prev.map((m) => (m.id === idYo ? { ...m, texto: `🎙 ${json.transcripcion}` } : m)))
            }
            if (!res.ok || !r) {
                const msg = mensajeHttp(res.status, r?.texto ?? json?.error)
                agregar({ de: 'muela', texto: msg, datos: { tipo: 'error', texto: msg } })
                return
            }

            agregar({ de: 'muela', texto: r.texto, datos: r })
            if (esAudio && !silenciada) hablar(r.texto)
            if (r.tipo === 'navegar') router.push(urlDestino(r.destino))
            if (r.tipo === 'ejecutado' && r.destino) router.push(urlDestino(r.destino))
        } catch {
            agregar({ de: 'muela', texto: 'No pude conectarme. Revisá tu internet y probá de nuevo.', datos: { tipo: 'error', texto: '' } })
        } finally {
            setEstado('reposo')
        }
    }, [agregar, router, silenciada])

    const responderPropuesta = useCallback(async (accionId: string, decision: 'si' | 'no') => {
        setResueltas((prev) => new Set(prev).add(accionId))
        setEstado('pensando')
        try {
            const res = await fetch('/api/muela/accion', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ accionId, decision }),
            })
            const json = (await res.json().catch(() => null)) as { respuesta?: RespuestaMuela; error?: string } | null
            const r = json?.respuesta
            if (!r) {
                const msg = mensajeHttp(res.status, json?.error)
                agregar({ de: 'muela', texto: msg, datos: { tipo: 'error', texto: msg } })
                return
            }
            agregar({ de: 'muela', texto: r.texto, datos: r })
            if (ultimoFueVozRef.current && !silenciada) hablar(r.texto)
            if (r.tipo === 'ejecutado' && r.destino) router.push(urlDestino(r.destino))
        } catch {
            agregar({ de: 'muela', texto: 'No pude conectarme. Revisá la agenda antes de repetirlo.', datos: { tipo: 'error', texto: '' } })
        } finally {
            setEstado('reposo')
        }
    }, [agregar, router, silenciada])

    const detenerYEnviar = useCallback(async () => {
        limpiarTimer()
        const g = grabadorRef.current
        grabadorRef.current = null
        if (!g) return
        try {
            const archivo = await g.stop()
            await enviar({ audio: archivo })
        } catch {
            agregar({ de: 'muela', texto: 'No se grabó nada. Probá de nuevo o escribí el pedido.', datos: { tipo: 'error', texto: '' } })
            avisarTV('cancelado')
            setEstado('reposo')
        }
    }, [agregar, enviar])

    useEffect(() => {
        detenerRef.current = detenerYEnviar
    }, [detenerYEnviar])

    const empezarGrabacion = useCallback(async () => {
        try {
            window.speechSynthesis?.cancel()
            grabadorRef.current = await iniciarGrabacionVoz()
            setEstado('grabando')
            avisarTV('escuchando')
            setSegundos(0)
            const inicio = Date.now()
            timerRef.current = setInterval(() => {
                const transcurridos = Math.floor((Date.now() - inicio) / 1000)
                setSegundos(transcurridos)
                if (transcurridos >= MAX_SEGUNDOS) void detenerRef.current()
            }, 500)
        } catch (e) {
            const denegado = e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError')
            agregar({
                de: 'muela',
                texto: denegado
                    ? 'No tengo permiso para usar el micrófono. Habilitalo en el navegador o escribí el pedido.'
                    : 'No pude usar el micrófono en este dispositivo. Escribí el pedido.',
                datos: { tipo: 'error', texto: '' },
            })
            setEstado('reposo')
        }
    }, [agregar])

    const alternarMic = () => {
        if (estado === 'grabando') void detenerYEnviar()
        else if (estado === 'reposo') void empezarGrabacion()
    }

    const cerrar = () => {
        if (estado === 'grabando') {
            limpiarTimer()
            grabadorRef.current?.cancel()
            grabadorRef.current = null
            setEstado('reposo')
            avisarTV('cancelado')
        }
        try { window.speechSynthesis?.cancel() } catch { /* nada */ }
        setAbierto(false)
    }

    const alternarSilencio = () => {
        const nuevo = !silenciada
        setSilenciada(nuevo)
        if (nuevo) { try { window.speechSynthesis?.cancel() } catch { /* nada */ } }
        try { localStorage.setItem(CLAVE_SILENCIO, nuevo ? '1' : '0') } catch { /* nada */ }
    }

    const submit = (e: React.FormEvent) => {
        e.preventDefault()
        const t = texto.trim()
        if (!t || estado !== 'reposo') return
        setTexto('')
        void enviar({ texto: t })
    }

    // ── Botón flotante ──
    if (!abierto) {
        return (
            <button
                type="button"
                onClick={() => setAbierto(true)}
                aria-label="Abrir Muela, el asistente de voz"
                className="fixed bottom-24 right-5 z-[70] grid h-14 w-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-2xl ring-4 ring-primary/20 transition hover:scale-105 active:scale-95"
            >
                <Mic className="h-6 w-6" aria-hidden />
            </button>
        )
    }

    // ── Panel ──
    return (
        <div
            role="dialog"
            aria-label="Muela, asistente de voz"
            className="fixed inset-x-3 bottom-3 z-[85] flex max-h-[min(70vh,560px)] flex-col overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-2xl sm:inset-x-auto sm:right-5 sm:w-[380px]"
        >
            <header className="flex items-center gap-2 border-b border-border px-4 py-3">
                <span className="grid h-8 w-8 place-items-center rounded-full bg-primary/15 text-primary"><Mic className="h-4 w-4" aria-hidden /></span>
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold leading-tight">Muela</p>
                    <p className="truncate text-xs text-muted-foreground">
                        {estado === 'grabando' ? `Escuchando… ${segundos}s` : estado === 'pensando' ? 'Pensando…' : 'Tu asistente del consultorio'}
                    </p>
                </div>
                <button type="button" onClick={alternarSilencio} aria-label={silenciada ? 'Activar la voz de Muela' : 'Silenciar la voz de Muela'} className="grid h-8 w-8 place-items-center rounded-lg text-muted-foreground hover:bg-muted">
                    {silenciada ? <VolumeX className="h-4 w-4" aria-hidden /> : <Volume2 className="h-4 w-4" aria-hidden />}
                </button>
                <button type="button" onClick={cerrar} aria-label="Cerrar Muela" className="grid h-8 w-8 place-items-center rounded-lg text-muted-foreground hover:bg-muted">
                    <X className="h-4 w-4" aria-hidden />
                </button>
            </header>

            <div className="flex-1 space-y-2 overflow-y-auto px-4 py-3" aria-live="polite">
                {mensajes.map((m) => (
                    <div key={m.id} className={cn('flex', m.de === 'yo' ? 'justify-end' : 'justify-start')}>
                        <div className={cn(
                            'max-w-[88%] rounded-2xl px-3 py-2 text-sm',
                            m.de === 'yo' ? 'bg-primary text-primary-foreground' : m.datos?.tipo === 'error' ? 'bg-destructive/10 text-destructive' : 'bg-muted',
                        )}>
                            <p>{m.texto}</p>
                            <Detalle datos={m.datos} resueltas={resueltas} ocupado={estado !== 'reposo'} onResponder={responderPropuesta} onElegir={(t) => void enviar({ texto: t })} activo={m.id === mensajes[mensajes.length - 1]?.id} />
                        </div>
                    </div>
                ))}
                {estado === 'pensando' && (
                    <div className="flex justify-start"><div className="rounded-2xl bg-muted px-3 py-2"><Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Pensando" /></div></div>
                )}
                <div ref={finRef} />
            </div>

            <form onSubmit={submit} className="flex items-center gap-2 border-t border-border p-3">
                <button
                    type="button"
                    onClick={alternarMic}
                    disabled={estado === 'pensando'}
                    aria-label={estado === 'grabando' ? 'Terminar y enviar' : 'Hablar con Muela'}
                    className={cn(
                        'grid h-11 w-11 flex-none place-items-center rounded-full text-primary-foreground transition disabled:opacity-50',
                        estado === 'grabando' ? 'animate-pulse bg-destructive' : 'bg-primary hover:brightness-110',
                    )}
                >
                    {estado === 'grabando' ? <Square className="h-4 w-4 fill-current" aria-hidden /> : <Mic className="h-5 w-5" aria-hidden />}
                </button>
                <input
                    ref={inputRef}
                    value={texto}
                    onChange={(e) => setTexto(e.target.value)}
                    disabled={estado !== 'reposo'}
                    maxLength={500}
                    placeholder={estado === 'grabando' ? 'Grabando…' : 'Escribí un pedido'}
                    className="h-11 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-base outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-60"
                />
                <button type="submit" disabled={!texto.trim() || estado !== 'reposo'} aria-label="Enviar" className="grid h-11 w-11 flex-none place-items-center rounded-full bg-muted text-foreground transition hover:bg-primary hover:text-primary-foreground disabled:opacity-40">
                    <Send className="h-4 w-4" aria-hidden />
                </button>
            </form>
        </div>
    )
}

function Detalle({ datos, resueltas, ocupado, onResponder, onElegir, activo }: { datos?: RespuestaMuela; resueltas: Set<string>; ocupado: boolean; onResponder: (id: string, d: 'si' | 'no') => void; onElegir: (texto: string) => void; activo: boolean }) {
    if (!datos) return null
    if (datos.tipo === 'propuesta') {
        const hecha = resueltas.has(datos.accionId)
        if (hecha) return null
        return (
            <div className="mt-2 flex gap-2 border-t border-border/60 pt-2">
                <button type="button" disabled={ocupado} onClick={() => onResponder(datos.accionId, 'si')} className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-bold text-primary-foreground transition hover:brightness-110 disabled:opacity-50">
                    <Check className="h-3.5 w-3.5" aria-hidden /> Confirmar
                </button>
                <button type="button" disabled={ocupado} onClick={() => onResponder(datos.accionId, 'no')} className="inline-flex h-9 flex-1 items-center justify-center rounded-lg border border-border px-3 text-xs font-semibold transition hover:bg-background disabled:opacity-50">
                    Cancelar
                </button>
            </div>
        )
    }
    if (datos.tipo === 'agenda' && datos.items.length > 0) {
        return (
            <ul className="mt-2 space-y-1 border-t border-border/60 pt-2 text-xs">
                {datos.items.map((i, k) => (
                    <li key={k} className="flex gap-2"><span className="font-semibold tabular-nums">{i.hora}</span><span className="min-w-0 flex-1 truncate">{i.paciente}{i.tratamiento ? ` · ${i.tratamiento}` : ''}</span></li>
                ))}
            </ul>
        )
    }
    if (datos.tipo === 'ocupacion' && datos.franjas.length > 0) {
        return (
            <ul className="mt-2 space-y-1 border-t border-border/60 pt-2 text-xs">
                {datos.franjas.map((f, k) => (
                    <li key={k} className="tabular-nums">{f.desde} – {f.hasta}{f.profesional ? ` · ${f.profesional}` : ''}</li>
                ))}
            </ul>
        )
    }
    if (datos.tipo === 'pregunta' && datos.opciones?.length) {
        // Cada opción se puede tocar: es lo mismo que decirla ("el Caserli"), y Muela se acuerda del pedido.
        return (
            <div className="mt-2 flex flex-wrap gap-1.5 border-t border-border/60 pt-2">
                {datos.opciones.map((o, k) => (
                    <button
                        key={k}
                        type="button"
                        disabled={!activo || ocupado}
                        onClick={() => onElegir(o)}
                        className="rounded-full border border-border bg-background px-3 py-1 text-xs font-medium transition hover:border-primary hover:text-primary disabled:cursor-default disabled:opacity-50 disabled:hover:border-border disabled:hover:text-inherit"
                    >
                        {o}
                    </button>
                ))}
            </div>
        )
    }
    return null
}
