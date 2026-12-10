'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Maximize2, Mic, Volume2, VolumeX } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'
import { hablar, callar } from '@/lib/muela/voz-cliente'
import { FichaPacienteTV } from './FichaPacienteTV'
import { textoParaVozTV, type EventoPantalla, type ItemPublico } from '@/lib/muela/pantalla-core'
import { conVencimiento, reducirPantalla, REPOSO, type EventoConSeq, type VistaPantalla } from '@/lib/muela/pantalla-estado-core'

/**
 * Pantalla espejo de Muela (TV / monitor del consultorio). Solo ESCUCHA el canal privado `muela:{tenant}`
 * y dibuja lo que el servidor le manda ya redactado (nada de teléfono, DNI ni notas; pacientes abreviados
 * salvo el turno recién agendado). No recibe órdenes: el micrófono está en el celular.
 * Diseño: docs/superpowers/specs/2026-12-09-muela-asistente-voz-design.md §6
 */

const TIPOS_CONOCIDOS = new Set(['escuchando', 'cancelado', 'pensando', 'respuesta', 'agenda', 'ocupacion', 'paciente', 'propuesta', 'ejecutado'])
type Conexion = 'conectando' | 'conectada' | 'reconectando'

const esEvento = (x: unknown): x is EventoConSeq =>
    !!x && typeof x === 'object' && typeof (x as { seq?: unknown }).seq === 'number' && TIPOS_CONOCIDOS.has((x as { tipo?: string }).tipo ?? '')

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/** "Viernes 11 de diciembre". Armado a mano: Intl varía entre navegadores y la TV puede traer uno raro. */
function fechaLarga(iso?: string): string {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '')
    if (!m) return ''
    const [y, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
    return `${DIAS[new Date(Date.UTC(y, mes - 1, d, 12)).getUTCDay()]} ${d} de ${MESES[mes - 1]}`
}

const CSS = `
@keyframes pm-barra { 0%,100% { transform: scaleY(.25); } 50% { transform: scaleY(1); } }
@keyframes pm-entrada { from { opacity: 0; transform: translateY(18px) scale(.97); } to { opacity: 1; transform: none; } }
@keyframes pm-pulso { 0%,100% { box-shadow: 0 0 0 0 color-mix(in oklab, var(--primary) 55%, transparent); } 50% { box-shadow: 0 0 0 28px transparent; } }
@keyframes pm-punto { 0%,80%,100% { opacity: .25; transform: scale(.8); } 40% { opacity: 1; transform: scale(1); } }
@keyframes pm-check { from { transform: scale(0) rotate(-20deg); opacity: 0; } to { transform: scale(1) rotate(0); opacity: 1; } }
.pm-entrada { animation: pm-entrada .45s cubic-bezier(.2,.8,.2,1) both; }
.pm-barra { transform-origin: center; animation: pm-barra 1.1s ease-in-out infinite; }
.pm-pulso { animation: pm-pulso 2s ease-out infinite; }
.pm-punto { animation: pm-punto 1.2s ease-in-out infinite; }
.pm-check { animation: pm-check .5s cubic-bezier(.2,1.4,.4,1) both; }
@media (prefers-reduced-motion: reduce) { .pm-barra, .pm-pulso, .pm-punto { animation: none; } }
`

