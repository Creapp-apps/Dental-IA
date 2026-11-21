'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { aConsentMode, COOKIE_CONSENT, type ConsentState } from '@/lib/marketing/consent'

const DIAS = 180

function leerCookieRaw(): string | null {
    try {
        const par = document.cookie.split('; ').find((c) => c.startsWith(`${COOKIE_CONSENT}=`))
        return par ? decodeURIComponent(par.slice(COOKIE_CONSENT.length + 1)) : null
    } catch {
        return null
    }
}

function guardar(c: ConsentState): void {
    try {
        document.cookie = `${COOKIE_CONSENT}=${encodeURIComponent(JSON.stringify(c))}; max-age=${DIAS * 24 * 60 * 60}; path=/; SameSite=Lax`
    } catch {
        // cookies bloqueadas: se ignora
    }
    try {
        const w = window as unknown as { gtag?: (...a: unknown[]) => void }
        if (typeof w.gtag === 'function') w.gtag('consent', 'update', aConsentMode(c))
    } catch {
        // nunca romper el render público
    }
}

export function BannerConsentimiento() {
    const [visible, setVisible] = useState(false)

    useEffect(() => {
        setVisible(leerCookieRaw() === null)
    }, [])

    if (!visible) return null

    const decidir = (c: ConsentState) => {
        guardar(c)
        setVisible(false)
    }

    return (
        <div
            role="dialog"
            aria-label="Aviso de cookies"
            className="fixed inset-x-0 bottom-0 z-[100] p-3 sm:p-4"
        >
            <div className="mx-auto flex max-w-3xl flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700 shadow-xl sm:flex-row sm:items-center">
                <p className="flex-1">
                    Usamos cookies para medir cómo se usa el sitio y mejorar nuestra publicidad. Podés aceptarlas o rechazarlas.{' '}
                    <Link href="/cookies" className="underline">Más info</Link>
                </p>
                <div className="flex gap-2 sm:shrink-0">
                    <button
                        type="button"
                        onClick={() => decidir({ analytics: false, ads: false })}
                        className="flex-1 rounded-lg border border-slate-300 px-4 py-2 font-medium hover:bg-slate-50"
                    >
                        Rechazar
                    </button>
                    <button
                        type="button"
                        onClick={() => decidir({ analytics: true, ads: true })}
                        className="flex-1 rounded-lg bg-slate-900 px-4 py-2 font-medium text-white hover:bg-slate-700"
                    >
                        Aceptar
                    </button>
                </div>
            </div>
        </div>
    )
}
