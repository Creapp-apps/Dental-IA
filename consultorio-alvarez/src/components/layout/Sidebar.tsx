'use client'

import { useState, useEffect, useTransition } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
    LayoutDashboard,
    Calendar,
    Users,
    CreditCard,
    Settings,
    LogOut,
    Menu,
    Sun,
    Moon,
    Plus,
    Clock,
    CalendarCheck,
    ArrowUpRight,
    MessageSquareText,
    PanelLeftClose,
    PanelLeftOpen,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { logoutAction } from '@/lib/actions/auth'
import { TenantLogo } from '@/components/ui/tenant-logo'
import { NotificationBell } from '@/components/layout/NotificationBell'
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from '@/components/ui/sheet'
import { useTheme } from 'next-themes'
import { createClient } from '@/lib/supabase/client'
import { OfflineSyncWidget } from '@/components/offline/OfflineSyncWidget'

const navItems = [
    { label: 'Dashboard', href: '/admin', icon: LayoutDashboard },
    { label: 'Agenda', href: '/agenda', icon: Calendar },
    { label: 'Pacientes', href: '/pacientes', icon: Users },
    { label: 'Mensajes', href: '/mensajes', icon: MessageSquareText },
    { label: 'Mis Pagos', href: '/mis-pagos', icon: CreditCard },
    { label: 'Configuración', href: '/configuracion', icon: Settings },
]

export interface TodaySummary {
    turnosHoy: number
    turnosConfirmados: number
    turnosPendientes: number
    proximoTurno?: {
        hora: string
        pacienteNombre: string
    } | null
}

interface SidebarProps {
    tenantId?: string
    userEmail?: string
    userRole?: string
    themeColor?: string
    logoConfig?: any
    showBillingAlert?: boolean
    todaySummary?: TodaySummary
}

function RealtimeClockWidget() {
    const [time, setTime] = useState<Date | null>(null)

    useEffect(() => {
        setTime(new Date())
        const timer = setInterval(() => setTime(new Date()), 1000)
        return () => clearInterval(timer)
    }, [])

    if (!time) {
        return (
            <div className="p-3.5 rounded-xl border border-sidebar-border bg-sidebar-accent/20 animate-pulse h-24 my-2" />
        )
    }

    // Formato 24 Horas estricto
    const hours = String(time.getHours()).padStart(2, '0')
    const minutes = String(time.getMinutes()).padStart(2, '0')
    const seconds = String(time.getSeconds()).padStart(2, '0')

    // Fecha en español formateada limpiamente
    const rawDay = time.toLocaleDateString('es-AR', { weekday: 'long' })
    const dayName = rawDay.charAt(0).toUpperCase() + rawDay.slice(1)
    const dayNumber = time.getDate()
    const rawMonth = time.toLocaleDateString('es-AR', { month: 'short' }).replace('.', '')
    const monthName = rawMonth.charAt(0).toUpperCase() + rawMonth.slice(1)
    const year = time.getFullYear()

    const formattedDate = `${dayName}, ${dayNumber} de ${monthName} ${year}`

    return (
        <div className="p-3.5 rounded-xl border border-sidebar-border bg-sidebar-accent/25 backdrop-blur-sm shadow-sm space-y-2 my-2">
            {/* Encabezado: Etiqueta e Indicador 24H */}
            <div className="flex items-center justify-between text-[10px] font-semibold text-sidebar-foreground/60 tracking-wider uppercase border-b border-sidebar-border/30 pb-1.5">
                <span className="flex items-center gap-1.5 text-sidebar-foreground/80">
                    <Clock className="h-3.5 w-3.5 text-primary shrink-0" />
                    <span>Hora Local</span>
                </span>
                <span className="text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20">
                    24H
                </span>
            </div>

            {/* Cuerpo: Hora 24h & Fecha en filas ordenadas */}
            <div className="space-y-1">
                <div className="flex items-baseline gap-1.5 font-mono tracking-tight font-extrabold text-sidebar-foreground">
                    <span className="text-3xl leading-none">{hours}:{minutes}</span>
                    <span className="text-xs text-sidebar-foreground/50 font-semibold font-mono animate-pulse">:{seconds}</span>
                </div>

                <p className="text-xs font-medium text-sidebar-foreground/80 truncate">
                    {formattedDate}
                </p>
            </div>
        </div>
    )
}