export function PantallaMuela({ tenantId, nombre, logoUrl }: { tenantId: string; nombre: string; logoUrl: string | null }) {
    const [vista, setVista] = useState<VistaPantalla>(REPOSO)
    const [conexion, setConexion] = useState<Conexion>('conectando')
    const [sonido, setSonido] = useState(false)
    const [ahora, setAhora] = useState<Date | null>(null)
    const sonidoRef = useRef(false)
    const conexionRef = useRef<Conexion>('conectando')

    useEffect(() => { sonidoRef.current = sonido }, [sonido])
    useEffect(() => { conexionRef.current = conexion }, [conexion])

    const recibir = useCallback((payload: unknown) => {
        if (!esEvento(payload)) return
        setVista((v) => reducirPantalla(v, payload, Date.now()))
        if (sonidoRef.current) {
            const t = textoParaVozTV(payload)
            if (t) hablar(t)
        }
    }, [])

    // ── Canal privado de Realtime, con reconexión ──
    useEffect(() => {
        const supabase = createClient()
        let canal: ReturnType<typeof supabase.channel> | null = null
        let cancelado = false

        async function conectar() {
            if (canal) { await supabase.removeChannel(canal); canal = null }
            if (cancelado) return
            try {
                await supabase.realtime.setAuth() // Realtime Authorization: el canal es privado y usa el token del usuario
            } catch { /* si no hay sesión, el subscribe fallará y se reintenta */ }
            canal = supabase
                .channel(`muela:${tenantId}`, { config: { private: true } })
                .on('broadcast', { event: 'muela' }, ({ payload }) => recibir(payload))
                .subscribe((estado) => {
                    if (cancelado) return
                    if (estado === 'SUBSCRIBED') setConexion('conectada')
                    else if (estado === 'CHANNEL_ERROR' || estado === 'TIMED_OUT' || estado === 'CLOSED') setConexion('reconectando')
                })
        }
        void conectar()

        // Vigilancia: si seguimos sin conexión, se rehace el canal (cubre cortes de Wi-Fi y token vencido).
        const vigia = setInterval(() => { if (conexionRef.current !== 'conectada') void conectar() }, 15_000)
        const alVolver = () => { if (document.visibilityState === 'visible' && conexionRef.current !== 'conectada') void conectar() }
        document.addEventListener('visibilitychange', alVolver)

        return () => {
            cancelado = true
            clearInterval(vigia)
            document.removeEventListener('visibilitychange', alVolver)
            if (canal) void supabase.removeChannel(canal)
        }
    }, [tenantId, recibir])

    // ── Reloj + regreso automático a reposo ──
    useEffect(() => {
        const inicial = setTimeout(() => setAhora(new Date()), 0) // evita un setState síncrono dentro del efecto
        const t = setInterval(() => {
            setAhora(new Date())
            setVista((v) => conVencimiento(v, Date.now()))
        }, 1000)
        return () => { clearTimeout(inicial); clearInterval(t) }
    }, [])

    // ── Que la TV no se duerma ──
    useEffect(() => {
        type Lock = { release: () => Promise<void> }
        let lock: Lock | null = null
        const pedir = async () => {
            try {
                const wl = (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<Lock> } }).wakeLock
                if (wl && document.visibilityState === 'visible') lock = await wl.request('screen')
            } catch { /* sin Wake Lock: la TV puede apagarse sola */ }
        }
        void pedir()
        const alVolver = () => { if (document.visibilityState === 'visible') void pedir() }
        document.addEventListener('visibilitychange', alVolver)
        return () => { document.removeEventListener('visibilitychange', alVolver); void lock?.release().catch(() => {}) }
    }, [])

    function alternarSonido() {
        const nuevo = !sonido
        setSonido(nuevo)
        if (nuevo) hablar('Sonido activado.')
        else callar()
    }

    function pantallaCompleta() {
        const el = document.documentElement
        if (document.fullscreenElement) void document.exitFullscreen()
        else void el.requestFullscreen?.().catch(() => {})
    }

    const hora = ahora ? new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Argentina/Buenos_Aires' }).format(ahora) : ''
    const dia = ahora ? fechaLarga(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(ahora)) : ''

    return (
        <main className="relative flex h-full flex-col" style={{ background: 'radial-gradient(1200px 700px at 50% -10%, color-mix(in oklab, var(--primary) 28%, #070d1a), #070d1a 70%)' }}>
            <style>{CSS}</style>

            {/* Barra superior: marca + estado */}
            <header className="flex items-center justify-between px-[4vw] pt-[3vh]">
                <div className="flex items-center gap-4">
                    {logoUrl
                        // eslint-disable-next-line @next/next/no-img-element
                        ? <img src={logoUrl} alt="" className="h-12 w-auto max-w-[220px] object-contain" />
                        : <span className="grid h-12 w-12 place-items-center rounded-2xl bg-primary/20 text-primary"><Mic className="h-6 w-6" aria-hidden /></span>}
                    <span className="text-2xl font-semibold tracking-tight text-white/90">{nombre}</span>
                </div>
                <div className="flex items-center gap-3 text-sm text-white/60">
                    <span className="flex items-center gap-2" role="status">
                        <span className={cn('h-2.5 w-2.5 rounded-full', conexion === 'conectada' ? 'bg-emerald-400' : 'animate-pulse bg-amber-400')} />
                        {conexion === 'conectada' ? 'Muela conectada' : conexion === 'conectando' ? 'Conectando…' : 'Reconectando…'}
                    </span>
                    <button type="button" onClick={alternarSonido} className={cn('flex items-center gap-2 rounded-full border px-4 py-2 text-sm transition', sonido ? 'border-primary/50 bg-primary/15 text-white' : 'border-white/20 text-white/70 hover:bg-white/10')} aria-pressed={sonido}>
                        {sonido ? <Volume2 className="h-4 w-4" aria-hidden /> : <VolumeX className="h-4 w-4" aria-hidden />}
                        {sonido ? 'Sonido activado' : 'Activar sonido'}
                    </button>
                    <button type="button" onClick={pantallaCompleta} aria-label="Pantalla completa" className="grid h-10 w-10 place-items-center rounded-full border border-white/20 text-white/70 transition hover:bg-white/10">
                        <Maximize2 className="h-4 w-4" aria-hidden />
                    </button>
                </div>
            </header>

            {/* Escena */}
            <section className="flex min-h-0 flex-1 flex-col items-center justify-center px-[4vw] pb-[4vh]" aria-live="polite">
                {vista.modo !== 'reposo' && vista.transcripcion && vista.modo !== 'pensando' && (
                    <p className="pm-entrada mb-6 max-w-[80vw] truncate text-center text-xl text-white/55">“{vista.transcripcion}”</p>
                )}
                <Escena vista={vista} hora={hora} dia={dia} />
            </section>
        </main>
    )
}

