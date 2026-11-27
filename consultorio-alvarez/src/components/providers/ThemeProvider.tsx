'use client'

import { ThemeProvider as NextThemesProvider } from 'next-themes'
import type { ReactNode } from 'react'
import { useNonce } from '@/components/providers/NonceProvider'

export function ThemeProvider({ children }: { children: ReactNode }) {
    // next-themes inyecta un <script> anti-flash inline; bajo CSP con nonce +
    // strict-dynamic hay que pasarle el nonce o el navegador lo bloquea (flash
    // de tema). El nonce viene del NonceProvider (seteado en el root layout).
    const nonce = useNonce()
    return (
        <NextThemesProvider
            attribute="class"
            defaultTheme="dark"
            enableSystem={true}
            disableTransitionOnChange={false}
            nonce={nonce ?? undefined}
        >
            {children}
        </NextThemesProvider>
    )
}
