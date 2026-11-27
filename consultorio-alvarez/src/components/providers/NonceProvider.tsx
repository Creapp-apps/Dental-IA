'use client'

import { createContext, useContext, type ReactNode } from 'react'

/**
 * Hace disponible el nonce de CSP (finding #8, CSP con nonce) a cualquier client
 * component, sin threading manual. El root layout (server) lee `x-nonce` del
 * request —que el proxy inyecta— y lo pasa acá. Scripts de terceros client-side
 * (GTM, Turnstile) leen el nonce con useNonce() para que `strict-dynamic` los
 * confíe.
 */
const NonceContext = createContext<string | null>(null)

export function NonceProvider({
    nonce,
    children,
}: {
    nonce: string | null
    children: ReactNode
}) {
    return <NonceContext.Provider value={nonce}>{children}</NonceContext.Provider>
}

export function useNonce(): string | null {
    return useContext(NonceContext)
}