function TodaySummaryWidget({ summary }: { summary?: TodaySummary }) {
    const total = summary?.turnosHoy ?? 0
    const confirmados = summary?.turnosConfirmados ?? 0
    const pendientes = summary?.turnosPendientes ?? 0
    const proximo = summary?.proximoTurno

    return (
        <Link
            href="/agenda"
            className="block p-3.5 rounded-xl border border-sidebar-border bg-sidebar-accent/25 hover:bg-sidebar-accent/40 backdrop-blur-sm shadow-xs space-y-2.5 my-2 transition-all group cursor-pointer"
        >
            {/* Header con enlace */}
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <div className="h-6 w-6 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0 border border-primary/20">
                        <CalendarCheck className="h-3.5 w-3.5 text-primary" />
                    </div>
                    <span className="text-xs font-bold text-sidebar-foreground">Agenda de Hoy</span>
                </div>
                <span className="text-[10px] font-semibold text-primary group-hover:translate-x-0.5 transition-transform flex items-center gap-0.5">
                    Ver agenda <ArrowUpRight className="h-3 w-3" />
                </span>
            </div>

            {/* Métricas: Total, Confirmados, Pendientes */}
            <div className="grid grid-cols-3 gap-1.5">
                <div className="p-1.5 rounded-lg bg-background/60 border border-sidebar-border/40 text-center">
                    <p className="text-[9px] uppercase font-bold text-sidebar-foreground/60">Total</p>
                    <p className="text-sm font-extrabold text-sidebar-foreground leading-tight mt-0.5">{total}</p>
                </div>
                <div className="p-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-center">
                    <p className="text-[9px] uppercase font-bold text-emerald-600 dark:text-emerald-400">Listos</p>
                    <p className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400 leading-tight mt-0.5">{confirmados}</p>
                </div>
                <div className="p-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-center">
                    <p className="text-[9px] uppercase font-bold text-amber-600 dark:text-amber-400">Pend.</p>
                    <p className="text-sm font-extrabold text-amber-600 dark:text-amber-400 leading-tight mt-0.5">{pendientes}</p>
                </div>
            </div>

            {/* Próximo turno o estado */}
            {proximo ? (
                <div className="pt-1.5 flex items-center justify-between border-t border-sidebar-border/40 text-[10px] text-sidebar-foreground/80">
                    <span className="text-sidebar-foreground/60 font-medium">Próximo:</span>
                    <span className="font-semibold text-sidebar-foreground truncate max-w-[130px]" title={`${proximo.hora} - ${proximo.pacienteNombre}`}>
                        {proximo.hora} • {proximo.pacienteNombre}
                    </span>
                </div>
            ) : total > 0 ? (
                <div className="pt-1.5 flex items-center justify-between border-t border-sidebar-border/40 text-[10px] text-sidebar-foreground/60">
                    <span>Estado del día</span>
                    <span className="text-emerald-600 dark:text-emerald-400 font-medium">Completada</span>
                </div>
            ) : (
                <div className="pt-1.5 flex items-center justify-between border-t border-sidebar-border/40 text-[10px] text-sidebar-foreground/60">
                    <span>Sin turnos programados</span>
                </div>
            )}
        </Link>
    )
}

