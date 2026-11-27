'use client'

import { useEffect, useRef } from 'react'
import Script from 'next/script'
import { useNonce } from '@/components/providers/NonceProvider'

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY

type TurnstileApi = {
    render: (
        el: HTMLElement,
        opts: {
            sitekey: string
            callback?: (token: string) => void
            'error-callback'?: () => void
            'expired-callback'?: () => void
            theme?: 'light' | 'dark' | 'auto'
        }
    ) => string
    remove: (id: string) => void
}

/**
 * Widget de Cloudflare Turnstile (finding #6). Sólo renderiza si hay site key
 * (NEXT_PUBLIC_TURNSTILE_SITE_KEY); sin ella no muestra nada → el form funciona
 * igual (fail-open). Al resolverse llama onToken(token); además el widget deja
 * un hidden input `cf-turnstile-response` dentro del <form> contenedor, por si
 * el envío usa FormData.
 *
 * El <Script> lleva el nonce de CSP para que `strict-dynamic` lo confíe.
 */
export function TurnstileWidget({
    onToken,
    className,
    theme = 'auto',
}: {
    onToken?: (token: string) => void
    className?: string
    theme?: 'light' | 'dark' | 'auto'
}) {
    const nonce = useNonce()
    const ref = useRef<HTMLDivElement>(null)
    const widgetId = useRef<string | null>(null)

    useEffect(() => {
        if (!SITE_KEY) return
        let cancelado = false
        let timer: ReturnType<typeof setInterval> | null = null

        const montar = () => {
            const ts = (window as unknown as { turnstile?: TurnstileApi }).turnstile
            if (!ts || !ref.current || cancelado || widgetId.current) return
            widgetId.current = ts.render(ref.current, {
                sitekey: SITE_KEY,
                theme,
                callback: (token: string) => onToken?.(token),
                'error-callback': () => onToken?.(''),
                'expired-callback': () => onToken?.(''),
            })
        }

        if ((window as unknown as { turnstile?: TurnstileApi }).turnstile) {
            montar()
        } else {
            timer = setInterval(() => {
                if ((window as unknown as { turnstile?: TurnstileApi }).turnstile) {
                    if (timer) clearInterval(timer)
                    montar()
                }
            }, 200)
        }

        return () => {
            cancelado = true
            if (timer) clearInterval(timer)
        }
    }, [onToken, theme])

    if (!SITE_KEY) return null

    return (
        <>
            <Script
                src="https://challenges.cloudflare.com/turnstile/v0/api.js"
                strategy="afterInteractive"
                nonce={nonce ?? undefined}
            />
            <div ref={ref} className={className} />
        </>
    )
}
