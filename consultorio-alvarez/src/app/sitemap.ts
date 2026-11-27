import type { MetadataRoute } from 'next'
import { headers } from 'next/headers'

export const dynamic = 'force-dynamic'

/**
 * Sitemap dinámico por host (finding #8). Cada tenant corre en su propio dominio,
 * así que emitimos las URLs públicas del host que pide el request, no una lista
 * fija de un solo dominio. No incluye /admin, /superadmin ni /portal (privados,
 * ya bloqueados en robots.txt).
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const h = await headers()
    const host = h.get('host') || 'www.dentalia.com.ar'
    const proto = h.get('x-forwarded-proto') || 'https'
    const base = `${proto}://${host}`
    const now = new Date()

    return [
        { url: `${base}/`, lastModified: now, changeFrequency: 'weekly', priority: 1 },
        { url: `${base}/reservar`, lastModified: now, changeFrequency: 'weekly', priority: 0.8 },
    ]
}
