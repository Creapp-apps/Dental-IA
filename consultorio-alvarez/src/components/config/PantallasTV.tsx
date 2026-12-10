'use client'

// Tarjeta "Pantallas de la sala" de Configuración → Muela: lista las teles vinculadas (modo TV), permite desvincularlas y
// vincular una escribiendo el código (respaldo si no se puede escanear el QR). Muestra la dirección exacta que hay que
// abrir en la tele: la del host con el que el administrador tiene su sesión.
import { useCallback, useEffect, useState, useTransition } from 'react'
import { Monitor } from 'lucide-react'
import { glassAlert } from '@/components/ui/glass-alert'
import { desvincularPantallaTV, listarPantallasTV, vincularPantallaTV, type PantallaTV } from '@/lib/actions/muela-tv'
import { textoVistoHace } from '@/lib/muela/tv-texto'

export function PantallasTV({ host, pantallasIniciales }: { host: string | null; pantallasIniciales?: PantallaTV[] }) {
    const [pantallas, setPantallas] = useState<PantallaTV[] | null>(pantallasIniciales ?? null)
    const [error, setError] = useState<string | null>(null)
    const [codigo, setCodigo] = useState('')
    const [nombre, setNombre] = useState('')
    const [isPending, startTransition] = useTransition()

    const cargar = useCallback(async () => {
        const r = await listarPantallasTV()
        if ('pantallas' in r) { setPantallas(r.pantallas); setError(null) } else setError(r.error)
    }, [])
    useEffect(() => { if (!pantallasIniciales) void cargar() }, [cargar, pantallasIniciales])

    function vincular() {
        startTransition(async () => {
            const r = await vincularPantallaTV(codigo, nombre)
            if ('error' in r) { glassAlert.error({ title: 'No se pudo vincular', description: r.error }); return }
            glassAlert.success({ title: 'Pantalla vinculada', description: `"${r.nombre}" ya está lista.` })
            setCodigo(''); setNombre('')
            await cargar()
        })
    }
    function desvincular(p: PantallaTV) {
        if (!window.confirm(`¿Desvincular "${p.nombre}"? La tele va a pedir vincularse de nuevo.`)) return
        startTransition(async () => {
            const r = await desvincularPantallaTV(p.id)
            if ('error' in r) { glassAlert.error({ title: 'No se pudo desvincular', description: r.error }); return }
            await cargar()
        })
    }

    const ahora = new Date()
    return (
        <div className="glass space-y-4 rounded-xl p-4 sm:p-5">
            <div className="space-y-1">
                <p className="flex items-center text-sm font-semibold text-foreground"><Monitor className="mr-2 h-4 w-4" aria-hidden />Pantallas de la sala</p>
                <p className="max-w-prose text-xs text-muted-foreground">
                    Mostrá en la tele del consultorio lo que le pedís a Muela. En la tele abrí esta dirección y escaneá el código QR con tu celular:
                </p>
                <p className="mt-1 font-mono text-sm font-semibold text-foreground">{host ? `${host}/tv` : 'tu-dirección/tv'}</p>
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}
            {pantallas === null ? (
                <p className="text-sm text-muted-foreground">Cargando las pantallas…</p>
            ) : pantallas.length === 0 ? (
                <p className="text-sm text-muted-foreground">Todavía no hay pantallas vinculadas.</p>
            ) : (
                <ul className="divide-y divide-border">
                    {pantallas.map((p) => (
                        <li key={p.id} className="flex items-center justify-between py-2">
                            <div>
                                <p className="text-sm font-medium text-foreground">{p.nombre}</p>
                                <p className="text-xs text-muted-foreground">visto {textoVistoHace(p.ultimoVisto, ahora)}</p>
                            </div>
                            <button type="button" disabled={isPending} onClick={() => desvincular(p)} className="cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium text-destructive hover:bg-destructive/10 disabled:opacity-60">
                                Desvincular
                            </button>
                        </li>
                    ))}
                </ul>
            )}

            <div className="space-y-2 border-t border-border pt-4">
                <p className="text-xs text-muted-foreground">¿No podés escanear el QR? Escribí el código que muestra la tele:</p>
                <div className="flex flex-wrap items-end gap-2">
                    <input name="codigo" value={codigo} onChange={(e) => setCodigo(e.target.value)} maxLength={12} placeholder="ABCD EFGH" aria-label="Código de la tele" className="w-36 rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm uppercase" />
                    <input name="nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={40} placeholder="Nombre (ej. Sala 1)" aria-label="Nombre de la pantalla" className="w-48 rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                    <button type="button" disabled={isPending || !codigo.trim()} onClick={vincular} className="cursor-pointer rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60">
                        Vincular
                    </button>
                </div>
            </div>
        </div>
    )
}
