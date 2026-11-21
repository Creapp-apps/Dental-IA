import type { ReactNode } from 'react'
import { headers } from 'next/headers'
import { ForceLightMode } from '@/components/landing-saas/ForceLightMode'
import { CapturaAtribucion } from '@/components/marketing/CapturaAtribucion'
import { BannerConsentimiento } from '@/components/marketing/BannerConsentimiento'
import { GtmScript } from '@/components/marketing/GtmScript'
import { resolveTenant } from '@/lib/tenant'

export default async function LandingLayout({ children }: { children: ReactNode }) {
    // Mismo patrón que reservar/page.tsx: host -> tenant (resolveTenant).
    let gtmContainerId: string | null = null
    try {
        const h = await headers()
        const rawHost = h.get('x-tenant-host') || h.get('host')
        const tenant = (await resolveTenant(rawHost)) as
            | { gtm_container_id?: string | null }
            | null
        gtmContainerId = tenant?.gtm_container_id ?? null
    } catch {
        // sin GTM: nunca romper el sitio público
    }

    return (
        <div 
            className="w-full max-w-full overflow-x-clip relative bg-white text-slate-900 min-h-screen"
            style={{ 
                fontFamily: "'Outfit', 'Inter', system-ui, sans-serif",
                overscrollBehaviorX: 'none'
            }}
        >
            <ForceLightMode />
            <CapturaAtribucion />
            <GtmScript gtmContainerId={gtmContainerId} />
            {children}
            <BannerConsentimiento />
        </div>
    )
}