export function Sidebar({ tenantId, userEmail, userRole, themeColor, logoConfig, showBillingAlert, todaySummary }: SidebarProps) {
    const pathname = usePathname()
    const router = useRouter()
    const { theme, setTheme } = useTheme()
    const [mounted, setMounted] = useState(false)
    const [pendingPath, setPendingPath] = useState<string | null>(null)
    const [isPending, startTransition] = useTransition()
    const [isOpen, setIsOpen] = useState(false)
    const [pendingChatsCount, setPendingChatsCount] = useState(0)
    // Colapso del sidebar en desktop: arranca cerrado y se vuelve a cerrar en cada cambio de
    // sección (salvo el Dashboard), para que cada pantalla use todo el ancho. Para navegar se abre a mano con el botón.
    // El Dashboard (/admin) es la página de inicio: ahí el menú queda abierto.
    const [colapsado, setColapsado] = useState(pathname !== '/admin')

    const isProfesional = userRole === 'profesional'

    // El profesional también ve Pacientes, pero acotado a los suyos y sin datos
    // de contacto (lo aplican las queries y la ficha por rol).
    // Mensajes (bandeja de WhatsApp) es exclusivo de administración.
    // Diseño: docs/plans/2026-10-08-roles-y-permisos-design.md §9
    const itemsPrincipales = navItems
        .slice(0, 4)
        .filter(item => !(isProfesional && item.href === '/mensajes'))

    useEffect(() => {
        if (!tenantId) return
        // Mensajes es sólo de administración: el profesional no cuenta ni se
        // suscribe a las conversaciones de WhatsApp.
        if (isProfesional) return
        const supabase = createClient()

        const fetchPendingChats = async () => {
            const { count, error } = await supabase
                .from('whatsapp_conversaciones')
                .select('id', { count: 'exact', head: true })
                .eq('tenant_id', tenantId)
                .eq('estado', 'HUMANO_PENDIENTE')

            if (!error && typeof count === 'number') {
                setPendingChatsCount(count)
            }
        }

        fetchPendingChats()

        // Si el websocket de realtime cae (pestaña suspendida, red móvil), el
        // badge quedaría congelado con el último valor. Reconciliamos contra la
        // DB cada vez que la pestaña vuelve a estar visible o toma foco, y al
        // (re)suscribirse el canal.
        const refetchOnActive = () => {
            if (document.visibilityState === 'visible') fetchPendingChats()
        }
        document.addEventListener('visibilitychange', refetchOnActive)
        window.addEventListener('focus', refetchOnActive)

        const channel = supabase
            .channel(`sidebar-wa-${tenantId}`)
            .on(
                'postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: 'whatsapp_conversaciones',
                    filter: `tenant_id=eq.${tenantId}`
                },
                () => {
                    fetchPendingChats()
                }
            )
            .subscribe((status) => {
                if (status === 'SUBSCRIBED') fetchPendingChats()
            })

        return () => {
            document.removeEventListener('visibilitychange', refetchOnActive)
            window.removeEventListener('focus', refetchOnActive)
            supabase.removeChannel(channel)
        }
    }, [tenantId, isProfesional])

    useEffect(() => {
        setMounted(true)
        setPendingPath(null)
        setIsOpen(false)
        setColapsado(pathname !== '/admin')
    }, [pathname])

    function handleLogout() {
        startTransition(() => {
            logoutAction()
        })
    }

    function handleNuevoTurnoClick(e: React.MouseEvent) {
        setIsOpen(false)
        if (pathname === '/agenda' || pathname.startsWith('/agenda')) {
            e.preventDefault()
            window.dispatchEvent(new CustomEvent('open-nuevo-turno-modal'))
        }
    }

    const SidebarContent = () => (
        <>
            {/* Logo */}
            <div className="relative flex items-center justify-center px-4 py-2.5 border-b border-sidebar-border min-h-[3.75rem] shrink-0">
                <button
                    type="button"
                    onClick={() => setColapsado(prev => !prev)}
                    title="Ocultar menú"
                    aria-label="Ocultar menú lateral"
                    className="hidden lg:flex absolute right-2 top-2 h-7 w-7 items-center justify-center rounded-md text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-colors cursor-pointer"
                >
                    <PanelLeftClose className="h-4 w-4" />
                </button>
                <TenantLogo
                    config={logoConfig}
                    colorPrimary={themeColor}
                    fallbackName="Consultorio"
                    className="max-h-12 max-w-[200px]"
                />
            </div>

            {/* Quick Action Button */}
            <div className="px-3 pt-2.5 pb-1.5 shrink-0">
                <Link
                    href="/agenda?nuevo=true"
                    prefetch={true}
                    onClick={handleNuevoTurnoClick}
                    className="flex items-center justify-center gap-2 w-full rounded-lg px-3 py-2 text-sm font-semibold text-white shadow-md hover:shadow-lg transition-all hover:scale-[1.01] active:scale-[0.99] group cursor-pointer"
                    style={{ backgroundColor: themeColor || 'var(--sidebar-primary)' }}
                >
                    <Plus className="h-4 w-4 shrink-0 transition-transform group-hover:rotate-90 duration-300" />
                    <span>Nuevo Turno</span>
                </Link>
            </div>

            {/* Nav Menu */}
            <nav className="flex-1 px-3 py-3 overflow-y-auto space-y-4">
                {/* Categoría 1: MENÚ PRINCIPAL */}
                <div className="space-y-1">
                    <p className="text-[10px] font-bold tracking-wider text-sidebar-foreground/50 px-3 py-1 uppercase">
                        Principal
                    </p>
                    {itemsPrincipales.map((item) => {
                        const isActuallyActive = pathname === item.href || pathname.startsWith(item.href + '/')
                        const isOptimisticActive = pendingPath === item.href
                        const isActive = isActuallyActive || isOptimisticActive
                        const isWaiting = isOptimisticActive && !isActuallyActive

                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                prefetch={true}
                                onClick={() => {
                                    if (!isActuallyActive) setPendingPath(item.href)
                                }}
                                className={cn(
                                    'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all',
                                    isActive
                                        ? 'text-white shadow-sm font-semibold'
                                        : 'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
                                    isWaiting && 'opacity-80 animate-pulse'
                                )}
                                style={isActive ? { backgroundColor: themeColor || 'var(--sidebar-primary)' } : undefined}
                            >
                                <item.icon className="h-4 w-4 shrink-0" />
                                <span className="flex-1">{item.label}</span>
                                {item.href === '/mensajes' && pendingChatsCount > 0 && (
                                    <span className="ml-auto inline-flex items-center justify-center px-1.5 py-0.5 text-[10px] font-extrabold rounded-full bg-red-500 text-white shadow-xs animate-pulse">
                                        {pendingChatsCount > 9 ? '9+' : pendingChatsCount}
                                    </span>
                                )}
                            </Link>
                        )
                    })}
                </div>

                {/* Categoría 2: GESTIÓN & CONFIGURACIÓN (Solo para Admins y Superadmins) */}
                {!isProfesional && (
                    <div className="space-y-1">
                        <p className="text-[10px] font-bold tracking-wider text-sidebar-foreground/50 px-3 py-1 uppercase">
                            Gestión
                        </p>
                        {navItems.slice(4).map((item) => {
                            const isActuallyActive = pathname === item.href || pathname.startsWith(item.href + '/')
                            const isOptimisticActive = pendingPath === item.href
                            const isActive = isActuallyActive || isOptimisticActive
                            const isWaiting = isOptimisticActive && !isActuallyActive

                            return (
                                <Link
                                    key={item.href}
                                    href={item.href}
                                    prefetch={true}
                                    onClick={() => {
                                        if (!isActuallyActive) setPendingPath(item.href)
                                    }}
                                    className={cn(
                                        'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all',
                                        isActive
                                            ? 'text-white shadow-sm font-semibold'
                                            : 'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
                                        isWaiting && 'opacity-80 animate-pulse'
                                    )}
                                    style={isActive ? { backgroundColor: themeColor || 'var(--sidebar-primary)' } : undefined}
                                >
                                    <item.icon className="h-4 w-4 shrink-0" />
                                    <span className="flex-1">{item.label}</span>
                                    {item.href === '/mis-pagos' && showBillingAlert && (
                                        <span className="animate-breathing text-xs flex items-center justify-center select-none" title="Abono próximo a vencer">
                                            ⚠️
                                        </span>
                                    )}
                                </Link>
                            )
                        })}

                    </div>
                )}

                {/* Widget de Resumen Operativo de Hoy (Mini Agenda) */}
                <TodaySummaryWidget summary={todaySummary} />

                {/* Widget de Modo Offline y Sincronización Local */}
                <OfflineSyncWidget themeColor={themeColor} />

                {/* Widget de Hora & Fecha en Tiempo Real */}
                <RealtimeClockWidget />
            </nav>

            {/* Footer de Usuario */}
            <div className="border-t border-sidebar-border p-3 space-y-2.5 shrink-0 bg-sidebar-accent/10">
                {/* User Info Bar */}
                <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg bg-sidebar-accent/40 border border-sidebar-border/40">
                    <div className="h-8 w-8 rounded-full bg-sidebar-primary/20 text-sidebar-foreground flex items-center justify-center font-bold text-xs shrink-0 border border-sidebar-primary/30" style={themeColor ? { color: themeColor, borderColor: `${themeColor}40` } : undefined}>
                        {userEmail ? userEmail.charAt(0).toUpperCase() : 'U'}
                    </div>
                    <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-sidebar-foreground truncate" title={userEmail}>
                            {userEmail || 'Usuario'}
                        </p>
                        <div className="flex items-center gap-1.5 mt-0.5">
                            <span className={cn(
                                "text-[9px] font-semibold px-1.5 py-0.5 rounded uppercase tracking-wider",
                                isProfesional
                                    ? "bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20"
                                    : "bg-primary/10 text-primary border border-primary/20"
                            )}>
                                {isProfesional ? 'Profesional' : userRole === 'superadmin' ? 'Superadmin' : 'Admin'}
                            </span>
                            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1 font-medium">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 inline-block"></span>
                                En línea
                            </span>
                        </div>
                    </div>
                    <NotificationBell themeColor={themeColor} />
                </div>

                {/* Quick Actions Row */}
                <div className="grid grid-cols-2 gap-1.5">
                    <button
                        onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                        className="flex items-center justify-center gap-1.5 rounded-md py-1.5 px-2 text-xs font-medium text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-colors cursor-pointer border border-sidebar-border/40"
                        title="Cambiar tema"
                    >
                        {!mounted ? (
                            <div className="h-3.5 w-3.5 rounded-full bg-sidebar-foreground/20 animate-pulse shrink-0" />
                        ) : theme === 'dark' ? (
                            <>
                                <Sun className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                                <span>Claro</span>
                            </>
                        ) : (
                            <>
                                <Moon className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
                                <span>Oscuro</span>
                            </>
                        )}
                    </button>

                    <button
                        onClick={handleLogout}
                        disabled={isPending}
                        className="flex items-center justify-center gap-1.5 rounded-md py-1.5 px-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer disabled:opacity-50 border border-sidebar-border/40"
                        title="Cerrar sesión"
                    >
                        <LogOut className="h-3.5 w-3.5 shrink-0" />
                        <span>{isPending ? 'Salir…' : 'Salir'}</span>
                    </button>
                </div>
            </div>
        </>
    )

    return (
        <>
            {/* Mobile Top Nav */}
            <div id="mobile-top-nav" className="lg:hidden flex items-center justify-between p-4 border-b border-sidebar-border/50 bg-background/80 backdrop-blur-md w-full shrink-0">
                <div className="flex items-center gap-4">
                    <Sheet open={isOpen} onOpenChange={setIsOpen}>
                        <SheetTrigger className="p-1 -ml-1 rounded-md text-foreground hover:bg-sidebar-accent transition-colors">
                            <Menu className="h-6 w-6" />
                            <span className="sr-only">Toggle Menu</span>
                        </SheetTrigger>
                        <SheetContent side="left" className="p-0 w-72 bg-sidebar border-r border-sidebar-border flex flex-col pt-0 gap-0 text-sidebar-foreground">
                            <SheetTitle className="sr-only">Menú Principal</SheetTitle>
                            <SidebarContent />
                        </SheetContent>
                    </Sheet>
                    <div className="scale-90 origin-left">
                        <TenantLogo
                            config={logoConfig}
                            colorPrimary={themeColor}
                            fallbackName="Consultorio"
                            className="max-h-10 max-w-[180px]"
                        />
                    </div>
                </div>
            </div>

            {/* Desktop Sidebar */}
            <aside
                id="desktop-sidebar"
                className={cn(
                    'hidden lg:flex relative h-screen flex-col bg-sidebar shrink-0 text-sidebar-foreground overflow-hidden border-r border-sidebar-border transition-[width] duration-200 ease-out',
                    colapsado ? 'w-14' : 'w-64'
                )}
            >
                {/* Ancho fijo adentro: al colapsar el contenido no se re-acomoda, solo se recorta. */}
                <div
                    aria-hidden={colapsado}
                    className={cn('flex h-full w-64 shrink-0 flex-col', colapsado && 'invisible pointer-events-none')}
                >
                    <SidebarContent />
                </div>
                {/* Riel compacto: solo íconos, para navegar sin desplegar el menú. */}
                {colapsado && (
                    <div className="absolute inset-0 flex w-14 flex-col items-center gap-1 py-3">
                        <button
                            type="button"
                            onClick={() => setColapsado(false)}
                            title="Mostrar menú"
                            aria-label="Mostrar menú lateral"
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-colors cursor-pointer"
                        >
                            <PanelLeftOpen className="h-4 w-4" />
                        </button>

                        <Link
                            href="/agenda?nuevo=true"
                            prefetch={true}
                            onClick={handleNuevoTurnoClick}
                            title="Nuevo Turno"
                            aria-label="Nuevo Turno"
                            className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white shadow-md hover:shadow-lg transition-all active:scale-[0.97] cursor-pointer"
                            style={{ backgroundColor: themeColor || 'var(--sidebar-primary)' }}
                        >
                            <Plus className="h-4 w-4" />
                        </Link>

                        <nav className="mt-2 flex flex-1 flex-col items-center gap-1 overflow-y-auto overflow-x-hidden">
                            {[...itemsPrincipales, ...(isProfesional ? [] : navItems.slice(4))].map((item) => {
                                const isActuallyActive = pathname === item.href || pathname.startsWith(item.href + '/')
                                const isOptimisticActive = pendingPath === item.href
                                const isActive = isActuallyActive || isOptimisticActive
                                const isWaiting = isOptimisticActive && !isActuallyActive
                                const showChatsBadge = item.href === '/mensajes' && pendingChatsCount > 0
                                const showBilling = item.href === '/mis-pagos' && showBillingAlert

                                return (
                                    <Link
                                        key={item.href}
                                        href={item.href}
                                        prefetch={true}
                                        title={item.label}
                                        aria-label={item.label}
                                        onClick={() => {
                                            if (!isActuallyActive) setPendingPath(item.href)
                                        }}
                                        className={cn(
                                            'relative flex h-10 w-10 shrink-0 items-center justify-center rounded-lg transition-all',
                                            isActive
                                                ? 'text-white shadow-sm'
                                                : 'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
                                            isWaiting && 'opacity-80 animate-pulse'
                                        )}
                                        style={isActive ? { backgroundColor: themeColor || 'var(--sidebar-primary)' } : undefined}
                                    >
                                        <item.icon className="h-[18px] w-[18px]" />
                                        {showChatsBadge && (
                                            <span className="absolute -right-0.5 -top-0.5 inline-flex min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-extrabold leading-4 text-white animate-pulse">
                                                {pendingChatsCount > 9 ? '9+' : pendingChatsCount}
                                            </span>
                                        )}
                                        {showBilling && (
                                            <span className="absolute -right-0.5 -top-0.5 text-[10px] leading-none select-none" title="Abono próximo a vencer">⚠️</span>
                                        )}
                                    </Link>
                                )
                            })}
                        </nav>

                        <div className="flex flex-col items-center gap-1 border-t border-sidebar-border pt-2">
                            <NotificationBell themeColor={themeColor} compact />
                            <button
                                type="button"
                                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                                title="Cambiar tema"
                                aria-label="Cambiar tema"
                                className="flex h-9 w-9 items-center justify-center rounded-lg text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-colors cursor-pointer"
                            >
                                {!mounted ? (
                                    <div className="h-3.5 w-3.5 rounded-full bg-sidebar-foreground/20 animate-pulse" />
                                ) : theme === 'dark' ? (
                                    <Sun className="h-4 w-4 text-amber-500" />
                                ) : (
                                    <Moon className="h-4 w-4 text-indigo-400" />
                                )}
                            </button>
                            <button
                                type="button"
                                onClick={handleLogout}
                                disabled={isPending}
                                title="Cerrar sesión"
                                aria-label="Cerrar sesión"
                                className="flex h-9 w-9 items-center justify-center rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer disabled:opacity-50"
                            >
                                <LogOut className="h-4 w-4" />
                            </button>
                        </div>
                    </div>
                )}
            </aside>
        </>
    )
}