export function Escena({ vista, hora, dia }: { vista: VistaPantalla; hora: string; dia: string }) {
    switch (vista.modo) {
        case 'reposo':
            return (
                <div className="pm-entrada text-center">
                    <div className="mx-auto mb-8 grid h-28 w-28 place-items-center rounded-full bg-primary/20 text-primary pm-pulso"><Mic className="h-12 w-12" aria-hidden /></div>
                    <p className="text-[clamp(3rem,8vw,7rem)] font-semibold leading-none tabular-nums tracking-tight">{hora}</p>
                    <p className="mt-3 text-[clamp(1.2rem,2.4vw,2rem)] text-white/60">{dia}</p>
                    <p className="mt-10 text-xl text-white/45">Muela está lista. Tocá el micrófono en tu celular y hablame.</p>
                </div>
            )
        case 'escuchando':
            return (
                <div className="pm-entrada text-center">
                    <div className="mx-auto flex h-40 items-center justify-center gap-[10px]" aria-hidden>
                        {Array.from({ length: 21 }).map((_, i) => (
                            <span key={i} className="pm-barra block w-[10px] rounded-full bg-primary" style={{ height: `${30 + ((i * 37) % 70)}%`, animationDelay: `${(i % 7) * 0.12}s` }} />
                        ))}
                    </div>
                    <p className="mt-8 text-4xl font-semibold">Escuchando…</p>
                </div>
            )
        case 'pensando':
            return (
                <div className="pm-entrada max-w-[80vw] text-center">
                    {vista.transcripcion && <p className="mb-8 text-[clamp(1.6rem,3.4vw,3rem)] font-medium leading-snug">“{vista.transcripcion}”</p>}
                    <div className="flex items-center justify-center gap-3" aria-label="Pensando">
                        {[0, 1, 2].map((i) => <span key={i} className="pm-punto h-4 w-4 rounded-full bg-primary" style={{ animationDelay: `${i * 0.2}s` }} />)}
                    </div>
                </div>
            )
        case 'respuesta':
            return (
                <div className={cn('pm-entrada max-w-[80vw] rounded-3xl border px-12 py-10 text-center', vista.kind === 'error' ? 'border-red-400/40 bg-red-500/10' : 'border-white/15 bg-white/5')}>
                    <p className="text-[clamp(1.6rem,3.4vw,3rem)] font-medium leading-snug">{vista.texto}</p>
                    {vista.opciones && vista.opciones.length > 0 && (
                        <ul className="mt-8 flex flex-wrap justify-center gap-3">
                            {vista.opciones.map((o) => <li key={o} className="rounded-full border border-white/20 bg-white/10 px-6 py-2 text-2xl">{o}</li>)}
                        </ul>
                    )}
                </div>
            )
        case 'paciente':
            // Con id: ficha resumida del paciente (TV dentro del consultorio). Sin id (servidor viejo): solo el aviso.
            if (vista.pacienteId) return <FichaPacienteTV pacienteId={vista.pacienteId} texto={vista.texto ?? ''} />
            return (
                <div className="pm-entrada max-w-[80vw] rounded-3xl border border-white/15 bg-white/5 px-12 py-10 text-center">
                    <p className="text-[clamp(1.6rem,3.4vw,3rem)] font-medium">{vista.texto}</p>
                </div>
            )
        case 'propuesta':
            return (
                <div className="pm-entrada max-w-[84vw] rounded-3xl border border-primary/50 bg-primary/10 px-12 py-10 text-center">
                    <p className="text-[clamp(1.6rem,3.4vw,3rem)] font-semibold leading-snug">{vista.texto}</p>
                    <p className="mt-6 text-xl text-white/55">Esperando confirmación…</p>
                </div>
            )
        case 'agenda':
            return <Lista titulo={fechaLarga(vista.fecha)} subtitulo={vista.texto} items={vista.items ?? []} />
        case 'ocupacion':
            return (
                <div className="pm-entrada w-full max-w-5xl">
                    <h2 className="mb-6 text-[clamp(2rem,4vw,3.5rem)] font-semibold">{fechaLarga(vista.fecha)}</h2>
                    {(vista.franjas ?? []).length === 0
                        ? <p className="text-3xl text-white/70">El día está libre.</p>
                        : <ul className="space-y-3">{vista.franjas!.map((f, i) => (
                            <li key={i} className="flex items-baseline gap-6 rounded-2xl border border-white/10 bg-white/5 px-8 py-4 text-3xl tabular-nums">
                                <span className="font-semibold">{f.desde} – {f.hasta}</span><span className="text-xl text-white/55">{f.profesional}</span>
                            </li>))}</ul>}
                </div>
            )
        case 'ejecutado':
            return (
                <div className="w-full max-w-5xl">
                    <div className="pm-entrada mb-8 flex items-center gap-6">
                        <span className="pm-check grid h-24 w-24 flex-none place-items-center rounded-full bg-emerald-500 text-white shadow-[0_0_60px_rgba(16,185,129,.45)]"><Check className="h-14 w-14" strokeWidth={3} aria-hidden /></span>
                        <p className="text-[clamp(1.8rem,3.6vw,3.2rem)] font-semibold leading-tight">{vista.texto}</p>
                    </div>
                    {vista.items && vista.items.length > 0 && <Lista titulo={fechaLarga(vista.fecha)} items={vista.items} compacta />}
                </div>
            )
    }
}

