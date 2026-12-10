import { redirect } from 'next/navigation'
import { requireActor } from '@/lib/auth/actor'
import { createAdminClient } from '@/lib/supabase/admin'
import { generateTenantCssTheme } from '@/lib/theme'
import { PantallaMuela } from '@/components/muela/PantallaMuela'

export const dynamic = 'force-dynamic'

// /pantalla — espejo de Muela para la TV/monitor del consultorio.
// v1: la TV inicia sesión UNA vez con un usuario del consultorio y la sesión queda persistente.
// (Vincular por código/QR sin usuario queda para la v2.) Solo se ve con el add-on activo.
export default async function PantallaPage() {
    const guard = await requireActor()
    if (!guard.ok) redirect('/login')

    const admin = createAdminClient()
    const { data: tenant } = await admin
        .from('tenants')
        .select('id, nombre, logo_url, color_primario, addon_muela')
        .eq('id', guard.actor.tenantId)
        .maybeSingle()

    if (!tenant?.addon_muela) {
        return (
            <main className="grid h-full place-items-center p-8 text-center">
                <p className="max-w-md text-xl text-white/70">Muela no está habilitado en este consultorio.</p>
            </main>
        )
    }

    const tema = generateTenantCssTheme(tenant.color_primario || '#2563eb')
    return (
        <>
            <style dangerouslySetInnerHTML={{ __html: tema }} />
            <PantallaMuela tenantId={tenant.id} nombre={tenant.nombre ?? 'Consultorio'} logoUrl={tenant.logo_url ?? null} />
        </>
    )
}
