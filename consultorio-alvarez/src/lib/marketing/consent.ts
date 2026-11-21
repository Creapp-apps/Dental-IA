export type ConsentState = { analytics: boolean; ads: boolean }

export const COOKIE_CONSENT = 'da_consent'

export function consentPorDefecto(): ConsentState {
    return { analytics: false, ads: false }
}

/** Parsea la cookie da_consent. Ausente o inválida -> todo denegado. */
export function leerConsent(raw: string | null): ConsentState {
    if (!raw) return consentPorDefecto()
    try {
        const p = JSON.parse(raw)
        return { analytics: p?.analytics === true, ads: p?.ads === true }
    } catch {
        return consentPorDefecto()
    }
}

/** Mapea el estado a los 4 parámetros de Consent Mode v2. */
export function aConsentMode(c: ConsentState) {
    return {
        analytics_storage: c.analytics ? 'granted' : 'denied',
        ad_storage: c.ads ? 'granted' : 'denied',
        ad_user_data: c.ads ? 'granted' : 'denied',
        ad_personalization: c.ads ? 'granted' : 'denied',
    } as const
}
