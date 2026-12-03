import type { ReactNode } from 'react'
import { headers } from 'next/headers'
import { ForceLightMode } from '@/components/landing-saas/ForceLightMode'
import { CapturaAtribucion } from '@/components/marketing/CapturaAtribucion'
import { BannerConsentimiento } from '@/components/marketing/BannerConsentimiento'
import { GtmScript } from '@/components/marketing/GtmScript'
import { resolveTenant } from '@/lib/tenant'
import { enReceso, hoyEnAR } from '@/lib/receso/receso-core'
import { RecesoScreen } from '@/components/receso/RecesoScreen'
import { promoVigente } from '@/lib/promociones/promo-core'
import { PromoModal, type PromoModalProps } from '@/components/promociones/PromoModal'

export default async function LandingLayout({ children }: { children: ReactNode }) {
    // Mismo patrón que reservar/page.tsx: host -> tenant (resolveTenant).
    let gtmContainerId: string | null = null
    let receso: {
        titulo: string | null
        mensaje: string | null
        desde: string | null
        hasta: string | null
        logoUrl: string | null
    } | null = null
    let promo: PromoModalProps | null = null
    try {
        const h = await headers()
        const rawHost = h.get('x-tenant-host') || h.get('host')
        const tenant = (await resolveTenant(rawHost)) as
            | {
                  gtm_container_id?: string | null
                  receso_desde?: string | null
                  receso_hasta?: string | null
                  receso_titulo?: string | null
                  receso_mensaje?: string | null
                  logo_url?: string | null
                  slug?: string | null
                  promo_activa?: boolean | null
                  promo_titulo?: string | null
                  promo_descripcion?: string | null
                  promo_condiciones?: string | null
                  promo_desde?: string | null
                  promo_hasta?: string | null
                  promo_imagen_url?: string | null
                  promo_cta_texto?: string | null
              }
            | null
        gtmContainerId = tenant?.gtm_container_id ?? null
        if (
            tenant &&
            enReceso({ desde: tenant.receso_desde, hasta: tenant.receso_hasta }, hoyEnAR())
        ) {
            receso = {
                titulo: tenant.receso_titulo ?? null,
                mensaje: tenant.receso_mensaje ?? null,
                desde: tenant.receso_desde ?? null,
                hasta: tenant.receso_hasta ?? null,
                logoUrl: tenant.logo_url ?? null,
            }
        } else if (
            tenant?.slug &&
            tenant.promo_titulo &&
            tenant.promo_desde &&
            tenant.promo_hasta &&
            promoVigente(
                { activa: tenant.promo_activa, desde: tenant.promo_desde, hasta: tenant.promo_hasta },
                hoyEnAR()
            )
        ) {
            promo = {
                slug: tenant.slug,
                titulo: tenant.promo_titulo,
                descripcion: tenant.promo_descripcion ?? null,
                condiciones: tenant.promo_condiciones ?? null,
                desde: tenant.promo_desde,
                hasta: tenant.promo_hasta,
                imagenUrl: tenant.promo_imagen_url ?? null,
                ctaTexto: tenant.promo_cta_texto ?? null,
            }
        }
    } catch {
        // sin GTM / sin receso / sin promo (sitio ABIERTO): nunca romper el sitio público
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
            {receso ? (
                <RecesoScreen
                    titulo={receso.titulo}
                    mensaje={receso.mensaje}
                    desde={receso.desde}
                    hasta={receso.hasta}
                    logoUrl={receso.logoUrl}
                />
            ) : (
                children
            )}
            {promo && <PromoModal {...promo} />}
            <BannerConsentimiento />
        </div>
    )
}