function Lista({ titulo, subtitulo, items, compacta }: { titulo: string; subtitulo?: string; items: ItemPublico[]; compacta?: boolean }) {
    return (
        <div className="pm-entrada w-full max-w-5xl">
            <h2 className={cn('font-semibold', compacta ? 'mb-4 text-3xl text-white/80' : 'mb-2 text-[clamp(2rem,4vw,3.5rem)]')}>{titulo}</h2>
            {subtitulo && !compacta && <p className="mb-6 text-xl text-white/50">{items.length === 0 ? 'No hay turnos.' : `${items.length} ${items.length === 1 ? 'turno' : 'turnos'}`}</p>}
            {items.length === 0
                ? <p className="text-3xl text-white/70">No hay turnos.</p>
                : <ul className="max-h-[55vh] space-y-3 overflow-hidden">
                    {items.slice(0, compacta ? 6 : 8).map((i, k) => (
                        <li key={`${i.hora}-${k}`} className={cn('flex items-center gap-6 rounded-2xl border px-8 py-4 transition', i.resaltado ? 'border-primary bg-primary/20 shadow-[0_0_50px_color-mix(in_oklab,var(--primary)_45%,transparent)]' : 'border-white/10 bg-white/5')}>
                            <span className="w-28 flex-none text-4xl font-semibold tabular-nums">{i.hora}</span>
                            <span className="min-w-0 flex-1 truncate text-3xl">{i.paciente}</span>
                            <span className="hidden max-w-[28%] truncate text-xl text-white/55 md:block">{[i.tratamiento, i.profesional].filter(Boolean).join(' · ')}</span>
                        </li>
                    ))}
                    {items.length > (compacta ? 6 : 8) && <li className="px-8 text-xl text-white/45">y {items.length - (compacta ? 6 : 8)} más…</li>}
                </ul>}
        </div>
    )
}

export type { EventoPantalla }
