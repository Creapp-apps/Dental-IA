'use client'

// Formulario de la página /muela/vincular: el administrador confirma el código que ve en la tele y le pone un nombre.
import { useState, useTransition } from 'react'
import { vincularPantallaTV } from '@/lib/actions/muela-tv'

export function VincularPantallaForm({ codigo }: { codigo: string }) {
    const [nombre, setNombre] = useState('Pantalla')
    const [resultado, setResultado] = useState<{ ok: boolean; texto: string } | null>(null)
    const [isPending, startTransition] = useTransition()

    function vincular() {
        startTransition(async () => {
            const r = await vincularPantallaTV(codigo, nombre)
            setResultado('error' in r ? { ok: false, texto: r.error } : { ok: true, texto: 'Listo, la pantalla quedó vinculada.' })
        })
    }

    if (resultado?.ok) {
        return <p className="rounded-xl bg-emerald-500/10 px-4 py-3 text-sm font-medium text-emerald-600" role="status">{resultado.texto}</p>
    }
    return (
        <div className="space-y-3">
            <label className="block text-sm font-medium text-foreground" htmlFor="nombre-pantalla">Nombre de la pantalla</label>
            <input
                id="nombre-pantalla"
                name="nombre"
                value={nombre}
                maxLength={40}
                onChange={(e) => setNombre(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
            />
            <button
                type="button"
                disabled={isPending}
                onClick={vincular}
                className="w-full cursor-pointer rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-60"
            >
                {isPending ? 'Vinculando…' : 'Vincular'}
            </button>
            {resultado && !resultado.ok && <p className="text-sm text-destructive" role="alert">{resultado.texto}</p>}
        </div>
    )
}
