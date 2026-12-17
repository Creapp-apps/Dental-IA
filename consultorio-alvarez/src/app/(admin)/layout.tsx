import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { resolveTenant } from '@/lib/tenant'
import { createClient } from '@/lib/supabase/server'
import { Sidebar } from '@/components/layout/Sidebar'

import { AdminBackground } from '@/components/ui/admin-background'
import { getLandingConfigAdmin } from '@/lib/actions/landing'
import { NotificationProvider } from '@/components/providers/NotificationProvider'
import { ChatAtencionAlert } from '@/components/providers/ChatAtencionAlert'
import { TurnoWebAlert } from '@/components/providers/TurnoWebAlert'
import { MuelaAsistente } from '@/components/muela/MuelaAsistente'
import { getCurrentTenant, getCurrentUsuario, getTodayOperationalSummary } from '@/lib/supabase/queries'
import { getBillingConfig } from '@/lib/actions/billing'
import { BillingGuard } from '@/components/providers/BillingGuard'
import { NumpadTabProvider } from '@/components/providers/NumpadTabProvider'
import { esEmailSuperadmin } from '@/lib/auth/superadmins'
import { generateTenantCssTheme } from '@/lib/theme'
import { SessionResumeHandler } from '@/components/providers/SessionResumeHandler'
import { BillingDueModalToast } from '@/components/billing/BillingDueModalToast'

const MUELA_VISIBLE = false

// El título de la pestaña debe ser el del consultorio del usuario logueado,
// no el de la raíz: con varios consultorios en producción, un título fijo
// muestra el nombre de otra clínica sobre el panel correcto.
export async function generateMetadata(): Promise<Metadata> {
    const tenant = await getCurrentTenant()
    const nombre = tenant?.nombre?.trim()

    if (!nombre) {
        return { title: 'Panel de Administración | Dental-IA' }
    }

    return {
        title: {
            default: `${nombre} - Panel`,
            template: `%s · ${nombre}`,
        },
    }
}

export default async function AdminLayout({
    children,
}: {
    children: React.ReactNode
}) {
    // Segunda línea de defensa (el middleware es la primera)
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
        redirect('/login')
    }

    const [usuario, todaySummary, config, tenantActual] = await Promise.all([
        getCurrentUsuario(),
        getTodayOperationalSummary(),
        getLandingConfigAdmin(),
        getCurrentTenant()
    ])

    if (!usuario) {
        redirect(`/api/auth/logout?redirectTo=/login`)
    }

    // Obtener la configuración de cobros/abono para verificar suspensiones
    const billing = await getBillingConfig(usuario.tenant_id)
    const settings = billing?.settings

    let isBlocked = false
    let showSidebarAlert = false
    let diffDays = 999

    // Avisos de vencimiento (banner/alerta/modal) on/off por tenant (superadmin).
    // La suspensión real (isBlocked) no depende de este flag.
    const avisosVencimientoActivos = settings?.avisos_vencimiento_activos !== false

    const headersList = await headers()
    const rawHost = headersList.get('x-tenant-host') || headersList.get('host')
    const cleanHost = rawHost ? rawHost.split(':')[0].toLowerCase() : ''
    const isLocalhost = 
        cleanHost === 'localhost' || 
        cleanHost === '127.0.0.1' || 
        cleanHost.startsWith('192.168.') || 
        cleanHost.startsWith('10.') || 
        cleanHost.startsWith('172.') || 
        cleanHost.endsWith('.local') || 
        cleanHost.endsWith('.vercel.app')

    const isSuperadmin = usuario.rol === 'superadmin' || esEmailSuperadmin(user.email)

    if (!isLocalhost && !isSuperadmin) {
        const requestedTenant = await resolveTenant(rawHost)
        if (requestedTenant && requestedTenant.custom_domain && usuario.tenant_id !== requestedTenant.id) {
            redirect(`/login?slug=${requestedTenant.slug}&error=${encodeURIComponent(`Tenés una sesión activa de otro consultorio. Iniciá sesión con tu cuenta de ${requestedTenant.nombre}.`)}`)
        }
    }

    if (settings?.fecha_vencimiento && !isSuperadmin) {
        const today = new Date()
        today.setHours(0, 0, 0, 0)
        
        const [year, month, day] = settings.fecha_vencimiento.split('-').map(Number)
        const expiry = new Date(year, month - 1, day)
        expiry.setHours(0, 0, 0, 0)

        const diffTime = expiry.getTime() - today.getTime()
        diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24))

        const hasActivePayment = settings.estado === 'ACTIVO'

        // Bloqueo: si pasó la fecha y no pagó, o estado suspendido/vencido
        const expired = diffDays < 0 && !hasActivePayment
        const suspended = settings.estado === 'SUSPENDIDO' || settings.estado === 'VENCIDO'

        isBlocked = expired || suspended
        // Mostrar alerta en sidebar si faltan 7 días o menos, o está vencido.
        // Respeta el switch del superadmin: si los avisos están desactivados para
        // este tenant, no se muestra el nag (la suspensión real sigue vigente).
        showSidebarAlert = avisosVencimientoActivos && diffDays <= 7
    }

    // Inyectamos el tema CSS dinámico armonizado para toda la suite de componentes
    // (inputs, selects, popovers, modales, checkboxes, tooltips)
    const primaryStr = config?.color_primary || '#2563eb'
    const customStyle = generateTenantCssTheme(primaryStr)

    return (
        <>
            <style dangerouslySetInnerHTML={{ __html: customStyle }} />
            <div id="admin-layout-root" className="flex h-screen overflow-hidden bg-background relative selection:bg-primary/30 flex-col lg:flex-row">
                <AdminBackground colorHex={primaryStr} />
                <div className="relative z-10 flex w-full h-full flex-col lg:flex-row">
                    <NotificationProvider tenantId={usuario.tenant_id}>
                        <SessionResumeHandler themeColor={primaryStr} />
                        <ChatAtencionAlert tenantId={usuario.tenant_id} />
                        <TurnoWebAlert tenantId={usuario.tenant_id} />
                        {/* Muela (asistente de voz) oculto: la función todavía no está lista. Reactivar con MUELA_VISIBLE = true. */}
                        {MUELA_VISIBLE && tenantActual?.addon_muela && <MuelaAsistente />}
                        {avisosVencimientoActivos && (
                            <BillingDueModalToast
                                tenantId={usuario.tenant_id}
                                clinicName={config?.logo_config?.text || 'Consultorio'}
                                fechaVencimiento={settings?.fecha_vencimiento || ''}
                                montoAbono={settings?.monto_abono || 0}
                                isSuperadmin={Boolean(isSuperadmin)}
                                diffDays={diffDays}
                                themeColor={primaryStr}
                            />
                        )}
                        <Sidebar 
                            tenantId={usuario.tenant_id}
                            userEmail={user.email} 
                            userRole={usuario.rol}
                            themeColor={primaryStr} 
                            logoConfig={config?.logo_config} 
                            showBillingAlert={showSidebarAlert}
                            todaySummary={todaySummary}
                        />
                        <main className="flex-1 overflow-y-auto">
                            <div className="min-h-full p-4 sm:p-6 lg:p-8 overflow-x-hidden">
                                <BillingGuard isBlocked={isBlocked}>
                                    <NumpadTabProvider>
                                        {children}
                                    </NumpadTabProvider>
                                </BillingGuard>
                            </div>
                        </main>
                    </NotificationProvider>
                </div>
            </div>
        </>
    )
}

