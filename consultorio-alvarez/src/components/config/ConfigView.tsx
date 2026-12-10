'use client'

import { useState, useTransition, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import { Building2, Users, CreditCard, Clock, CalendarCheck, Save, Plus, Check, X, Pencil, Globe, Blocks, Camera, Trash, Key, Volume2, ChevronDown, ChevronUp, Stethoscope, Sparkles, MapPin, Mail, Phone, Info, Sun, Moon, Eye, EyeOff, SlidersHorizontal, AlertTriangle, Banknote, Megaphone, Mic } from 'lucide-react'
import { GlassButton } from '@/components/ui/glass-button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import {
    actualizarTenant, actualizarHorarios,
    crearProfesional, actualizarProfesional, toggleProfesionalEstado, toggleProfesionalVisibleWeb, eliminarProfesional,
    crearObraSocial, toggleObraSocial, actualizarObraSocial, eliminarObraSocial,
    crearTipoTratamiento, toggleTipoTratamiento,
    actualizarTipoTratamiento, eliminarTipoTratamiento, importarTiposTratamiento,
} from '@/lib/actions/config'
import { glassAlert } from '@/components/ui/glass-alert'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { RecesoSection } from '@/components/config/RecesoSection'
import { PromocionesSection } from '@/components/config/PromocionesSection'
import { TabMiWeb } from '@/components/config/TabMiWeb'
import { TabIntegraciones } from '@/components/config/TabIntegraciones'
import type { LandingConfig } from '@/lib/types/landing'
import { createClient } from '@/lib/supabase/client'
import { rutaTenant } from '@/lib/storage/rutas'
import { actualizarMuelaProfesionalesAgendan, getUsoMuela } from '@/lib/actions/muela'
import { PantallasTV } from '@/components/config/PantallasTV'
import type { ResumenUso } from '@/lib/muela/uso-core'
import { AvatarCropperModal } from '@/components/ui/avatar-cropper'
import { Calendar } from '@/components/ui/calendar'
import { es } from 'react-day-picker/locale'

type TabId = 
    | 'consultorio' 
    | 'tratamientos' 
    | 'profesionales' 
    | 'obras_sociales' 
    | 'horarios' 
    | 'reservas_online'
    | 'sonidos'
    | 'pagos'
    | 'mi_web'
    | 'promociones'
    | 'integraciones'
    | 'muela'

interface NavItem {
    id: TabId
    label: string
    shortLabel: string
    icon: any
    desc: string
    badge?: number
}

interface NavCategory {
    category: string
    items: NavItem[]
}

const DIA_LABEL = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']

interface ConfigViewProps {
    tenant: any
    profesionales: any[]
    obrasSociales: any[]
    tiposTratamiento: any[]
    integrations: any[]
    landingConfig: LandingConfig | null
    slug: string
}

export function ConfigView({ tenant, profesionales, obrasSociales, tiposTratamiento, integrations, landingConfig, slug }: ConfigViewProps) {
    const [tab, setTab] = useState<TabId>('consultorio')
    const router = useRouter()

    const navCategories: NavCategory[] = [
        {
            category: 'General',
            items: [
                { id: 'consultorio', label: 'Datos del Consultorio', shortLabel: 'Consultorio', icon: Building2, desc: 'Identidad, CUIT y contacto' },
                { id: 'tratamientos', label: 'Tipos de Tratamiento', shortLabel: 'Tratamientos', icon: Stethoscope, desc: 'Prestaciones y duraciones', badge: tiposTratamiento.length },
            ]
        },
        {
            category: 'Equipo y Coberturas',
            items: [
                { id: 'profesionales', label: 'Profesionales', shortLabel: 'Equipo', icon: Users, desc: 'Odontólogos y matrículas', badge: profesionales.length },
                { id: 'obras_sociales', label: 'Obras Sociales', shortLabel: 'Prepagas', icon: CreditCard, desc: 'Obras sociales y planes', badge: obrasSociales.length },
                { id: 'pagos', label: 'Información de Pagos', shortLabel: 'Pagos', icon: Banknote, desc: 'Alias y datos de transferencia' },
            ]
        },
        {
            category: 'Operación y Turnos',
            items: [
                { id: 'horarios', label: 'Horarios de Atención', shortLabel: 'Horarios', icon: Clock, desc: 'Días hábiles e intervalos' },
                { id: 'reservas_online', label: 'Reservas online', shortLabel: 'Reservas', icon: CalendarCheck, desc: 'Qué elige el paciente en la web' },
                { id: 'sonidos', label: 'Sonidos y Alertas', shortLabel: 'Alertas', icon: Volume2, desc: 'Avisos acústicos en tiempo real' },
            ]
        },
        {
            category: 'Canales y Conexiones',
            items: [
                { id: 'mi_web', label: 'Mi Portal Web', shortLabel: 'Mi Web', icon: Globe, desc: 'Landing pública y marca' },
                { id: 'promociones', label: 'Promociones', shortLabel: 'Promos', icon: Megaphone, desc: 'Anuncio de bienvenida en tu web' },
                { id: 'integraciones', label: 'Integraciones', shortLabel: 'Conexiones', icon: Blocks, desc: 'WhatsApp Cloud, MP y Calendar' },
                ...(tenant?.addon_muela ? [{ id: 'muela' as const, label: 'Muela (asistente de voz)', shortLabel: 'Muela', icon: Mic, desc: 'Quién puede agendar por voz' }] : []),
            ]
        }
    ]

    const allItems = navCategories.flatMap(c => c.items)

    return (
        <div className="flex flex-col lg:flex-row gap-6 items-start w-full">
            {/* Navegación Mobile / Tablet (Chips horizontales con scroll suave) */}
            <div className="w-full lg:hidden overflow-x-auto pb-2 -mx-1 px-1 scrollbar-none">
                <div className="flex gap-2">
                    {allItems.map(item => {
                        const Icon = item.icon
                        const isActive = tab === item.id
                        return (
                            <button
                                key={item.id}
                                onClick={() => setTab(item.id)}
                                className={cn(
                                    "flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap transition-all cursor-pointer shrink-0 border",
                                    isActive
                                        ? "bg-primary text-primary-foreground border-primary shadow-sm"
                                        : "bg-card/70 hover:bg-card text-muted-foreground hover:text-foreground border-border/50"
                                )}
                            >
                                <Icon className="h-3.5 w-3.5" />
                                <span>{item.shortLabel}</span>
                                {item.badge !== undefined && (
                                    <span className={cn(
                                        "text-[10px] px-1.5 py-0.2 rounded-full font-mono font-semibold",
                                        isActive ? "bg-white/20 text-white" : "bg-muted text-muted-foreground"
                                    )}>
                                        {item.badge}
                                    </span>
                                )}
                            </button>
                        )
                    })}
                </div>
            </div>

            {/* Sub-Sidebar Desktop Categorizado */}
            <aside className="hidden lg:block w-72 shrink-0 sticky top-4">
                <div className="glass rounded-2xl p-3 border border-border/60 shadow-sm space-y-5">
                    {navCategories.map(cat => (
                        <div key={cat.category} className="space-y-1">
                            <h4 className="text-[11px] font-semibold text-muted-foreground/70 uppercase tracking-wider px-3 mb-1.5">
                                {cat.category}
                            </h4>
                            <div className="space-y-0.5">
                                {cat.items.map(item => {
                                    const Icon = item.icon
                                    const isActive = tab === item.id
                                    return (
                                        <button
                                            key={item.id}
                                            onClick={() => setTab(item.id)}
                                            className={cn(
                                                "w-full flex items-center justify-between text-left p-2.5 rounded-xl text-sm transition-all duration-150 cursor-pointer group",
                                                isActive
                                                    ? "bg-primary/10 text-primary border border-primary/25 shadow-xs font-semibold"
                                                    : "hover:bg-muted/60 text-muted-foreground hover:text-foreground border border-transparent"
                                            )}
                                        >
                                            <div className="flex items-center gap-3 min-w-0">
                                                <div className={cn(
                                                    "p-1.5 rounded-lg transition-colors shrink-0",
                                                    isActive ? "bg-primary text-primary-foreground shadow-xs" : "bg-muted/60 text-muted-foreground group-hover:text-foreground"
                                                )}>
                                                    <Icon className="h-4 w-4" />
                                                </div>
                                                <div className="min-w-0">
                                                    <div className="text-xs font-semibold truncate leading-tight">
                                                        {item.label}
                                                    </div>
                                                    <div className="text-[10px] text-muted-foreground/80 truncate mt-0.5">
                                                        {item.desc}
                                                    </div>
                                                </div>
                                            </div>
                                            {item.badge !== undefined && (
                                                <span className={cn(
                                                    "text-[10px] font-mono px-1.5 py-0.5 rounded-full shrink-0 ml-1.5 font-bold",
                                                    isActive
                                                        ? "bg-primary text-primary-foreground"
                                                        : "bg-muted text-muted-foreground group-hover:bg-muted/80"
                                                )}>
                                                    {item.badge}
                                                </span>
                                            )}
                                        </button>
                                    )
                                })}
                            </div>
                        </div>
                    ))}
                </div>
            </aside>

            {/* Contenido Principal */}
            <main className="flex-1 min-w-0 w-full">
                <AnimatePresence mode="wait">
                    <motion.div
                        key={tab}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.15 }}
                    >
                        {tab === 'consultorio' && <TabConsultorio tenant={tenant} />}
                        {tab === 'tratamientos' && <TabTratamientos tiposTratamiento={tiposTratamiento} />}
                        {tab === 'profesionales' && <TabProfesionales tenantId={tenant.id} profesionales={profesionales} horarios={tenant.horarios} onIrAHorarios={() => setTab('horarios')} router={router} />}
                        {tab === 'obras_sociales' && <TabObrasSociales obrasSociales={obrasSociales} />}
                        {tab === 'horarios' && (
                            <>
                                <TabHorarios horarios={tenant.horarios} profesionales={profesionales} />
                                <RecesoSection tenant={tenant} />
                            </>
                        )}
                        {tab === 'reservas_online' && <TabReservasOnline tenant={tenant} />}
                        {tab === 'muela' && tenant?.addon_muela && <TabMuela tenant={tenant} />}
                        {tab === 'sonidos' && <TabSonidos />}
                        {tab === 'pagos' && <TabPagos tenant={tenant} />}
                        {tab === 'mi_web' && landingConfig && <TabMiWeb config={landingConfig} slug={slug} />}
                        {tab === 'mi_web' && !landingConfig && (
                            <div className="glass rounded-2xl p-8 text-center text-muted-foreground text-sm">
                                Ejecutá el script SQL para habilitar la personalización de tu landing.
                            </div>
                        )}
                        {tab === 'promociones' && <PromocionesSection tenant={tenant} slug={slug} />}
                        {tab === 'integraciones' && <TabIntegraciones integrations={integrations} />}
                    </motion.div>
                </AnimatePresence>
            </main>
        </div>
    )
}

/* ──────────── Tab: Consultorio ──────────── */
function TabConsultorio({ tenant }: { tenant: any }) {
    const [isPending, startTransition] = useTransition()
    const [form, setForm] = useState({
        nombre: tenant.nombre || '', descripcion: tenant.descripcion || '',
        telefono: tenant.telefono || '', email_contacto: tenant.email_contacto || '',
        direccion: tenant.direccion || '', ciudad: tenant.ciudad || '',
        provincia: tenant.provincia || '', cuit: tenant.cuit || '',
    })

    function guardar() {
        startTransition(async () => {
            const r = await actualizarTenant(form)
            r.error ? glassAlert.error({ title: 'Error', description: r.error }) : glassAlert.success({ title: 'Datos del consultorio actualizados' })
        })
    }

    return (
        <div className="space-y-6">
            <div className="glass rounded-2xl shadow-glass border border-border/60 overflow-hidden">
                {/* Header de la tarjeta */}
                <div className="p-6 border-b border-border/40 flex items-start justify-between gap-4">
                    <div className="flex items-center gap-3.5">
                        <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20 shrink-0">
                            <Building2 className="h-5 w-5" />
                        </div>
                        <div>
                            <h2 className="text-lg font-semibold text-foreground">Identidad y Datos del Consultorio</h2>
                            <p className="text-xs text-muted-foreground mt-0.5">
                                Información legal, canales oficiales de atención al paciente y ubicación física de la sede
                            </p>
                        </div>
                    </div>
                </div>

                {/* Formulario segmentado */}
                <div className="p-6 space-y-7">
                    {/* Sección 1: Identidad */}
                    <div className="space-y-3.5">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                            <Sparkles className="h-3.5 w-3.5 text-primary" />
                            Identidad & Aspectos Fiscales
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <Field label="Nombre del Consultorio / Razón Social">
                                <Input 
                                    value={form.nombre} 
                                    onChange={e => setForm(f => ({ ...f, nombre: e.target.value }))} 
                                    placeholder="Ej: Consultorio Odontológico Álvarez"
                                />
                            </Field>
                            <Field label="CUIT / Identificación Tributaria">
                                <Input 
                                    value={form.cuit} 
                                    onChange={e => setForm(f => ({ ...f, cuit: e.target.value }))} 
                                    placeholder="30-12345678-9" 
                                />
                            </Field>
                        </div>
                        <Field label="Descripción / Especialidad Principal">
                            <Textarea 
                                value={form.descripcion} 
                                onChange={e => setForm(f => ({ ...f, descripcion: e.target.value }))}
                                placeholder="Breve descripción de las especialidades del consultorio (ej: Odontología general, implantes y ortodoncia invisible)..."
                                className="min-h-[80px]"
                            />
                        </Field>
                    </div>

                    <div className="border-t border-border/40" />

                    {/* Sección 2: Contacto */}
                    <div className="space-y-3.5">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                            <Phone className="h-3.5 w-3.5 text-primary" />
                            Canales Directos de Comunicación
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <Field label="Teléfono / WhatsApp de Recepción">
                                <Input 
                                    value={form.telefono} 
                                    onChange={e => setForm(f => ({ ...f, telefono: e.target.value }))} 
                                    placeholder="Ej: +54 9 11 6103-9248"
                                />
                            </Field>
                            <Field label="Email Oficial de Contacto">
                                <Input 
                                    type="email"
                                    value={form.email_contacto} 
                                    onChange={e => setForm(f => ({ ...f, email_contacto: e.target.value }))} 
                                    placeholder="contacto@consultorio.com"
                                />
                            </Field>
                        </div>
                    </div>

                    <div className="border-t border-border/40" />

                    {/* Sección 3: Ubicación */}
                    <div className="space-y-3.5">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                            <MapPin className="h-3.5 w-3.5 text-primary" />
                            Sede Física y Dirección
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <Field label="Dirección (Calle y Altura)">
                                <Input 
                                    value={form.direccion} 
                                    onChange={e => setForm(f => ({ ...f, direccion: e.target.value }))} 
                                    placeholder="Ej: Av. Maipú 2841 1B"
                                />
                            </Field>
                            <Field label="Ciudad / Localidad">
                                <Input 
                                    value={form.ciudad} 
                                    onChange={e => setForm(f => ({ ...f, ciudad: e.target.value }))} 
                                    placeholder="Ej: Olivos"
                                />
                            </Field>
                            <Field label="Provincia">
                                <Input 
                                    value={form.provincia} 
                                    onChange={e => setForm(f => ({ ...f, provincia: e.target.value }))} 
                                    placeholder="Ej: Buenos Aires"
                                />
                            </Field>
                        </div>
                    </div>
                </div>

                {/* Footer de guardado con feedback */}
                <div className="bg-muted/20 border-t border-border/40 px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Info className="h-4 w-4 text-primary shrink-0" />
                        <span>Estos datos se sincronizan automáticamente en comprobantes y recordatorios.</span>
                    </div>
                    <GlassButton onClick={guardar} loading={isPending} className="w-full sm:w-auto">
                        <Save className="h-4 w-4 mr-2" />
                        Guardar cambios
                    </GlassButton>
                </div>
            </div>
        </div>
    )
}

/* ──────────── Tab: Información de Pagos ──────────── */
function TabPagos({ tenant }: { tenant: any }) {
    const [isPending, startTransition] = useTransition()
    const [datosPago, setDatosPago] = useState<string>(tenant.datos_pago || '')

    function guardar() {
        startTransition(async () => {
            const r = await actualizarTenant({ datos_pago: datosPago.trim() || null })
            r.error
                ? glassAlert.error({ title: 'Error', description: r.error })
                : glassAlert.success({ title: 'Información de pagos actualizada' })
        })
    }

    return (
        <div className="space-y-6">
            <div className="glass rounded-2xl shadow-glass border border-border/60 overflow-hidden">
                <div className="p-6 border-b border-border/40 flex items-start justify-between gap-4">
                    <div className="flex items-center gap-3.5">
                        <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20 shrink-0">
                            <Banknote className="h-5 w-5" />
                        </div>
                        <div>
                            <h2 className="text-lg font-semibold text-foreground">Información de Pagos</h2>
                            <p className="text-xs text-muted-foreground mt-0.5">
                                Alias, CBU/CVU y datos de transferencia o pago online. El asistente de WhatsApp los comparte cuando un paciente pregunta cómo pagar o pide el alias.
                            </p>
                        </div>
                    </div>
                </div>

                <div className="p-6 space-y-4">
                    <Field label="Datos de transferencia / pago online">
                        <Textarea
                            value={datosPago}
                            onChange={e => setDatosPago(e.target.value)}
                            placeholder={"Ej:\nAlias: CONSULTORIO.ALVAREZ\nCBU: 0000003100010000000001\nTitular: Odontología Álvarez SRL\nTambién podés pagar online: https://..."}
                            className="min-h-[160px] font-mono text-sm"
                        />
                    </Field>
                    <div className="flex items-start gap-2 text-xs text-muted-foreground bg-amber-500/10 border border-amber-500/30 rounded-xl p-3">
                        <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
                        <span>
                            Se envía <strong>tal cual</strong> lo escribís por WhatsApp. Verificá que el alias y el CBU sean correctos. Si lo dejás vacío, el bot deriva al paciente a recepción para pasar los datos.
                        </span>
                    </div>
                </div>

                <div className="bg-muted/20 border-t border-border/40 px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Info className="h-4 w-4 text-primary shrink-0" />
                        <span>El bot usa estos datos en la respuesta de “Medios de Pago”.</span>
                    </div>
                    <GlassButton onClick={guardar} loading={isPending} className="w-full sm:w-auto">
                        <Save className="h-4 w-4 mr-2" />
                        Guardar cambios
                    </GlassButton>
                </div>
            </div>
        </div>
    )
}

/* ──────────── Tab: Tipos de Tratamiento (Dedicado) ──────────── */
function TabTratamientos({ tiposTratamiento }: { tiposTratamiento: any[] }) {
    const [isPending, startTransition] = useTransition()
    const [tratForm, setTratForm] = useState({ nombre: '', duracion_minutos: '30', color: '#3b82f6' })
    const [showTratForm, setShowTratForm] = useState(false)
    const [editingTratId, setEditingTratId] = useState<string | null>(null)
    const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
    const [showImport, setShowImport] = useState(false)
    const [textoImport, setTextoImport] = useState('')

    const PRESET_COLORS = [
        '#3b82f6', // Azul
        '#06b6d4', // Cyan
        '#10b981', // Esmeralda
        '#8b5cf6', // Violeta
        '#f59e0b', // Ámbar
        '#ea580c', // Naranja
        '#ec4899', // Rosa
        '#64748b', // Slate
    ]

    function abrirNuevoTratamiento() {
        setTratForm({ nombre: '', duracion_minutos: '30', color: '#3b82f6' })
        setEditingTratId(null)
        setShowTratForm(true)
    }

    function abrirEditarTratamiento(t: any) {
        setTratForm({
            nombre: t.nombre,
            duracion_minutos: String(t.duracion_minutos || 30),
            color: t.color || '#3b82f6'
        })
        setEditingTratId(t.id)
        setShowTratForm(true)
    }

    function guardarTratamiento() {
        if (!tratForm.nombre.trim()) {
            glassAlert.error({ title: 'Campo requerido', description: 'Por favor ingresá el nombre del tratamiento' })
            return
        }
        startTransition(async () => {
            const dataToSave = {
                nombre: tratForm.nombre.trim(),
                duracion_minutos: parseInt(tratForm.duracion_minutos) || 30,
                color: tratForm.color,
            }

            let r;
            if (editingTratId) {
                r = await actualizarTipoTratamiento(editingTratId, dataToSave)
            } else {
                r = await crearTipoTratamiento(dataToSave)
            }

            if (r.error) glassAlert.error({ title: 'Error', description: r.error })
            else {
                glassAlert.success({ title: editingTratId ? 'Tratamiento actualizado' : 'Tratamiento creado exitosamente' })
                setTratForm({ nombre: '', duracion_minutos: '30', color: '#3b82f6' })
                setEditingTratId(null)
                setShowTratForm(false)
            }
        })
    }

    function onConfirmDelete() {
        if (!confirmDeleteId) return
        startTransition(async () => {
            const r = await eliminarTipoTratamiento(confirmDeleteId)
            setConfirmDeleteId(null)
            if (r.error) glassAlert.error({ title: 'Error al eliminar', description: r.error })
            else glassAlert.success({ title: 'Tratamiento eliminado' })
        })
    }

    function importarLista() {
        if (!textoImport.trim()) {
            glassAlert.error({ title: 'Pegá la lista', description: 'Ingresá al menos un tratamiento (uno por línea).' })
            return
        }
        startTransition(async () => {
            const r = await importarTiposTratamiento(textoImport)
            if (r.error) { glassAlert.error({ title: 'Error al importar', description: r.error }); return }
            glassAlert.success({
                title: 'Importación completa',
                description: `${r.creados} creado(s)${r.omitidos ? `, ${r.omitidos} omitido(s) (ya existían o repetidos)` : ''}.`,
            })
            setTextoImport('')
            setShowImport(false)
        })
    }

    return (
        <div className="space-y-6">
            <div className="glass rounded-2xl shadow-glass border border-border/60 p-6 space-y-6">
                {/* Cabecera */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/40 pb-5">
                    <div className="flex items-center gap-3.5">
                        <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20 shrink-0">
                            <Stethoscope className="h-5 w-5" />
                        </div>
                        <div>
                            <div className="flex items-center gap-2">
                                <h2 className="text-lg font-semibold text-foreground">Tipos de Tratamiento</h2>
                                <span className="text-xs px-2 py-0.5 rounded-full font-mono bg-primary/10 text-primary font-semibold">
                                    {tiposTratamiento.length} prestaciones
                                </span>
                            </div>
                            <p className="text-xs text-muted-foreground mt-0.5">
                                Catálogo de prestaciones odontológicas, duraciones para el agendamiento y colores identificadores
                            </p>
                        </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <GlassButton
                            size="sm"
                            variant="outline"
                            onClick={() => { setShowImport(s => !s); setShowTratForm(false); setEditingTratId(null) }}
                        >
                            {showImport ? <X className="h-4 w-4 mr-1.5" /> : <Plus className="h-4 w-4 mr-1.5" />}
                            {showImport ? 'Cancelar' : 'Importar lista'}
                        </GlassButton>
                        <GlassButton
                            size="sm"
                            onClick={() => {
                                if (showTratForm) {
                                    setShowTratForm(false)
                                    setEditingTratId(null)
                                } else {
                                    setShowImport(false)
                                    abrirNuevoTratamiento()
                                }
                            }}
                        >
                            {showTratForm ? <X className="h-4 w-4 mr-1.5" /> : <Plus className="h-4 w-4 mr-1.5" />}
                            {showTratForm ? 'Cancelar' : 'Nuevo Tratamiento'}
                        </GlassButton>
                    </div>
                </div>

                {/* Importar lista (carga rápida) */}
                <AnimatePresence>
                    {showImport && (
                        <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            className="overflow-hidden"
                        >
                            <div className="p-5 rounded-2xl bg-card/90 border border-primary/30 shadow-md space-y-3">
                                <h4 className="text-xs font-semibold uppercase tracking-wider text-primary">Importar lista de tratamientos</h4>
                                <p className="text-xs text-muted-foreground">
                                    Pegá un tratamiento por línea. El precio es opcional: <code className="px-1 rounded bg-primary/10">Nombre ; 1500</code>. Se omiten los que ya existen.
                                </p>
                                <textarea
                                    value={textoImport}
                                    onChange={e => setTextoImport(e.target.value)}
                                    rows={8}
                                    placeholder={'CONSULTA\nCARIES CHICA ; 4000\nLIMPIEZA SIMPLE ; 6000'}
                                    className="w-full rounded-xl border border-border bg-background/60 p-3 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/40"
                                />
                                <div className="flex justify-end gap-2">
                                    <GlassButton size="sm" variant="outline" onClick={() => { setShowImport(false); setTextoImport('') }} disabled={isPending}>Cancelar</GlassButton>
                                    <GlassButton size="sm" onClick={importarLista} loading={isPending}>Importar</GlassButton>
                                </div>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* Formulario de Alta / Edición animado */}
                <AnimatePresence>
                    {showTratForm && (
                        <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            className="overflow-hidden"
                        >
                            <div className="p-5 rounded-2xl bg-card/90 border border-primary/30 shadow-md space-y-4">
                                <h4 className="text-xs font-semibold uppercase tracking-wider text-primary">
                                    {editingTratId ? 'Modificar Tratamiento' : 'Registrar Nuevo Tratamiento'}
                                </h4>
                                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
                                    <div className="sm:col-span-6 space-y-1.5">
                                        <Label className="text-xs text-foreground font-medium">Nombre del Tratamiento</Label>
                                        <Input 
                                            placeholder="Ej: Limpieza profunda / Cirugía de implante" 
                                            value={tratForm.nombre} 
                                            onChange={e => setTratForm(f => ({ ...f, nombre: e.target.value }))} 
                                        />
                                    </div>
                                    <div className="sm:col-span-3 space-y-1.5">
                                        <Label className="text-xs text-foreground font-medium">Duración Estimada</Label>
                                        <div className="relative flex items-center">
                                            <Input 
                                                type="number" 
                                                className="pr-14 text-right font-mono" 
                                                placeholder="30" 
                                                value={tratForm.duracion_minutos} 
                                                onChange={e => setTratForm(f => ({ ...f, duracion_minutos: e.target.value }))} 
                                            />
                                            <span className="absolute right-3 text-xs text-muted-foreground pointer-events-none">min</span>
                                        </div>
                                    </div>
                                    <div className="sm:col-span-3 space-y-1.5">
                                        <Label className="text-xs text-foreground font-medium">Color de Agenda</Label>
                                        <div className="flex items-center gap-2">
                                            <input 
                                                type="color" 
                                                value={tratForm.color} 
                                                onChange={e => setTratForm(f => ({ ...f, color: e.target.value }))} 
                                                className="h-9 w-10 rounded-lg cursor-pointer shrink-0 border border-input p-0.5 bg-transparent" 
                                            />
                                            <div className="flex gap-1 flex-wrap">
                                                {PRESET_COLORS.map(c => (
                                                    <button
                                                        key={c}
                                                        type="button"
                                                        onClick={() => setTratForm(f => ({ ...f, color: c }))}
                                                        style={{ backgroundColor: c }}
                                                        className={cn(
                                                            "h-5 w-5 rounded-full transition-transform cursor-pointer shrink-0",
                                                            tratForm.color === c ? "scale-125 ring-2 ring-foreground" : "hover:scale-110 opacity-80 hover:opacity-100"
                                                        )}
                                                    />
                                                ))}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                                <div className="flex justify-end gap-2 pt-2 border-t border-border/30">
                                    <GlassButton 
                                        size="sm" 
                                        variant="glass" 
                                        onClick={() => { setShowTratForm(false); setEditingTratId(null); }}
                                    >
                                        Cancelar
                                    </GlassButton>
                                    <GlassButton 
                                        size="sm" 
                                        onClick={guardarTratamiento} 
                                        loading={isPending}
                                    >
                                        {editingTratId ? 'Actualizar' : 'Guardar Tratamiento'}
                                    </GlassButton>
                                </div>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* Lista de Tratamientos */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {tiposTratamiento.map((t: any) => (
                        <div 
                            key={t.id} 
                            className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-border/50 bg-card/40 hover:bg-card/70 hover:border-primary/30 transition-all duration-150 group shadow-xs"
                        >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                                <div 
                                    className="h-3.5 w-3.5 rounded-full shrink-0 shadow-sm" 
                                    style={{ backgroundColor: t.color, boxShadow: `0 0 8px ${t.color}66` }} 
                                />
                                <div className="min-w-0 flex-1">
                                    <div className="text-sm font-semibold text-foreground truncate">
                                        {t.nombre}
                                    </div>
                                    <div className="text-xs text-muted-foreground font-mono flex items-center gap-1.5 mt-0.5">
                                        <Clock className="h-3 w-3" />
                                        {t.duracion_minutos} min
                                    </div>
                                </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                                <button 
                                    onClick={() => { startTransition(async () => { await toggleTipoTratamiento(t.id, !t.activo) }) }}
                                    className={cn(
                                        'text-xs px-2.5 py-1 rounded-lg cursor-pointer font-medium transition-colors border',
                                        t.activo 
                                            ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20 hover:bg-emerald-500/20' 
                                            : 'bg-muted text-muted-foreground border-border/50 hover:bg-muted/80'
                                    )}
                                >
                                    {t.activo ? 'Activo' : 'Inactivo'}
                                </button>

                                <button
                                    onClick={() => abrirEditarTratamiento(t)}
                                    className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                                    title="Modificar tratamiento"
                                >
                                    <Pencil className="h-4 w-4" />
                                </button>
                                <button
                                    onClick={() => setConfirmDeleteId(t.id)}
                                    className="p-1.5 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors cursor-pointer"
                                    title="Eliminar tratamiento"
                                >
                                    <Trash className="h-4 w-4" />
                                </button>
                            </div>
                        </div>
                    ))}
                </div>

                {tiposTratamiento.length === 0 && (
                    <div className="text-center py-12 border border-dashed border-border/60 rounded-2xl space-y-2">
                        <Stethoscope className="h-8 w-8 text-muted-foreground/40 mx-auto" />
                        <p className="text-sm font-medium text-muted-foreground">No hay tratamientos registrados aún</p>
                        <GlassButton size="sm" onClick={abrirNuevoTratamiento}>
                            Crear primer tratamiento
                        </GlassButton>
                    </div>
                )}
            </div>

            <ConfirmModal
                open={!!confirmDeleteId}
                onOpenChange={(open) => !open && setConfirmDeleteId(null)}
                title="Eliminar tratamiento"
                description="¿Seguro que deseas eliminar este tratamiento? Esta acción no se puede deshacer y puede afectar la visualización de turnos históricos correspondientes."
                onConfirm={onConfirmDelete}
                isPending={isPending}
                confirmText="Eliminar"
            />
        </div>
    )
}

/* ──────────── Tab: Profesionales ──────────── */
function TabProfesionales({ tenantId, profesionales, horarios, onIrAHorarios, router }: { tenantId: string; profesionales: any[]; horarios?: any[]; onIrAHorarios?: () => void; router: ReturnType<typeof useRouter> }) {
    const [isPending, startTransition] = useTransition()
    const [showForm, setShowForm] = useState(false)
    const [editingId, setEditingId] = useState<string | null>(null)
    const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
    const [form, setForm] = useState({ nombre: '', apellido: '', especialidad: '', matricula: '', email: '', password: '', color_agenda: '#2563eb', avatar_url: '', aclaracion_web: '', rol: 'profesional' })

    // Avatar states
    const [avatarPreview, setAvatarPreview] = useState<string | null>(null)
    const [cropperOpen, setCropperOpen] = useState(false)
    const [selectedImage, setSelectedImage] = useState<string | null>(null)

    // Diagnóstico de carga de horario por profesional: avisa qué falta para que
    // el profesional ofrezca turnos correctamente (web y bot de WhatsApp).
    const horariosArr: any[] = Array.isArray(horarios) ? horarios : []
    const diagnosticoHorario = (p: any): { nivel: 'info' | 'alerta'; msg: string } | null => {
        if (!p.activo) return null // los desactivados no listan ni dan turno: no aplica
        if (p.modo_disponibilidad === 'fechas') {
            const n = Array.isArray(p.fechas_atencion) ? p.fechas_atencion.length : 0
            if (n === 0) return { nivel: 'alerta', msg: 'Sin fechas de atención cargadas: no ofrece turnos.' }
            return null
        }
        const tieneConfigPropia = horariosArr.some(h => h.profesional_id === p.id)
        const tieneDiaActivoPropio = horariosArr.some(h => h.profesional_id === p.id && h.activo)
        if (!tieneConfigPropia) return { nivel: 'info', msg: 'Sin horario propio: usa el horario general del consultorio.' }
        if (!tieneDiaActivoPropio) return { nivel: 'alerta', msg: 'Horario propio sin días activos: no ofrece turnos.' }
        return null
    }
    const profsConFalta = profesionales.filter(p => diagnosticoHorario(p))
    const hayAlerta = profsConFalta.some(p => diagnosticoHorario(p)?.nivel === 'alerta')

    function abrirNuevo() {
        setForm({ nombre: '', apellido: '', especialidad: '', matricula: '', email: '', password: '', color_agenda: '#2563eb', avatar_url: '', aclaracion_web: '', rol: 'profesional' })
        setAvatarPreview(null)
        setEditingId(null)
        setShowForm(true)
    }

    function abrirEditar(p: any) {
        setForm({
            nombre: p.nombre || '',
            apellido: p.apellido || '',
            especialidad: p.especialidad || '',
            matricula: p.matricula || '',
            email: p.email || '',
            password: '',
            color_agenda: p.color_agenda || '#2563eb',
            avatar_url: p.avatar_url || p.foto_url || '',
            aclaracion_web: p.aclaracion_web || '',
            rol: p.usuarios?.[0]?.rol === 'admin' ? 'admin' : 'profesional'
        })
        setAvatarPreview(p.avatar_url || p.foto_url || null)
        setEditingId(p.id)
        setShowForm(true)
    }

    function cerrarForm() {
        setShowForm(false)
        setEditingId(null)
    }

    function borrarProfesional(id: string) {
        setConfirmDeleteId(id)
    }

    function onConfirmDelete() {
        if (!confirmDeleteId) return
        startTransition(async () => {
            const r = await eliminarProfesional(confirmDeleteId)
            setConfirmDeleteId(null)
            if (r.error) glassAlert.error({ title: 'Error al eliminar', description: r.error })
            else {
                glassAlert.success({ title: 'Profesional eliminado' })
                router.refresh()
            }
        })
    }

    const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files.length > 0) {
            const file = e.target.files[0]
            const imageUrl = URL.createObjectURL(file)
            setSelectedImage(imageUrl)
            setCropperOpen(true)
            e.target.value = ''
        }
    }

    const handleCropComplete = async (blob: Blob, previewUrl: string) => {
        // Previsualización instantánea
        setAvatarPreview(previewUrl)

        try {
            const supabase = createClient()
            // La ruta ya incluye el tenant como primer segmento
            const fileName = rutaTenant(tenantId, 'profesionales', `${Date.now()}.jpg`)

            // Bloqueamos hasta subirla pero el UI ya muesra la vista previa
            const { data, error } = await supabase.storage
                .from('tenant_assets')
                .upload(fileName, blob, { upsert: true, contentType: 'image/jpeg' })

            if (error) throw error

            const { data: publicUrlData } = supabase.storage
                .from('tenant_assets')
                .getPublicUrl(fileName)

            setForm(f => ({ ...f, avatar_url: publicUrlData.publicUrl }))
        } catch (e: any) {
            glassAlert.error({ title: 'Error subiendo avatar', description: e.message })
        }
    }

    function guardar() {
        if (!form.nombre || !form.apellido || !form.email) { glassAlert.warning({ title: 'Completá nombre, apellido y email' }); return }
        if (!editingId && form.password && form.password.length < 6) {
            glassAlert.warning({ title: 'La contraseña debe tener al menos 6 caracteres' })
            return
        }
        startTransition(async () => {
            let r;
            if (editingId) {
                const { password, ...updateData } = form
                r = await actualizarProfesional(editingId, updateData)
            } else {
                r = await crearProfesional({ ...form, rol: form.rol === 'admin' ? 'admin' : 'profesional' })
            }
            if (r.error) glassAlert.error({ title: 'Error', description: r.error })
            else {
                glassAlert.success({ title: editingId ? 'Profesional actualizado' : 'Profesional creado' })
                cerrarForm()
                router.refresh()
            }
        })
    }

    return (
        <div className="glass rounded-2xl shadow-glass border border-border/60 p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/40 pb-5">
                <div className="flex items-center gap-3.5">
                    <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20 shrink-0">
                        <Users className="h-5 w-5" />
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <h2 className="text-lg font-semibold text-foreground">Equipo de Profesionales</h2>
                            <span className="text-xs px-2 py-0.5 rounded-full font-mono bg-primary/10 text-primary font-semibold">
                                {profesionales.length} registrados
                            </span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                            Gestión del equipo médico, especialidades, matrículas y credenciales de acceso a la plataforma
                        </p>
                    </div>
                </div>
                <GlassButton size="sm" onClick={showForm ? cerrarForm : abrirNuevo}>
                    {showForm ? <X className="h-4 w-4 mr-1.5" /> : <Plus className="h-4 w-4 mr-1.5" />}
                    {showForm ? 'Cancelar' : 'Nuevo Profesional'}
                </GlassButton>
            </div>
            {showForm && (
                <div className="glass-subtle rounded-xl p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 mb-2">
                        <div className="relative group">
                            <input
                                type="file"
                                id="avatar-upload"
                                className="hidden"
                                accept="image/jpeg, image/png, image/webp"
                                onChange={handleFileSelect}
                            />
                            <label
                                htmlFor="avatar-upload"
                                className="flex items-center justify-center h-16 w-16 rounded-full overflow-hidden border-2 border-border/50 cursor-pointer bg-muted hover:border-primary transition-all relative"
                            >
                                {avatarPreview ? (
                                    <img src={avatarPreview} alt="Avatar" className="h-full w-full object-cover" />
                                ) : (
                                    <span className="text-xl font-bold flex items-center justify-center text-white h-full w-full" style={{ backgroundColor: form.color_agenda }}>
                                        {form.nombre?.charAt(0) || ''}{form.apellido?.charAt(0) || ''}
                                    </span>
                                )}
                                <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                                    <Camera className="h-5 w-5 text-white" />
                                </div>
                            </label>
                        </div>
                        <div className="text-sm">
                            <p className="font-medium text-foreground">Foto de perfil</p>
                            <p className="text-xs text-muted-foreground">Recomendado encuadre 1:1 circular.</p>
                        </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <Field label="Nombre *"><Input value={form.nombre} onChange={e => setForm(f => ({ ...f, nombre: e.target.value }))} /></Field>
                        <Field label="Apellido *"><Input value={form.apellido} onChange={e => setForm(f => ({ ...f, apellido: e.target.value }))} /></Field>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        <Field label="Especialidad"><Input value={form.especialidad} onChange={e => setForm(f => ({ ...f, especialidad: e.target.value }))} placeholder="Odontología general" /></Field>
                        <Field label="Matrícula"><Input value={form.matricula} onChange={e => setForm(f => ({ ...f, matricula: e.target.value }))} /></Field>
                        <Field label="Email *"><Input type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} /></Field>
                        <Field label="Rol en el consultorio">
                            <GlassSelect
                                value={form.rol}
                                onChange={valor => setForm(f => ({ ...f, rol: valor }))}
                                options={[
                                    { id: 'profesional', label: 'Profesional' },
                                    { id: 'admin', label: 'Administrador' },
                                ]}
                            />
                            <p className="text-[11px] text-muted-foreground mt-1 leading-snug">
                                El profesional atiende su agenda: ve sólo los turnos que tiene
                                asignados y no accede a los datos de contacto del paciente, al
                                listado de pacientes ni a los cobros. El administrador gestiona
                                todo el consultorio.
                                {editingId && !profesionales.find(p => p.id === editingId)?.usuarios?.length && (
                                    <> Este profesional todavía no tiene cuenta de acceso, así que el rol se aplica recién cuando se le cree una.</>
                                )}
                            </p>
                        </Field>
                    </div>
                    <div className="grid grid-cols-1 gap-3">
                        <Field label="Distinción del profesional">
                            <Input
                                value={form.aclaracion_web}
                                onChange={e => setForm(f => ({ ...f, aclaracion_web: e.target.value }))}
                                placeholder="Ej: También conocido como Pedro"
                            />
                            <p className="text-[11px] text-muted-foreground mt-1 leading-snug">
                                Un texto corto para distinguir a este profesional de otro con nombre o
                                apellido parecido. Se muestra junto a su nombre tanto en la reserva web
                                (para que el paciente no elija mal) como en la agenda (para que el equipo
                                no lo confunda).
                            </p>
                        </Field>
                    </div>
                    {!editingId && (
                        <div className="grid grid-cols-1 gap-3">
                            <Field label="Contraseña de acceso inicial"><Input type="text" value={form.password} onChange={e => setForm(f => ({ ...f, password: e.target.value }))} placeholder="Mínimo 6 caracteres (Por defecto: Alvarez2026!)" /></Field>
                        </div>
                    )}
                    <div className="flex items-center gap-3">
                        <Field label="Color agenda"><input type="color" value={form.color_agenda} onChange={e => setForm(f => ({ ...f, color_agenda: e.target.value }))} className="h-9 w-9 rounded cursor-pointer" /></Field>
                        <GlassButton onClick={guardar} loading={isPending} className="ml-auto">
                            {editingId ? 'Guardar cambios' : 'Crear profesional'}
                        </GlassButton>
                    </div>
                </div>
            )}
            {profsConFalta.length > 0 && (
                <div className={cn(
                    'rounded-xl border p-3.5 flex items-start gap-3',
                    hayAlerta
                        ? 'bg-destructive/10 border-destructive/30 text-destructive'
                        : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-400'
                )}>
                    <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                    <div className="text-xs leading-relaxed min-w-0">
                        <p className="font-semibold">
                            {hayAlerta
                                ? 'Hay profesionales que no van a ofrecer turnos hasta cargar su horario'
                                : 'Hay profesionales sin horario propio'}
                        </p>
                        <ul className="mt-1 space-y-0.5">
                            {profsConFalta.map((p: any) => {
                                const d = diagnosticoHorario(p)!
                                return (
                                    <li key={p.id}>
                                        <span className="font-medium">{p.nombre} {p.apellido}</span>
                                        {' — '}{d.msg}
                                    </li>
                                )
                            })}
                        </ul>
                        {onIrAHorarios && (
                            <button
                                onClick={onIrAHorarios}
                                className="mt-2 inline-flex items-center gap-1.5 font-semibold underline underline-offset-2 hover:opacity-80"
                            >
                                <Clock className="h-3.5 w-3.5" /> Ir a Horarios de Atención
                            </button>
                        )}
                    </div>
                </div>
            )}
            <div className="space-y-2 mt-4">
                {profesionales.map((p: any) => (
                    <div key={p.id} className="flex flex-col sm:flex-row sm:items-center gap-3 py-3 px-3 glass-subtle rounded-xl group transition-colors hover:bg-muted/30">
                        <div className="flex items-center gap-3 flex-1 min-w-0">
                            <div className={cn("h-10 w-10 relative overflow-hidden rounded-full flex items-center justify-center text-white font-bold text-sm shrink-0 transition-opacity", !p.activo && "opacity-50")} style={{ backgroundColor: p.color_agenda }}>
                                {(p.avatar_url || p.foto_url) ? (
                                    <img src={(p.avatar_url || p.foto_url)!} alt={p.nombre} className="h-full w-full object-cover" />
                                ) : (
                                    <>{p.nombre.charAt(0)}{p.apellido.charAt(0)}</>
                                )}
                            </div>
                            <div className={cn("flex-1 min-w-0 transition-opacity", !p.activo && "opacity-50")}>
                                <div className="flex items-center gap-2 flex-wrap">
                                    <p className="text-sm font-semibold text-foreground">Dr. {p.nombre} {p.apellido}</p>
                                    {p.usuarios && p.usuarios.length > 0 ? (
                                        <>
                                            <span className="text-[10px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 px-1.5 py-0.5 rounded border border-emerald-500/20 font-medium flex items-center gap-1" title="Tiene cuenta de acceso vinculada">
                                                <Key className="h-2.5 w-2.5" /> Cuenta activa
                                            </span>
                                            <span
                                                className={cn(
                                                    'text-[10px] px-1.5 py-0.5 rounded border font-medium',
                                                    p.usuarios[0]?.rol === 'admin' || p.usuarios[0]?.rol === 'superadmin'
                                                        ? 'bg-primary/10 text-primary border-primary/20'
                                                        : 'bg-muted text-muted-foreground border-border'
                                                )}
                                                title="Rol de la cuenta en el consultorio"
                                            >
                                                {p.usuarios[0]?.rol === 'superadmin'
                                                    ? 'Superadmin'
                                                    : p.usuarios[0]?.rol === 'admin' ? 'Administrador' : 'Profesional'}
                                            </span>
                                        </>
                                    ) : (
                                        <span className="text-[10px] bg-amber-500/10 text-amber-600 dark:text-amber-400 px-1.5 py-0.5 rounded border border-amber-500/20 font-medium flex items-center gap-1" title="Sin cuenta de acceso individual">
                                            Sin cuenta
                                        </span>
                                    )}
                                    {(() => {
                                        const d = diagnosticoHorario(p)
                                        if (!d) return null
                                        return (
                                            <span
                                                className={cn(
                                                    'text-[10px] px-1.5 py-0.5 rounded border font-medium flex items-center gap-1',
                                                    d.nivel === 'alerta'
                                                        ? 'bg-destructive/10 text-destructive border-destructive/20'
                                                        : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                                                )}
                                                title={d.msg}
                                            >
                                                <AlertTriangle className="h-2.5 w-2.5" />
                                                {d.nivel === 'alerta' ? 'Sin turnos' : 'Sin horario propio'}
                                            </span>
                                        )
                                    })()}
                                </div>
                                <p className="text-xs text-muted-foreground truncate">{p.especialidad ?? 'Sin especialidad'} · {p.email}</p>
                            </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3 w-full sm:w-auto pl-13 sm:pl-0 shrink-0">
                            {p.matricula && <span className={cn("text-xs glass px-2 py-1 rounded-lg shrink-0", !p.activo && "opacity-50")}>MP {p.matricula}</span>}

                            <div className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                                {(() => {
                                    const visible = p.visible_web !== false
                                    return (
                                        <button
                                            onClick={() => {
                                                startTransition(async () => {
                                                    const r = await toggleProfesionalVisibleWeb(p.id, !visible)
                                                    if (r.error) glassAlert.error({ title: 'Error', description: r.error })
                                                    else {
                                                        glassAlert.success({ title: visible ? 'Profesional oculto en la web' : 'Profesional visible en la web' })
                                                        router.refresh()
                                                    }
                                                })
                                            }}
                                            className={cn(
                                                'p-1.5 rounded-md transition-colors',
                                                visible
                                                    ? 'hover:bg-sidebar-accent text-muted-foreground hover:text-foreground'
                                                    : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20'
                                            )}
                                            title={visible ? 'Visible en la web — click para ocultar' : 'Oculto en la web — click para mostrar'}
                                        >
                                            {visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                                        </button>
                                    )
                                })()}
                                <button
                                    onClick={() => abrirEditar(p)}
                                    className="p-1.5 rounded-md hover:bg-sidebar-accent text-muted-foreground hover:text-foreground transition-colors"
                                    title="Modificar profesional"
                                >
                                    <Pencil className="h-4 w-4" />
                                </button>
                                <button
                                    onClick={() => borrarProfesional(p.id)}
                                    className="p-1.5 rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                                    title="Eliminar profesional"
                                >
                                    <Trash className="h-4 w-4" />
                                </button>
                            </div>

                            <button onClick={() => {
                                startTransition(async () => {
                                    const newState = !p.activo
                                    const r = await toggleProfesionalEstado(p.id, newState)
                                    if (r.error) glassAlert.error({ title: 'Error', description: r.error })
                                    else {
                                        glassAlert.success({ title: newState ? 'Profesional reactivado' : 'Profesional desactivado' })
                                        router.refresh()
                                    }
                                })
                            }}
                                className={cn('text-xs px-2 py-1.5 rounded-lg cursor-pointer transition-colors shrink-0', p.activo ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300' : 'bg-destructive/10 text-destructive dark:bg-destructive/20')}>
                                {p.activo ? 'Activo' : 'Desactivado'}
                            </button>
                        </div>
                    </div>
                ))}
            </div>
            <AvatarCropperModal
                open={cropperOpen}
                onOpenChange={setCropperOpen}
                imageSrc={selectedImage}
                onCropCompleteAction={handleCropComplete}
            />
            <ConfirmModal
                open={!!confirmDeleteId}
                onOpenChange={(open) => !open && setConfirmDeleteId(null)}
                title="Eliminar profesional"
                description="¿Seguro que deseas eliminar este profesional? Esta acción no se puede deshacer y eliminará su cuenta de acceso individual vinculada en caso de tener una."
                onConfirm={onConfirmDelete}
                isPending={isPending}
                confirmText="Eliminar"
            />
        </div>
    )
}

/* ──────────── Tab: Obras Sociales ──────────── */
function TabObrasSociales({ obrasSociales }: { obrasSociales: any[] }) {
    const [isPending, startTransition] = useTransition()
    const [showForm, setShowForm] = useState(false)
    const [editingId, setEditingId] = useState<string | null>(null)
    const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

    const [nombre, setNombre] = useState('')
    const [codigo, setCodigo] = useState('')
    const [planes, setPlanes] = useState('')

    function abrirNueva() {
        setNombre('')
        setCodigo('')
        setPlanes('')
        setEditingId(null)
        setShowForm(true)
    }

    function abrirEditar(os: any) {
        setNombre(os.nombre || '')
        setCodigo(os.codigo || '')
        setPlanes(os.planes || '')
        setEditingId(os.id)
        setShowForm(true)
    }

    function guardar() {
        if (!nombre) return
        startTransition(async () => {
            const dataToSave = { nombre, codigo: codigo || undefined, planes: planes || undefined }
            let r;
            if (editingId) {
                r = await actualizarObraSocial(editingId, dataToSave)
            } else {
                r = await crearObraSocial(dataToSave)
            }
            if (r.error) glassAlert.error({ title: 'Error', description: r.error })
            else { 
                glassAlert.success({ title: editingId ? 'Obra social actualizada' : 'Obra social creada' })
                setNombre('')
                setCodigo('')
                setPlanes('')
                setEditingId(null)
                setShowForm(false) 
            }
        })
    }

    function borrarObraSocial(id: string) {
        setConfirmDeleteId(id)
    }

    function onConfirmDelete() {
        if (!confirmDeleteId) return
        startTransition(async () => {
            const r = await eliminarObraSocial(confirmDeleteId)
            setConfirmDeleteId(null)
            if (r.error) glassAlert.error({ title: 'Error al eliminar', description: r.error })
            else glassAlert.success({ title: 'Obra social eliminada' })
        })
    }

    return (
        <div className="glass rounded-2xl shadow-glass border border-border/60 p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/40 pb-5">
                <div className="flex items-center gap-3.5">
                    <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20 shrink-0">
                        <CreditCard className="h-5 w-5" />
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <h2 className="text-lg font-semibold text-foreground">Obras Sociales y Prepagas</h2>
                            <span className="text-xs px-2 py-0.5 rounded-full font-mono bg-primary/10 text-primary font-semibold">
                                {obrasSociales.length} convenios
                            </span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                            Gestión de coberturas médicas, códigos de prestador y planes arancelarios admitidos
                        </p>
                    </div>
                </div>
                <GlassButton size="sm" onClick={() => {
                    if (showForm) {
                        setShowForm(false)
                        setEditingId(null)
                    } else {
                        abrirNueva()
                    }
                }}>
                    {showForm ? <X className="h-4 w-4 mr-1.5" /> : <Plus className="h-4 w-4 mr-1.5" />}
                    {showForm ? 'Cancelar' : 'Nueva Obra Social'}
                </GlassButton>
            </div>
            {showForm && (
                <div className="glass-subtle rounded-xl p-3 flex gap-2 items-end">
                    <Field label="Nombre"><Input value={nombre} onChange={e => setNombre(e.target.value)} placeholder="OSDE" /></Field>
                    <Field label="Código"><Input value={codigo} onChange={e => setCodigo(e.target.value)} placeholder="01" /></Field>
                    <Field label="Planes (Opcional)"><Input value={planes} onChange={e => setPlanes(e.target.value)} placeholder="Ej: 210, 310" /></Field>
                    <GlassButton onClick={guardar} loading={isPending} className="shrink-0">{editingId ? 'Guardar' : 'Crear'}</GlassButton>
                </div>
            )}
            <div className="space-y-1">
                {obrasSociales.map((os: any) => (
                    <div key={os.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-0 py-3 sm:py-2.5 px-3 rounded-xl hover:bg-muted/30 transition-colors group border-b border-border/10 last:border-b-0 sm:border-0">
                        <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-foreground">{os.nombre}</p>
                            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                                {os.codigo && <span className="text-xs font-mono text-muted-foreground bg-white/5 px-1.5 rounded">{os.codigo}</span>}
                                {os.planes && <span className="text-[10px] font-medium bg-primary/10 text-primary px-1.5 py-0.5 rounded-md border border-primary/20">Planes: {os.planes}</span>}
                            </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3 w-full sm:w-auto">
                            <div className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                                <button
                                    onClick={() => abrirEditar(os)}
                                    className="p-1.5 rounded-md hover:bg-sidebar-accent text-muted-foreground hover:text-foreground transition-colors"
                                    title="Modificar obra social"
                                >
                                    <Pencil className="h-4 w-4" />
                                </button>
                                <button
                                    onClick={() => borrarObraSocial(os.id)}
                                    className="p-1.5 rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                                    title="Eliminar obra social"
                                >
                                    <Trash className="h-4 w-4" />
                                </button>
                            </div>

                            <button onClick={() => { startTransition(async () => { await toggleObraSocial(os.id, !os.activo) }) }}
                                className={cn('text-xs px-2 py-0.5 rounded-lg cursor-pointer shrink-0', os.activo ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300' : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400')}>
                                {os.activo ? 'Activa' : 'Inactiva'}
                            </button>
                        </div>
                    </div>
                ))}
            </div>

            <ConfirmModal
                open={!!confirmDeleteId}
                onOpenChange={(open) => !open && setConfirmDeleteId(null)}
                title="Eliminar obra social"
                description="¿Seguro que deseas eliminar esta obra social? Esta acción no se puede deshacer y puede afectar la información de los pacientes que la utilicen."
                onConfirm={onConfirmDelete}
                isPending={isPending}
                confirmText="Eliminar"
            />
        </div>
    )
}

/* ──────────── Helper Component: TimeSelect ──────────── */
function TimeSelect({ value, onChange, disabled }: { value: string; onChange: (v: string) => void; disabled?: boolean }) {
    const options = Array.from({ length: 144 }, (_, i) => {
        const h = Math.floor(i / 6).toString().padStart(2, '0')
        const m = ((i % 6) * 10).toString().padStart(2, '0')
        return `${h}:${m}`
    })
    
    if (value && !options.includes(value)) {
        options.push(value)
        options.sort()
    }

    return (
        <select
            value={value}
            onChange={e => onChange(e.target.value)}
            disabled={disabled}
            className="bg-input/50 text-foreground rounded-lg px-2 py-1 text-xs h-8 focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-50 w-[5.5rem] sm:w-24 font-mono cursor-pointer border border-input hover:bg-input/80 transition-colors shadow-sm"
        >
            {options.map(opt => (
                <option key={opt} value={opt} className="bg-popover text-popover-foreground py-1">
                    {opt} hs
                </option>
            ))}
        </select>
    )
}

/* ──────────── Helper: Slots Generator ──────────── */
function getSlotsForShift(apertura?: string, cierre?: string): string[] {
    if (!apertura || !cierre) return []
    const [apH, apM] = apertura.split(':').map(Number)
    const [ciH, ciM] = cierre.split(':').map(Number)
    let currH = apH
    let currM = apM
    const slots: string[] = []

    while (currH < ciH || (currH === ciH && currM < ciM)) {
        const endM = currM + 20
        const endH = currH + Math.floor(endM / 60)
        const rEndM = endM % 60
        if (endH > ciH || (endH === ciH && rEndM > ciM)) break
        slots.push(`${currH.toString().padStart(2, '0')}:${currM.toString().padStart(2, '0')}`)
        currM += 20
        if (currM >= 60) {
            currH++
            currM -= 60
        }
    }
    return slots
}

/* ──────────── Tab: Horarios ──────────── */
type EsquemaFechas = {
    activo_manana: boolean; apertura_manana: string; cierre_manana: string
    activo_tarde: boolean; apertura_tarde: string; cierre_tarde: string
    web_activo_manana: boolean; web_activo_tarde: boolean; web_slots_deshabilitados: string[]
}

const ESQUEMA_FECHAS_DEFAULT: EsquemaFechas = {
    activo_manana: true, apertura_manana: '09:00', cierre_manana: '13:00',
    activo_tarde: true, apertura_tarde: '14:00', cierre_tarde: '18:00',
    web_activo_manana: true, web_activo_tarde: true, web_slots_deshabilitados: [],
}

function fechaAStr(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function TabHorarios({ horarios: initialHorarios, profesionales }: { horarios: any[]; profesionales: any[] }) {
    const [isPending, startTransition] = useTransition()
    const activeProfs = profesionales.filter(p => p.activo)
    const [selectedProfId, setSelectedProfId] = useState<string>(() => {
        return activeProfs[0]?.id || profesionales[0]?.id || ''
    })
    const ordered = [1, 2, 3, 4, 5, 6, 0]
    const [expandedWebDia, setExpandedWebDia] = useState<number | null>(null)

    const targetOptions = activeProfs.map(p => ({
        id: p.id,
        label: `Dr/a. ${p.nombre} ${p.apellido}`
    }))

    const getHorariosFor = (profId: string) => {
        const filtered = initialHorarios ? initialHorarios.filter((x: any) => x.profesional_id === profId) : []
        
        return ordered.map(d => {
            let h = filtered.find((x: any) => x.dia === d)
            
            // If professional schedule doesn't exist yet, fallback to a sensible template
            if (!h) {
                const generalH = initialHorarios ? initialHorarios.find((x: any) => !x.profesional_id && x.dia === d) : null
                if (generalH) {
                    h = { ...generalH, profesional_id: profId }
                }
            }

            const base = h ?? { dia: d, apertura_manana: '09:00', cierre_manana: '13:00', apertura_tarde: '14:00', cierre_tarde: '18:00', activo: false }
            
            return {
                ...base,
                activo: base.activo ?? false,
                activo_manana: base.activo_manana !== undefined ? Boolean(base.activo_manana) : true,
                activo_tarde: base.activo_tarde !== undefined ? Boolean(base.activo_tarde) : true,
                apertura_manana: base.apertura_manana || (base.apertura || '09:00'),
                cierre_manana: base.cierre_manana || '13:00',
                apertura_tarde: base.apertura_tarde || '14:00',
                cierre_tarde: base.cierre_tarde || (base.cierre || '18:00'),
                web_personalizado: Boolean(base.web_personalizado),
                web_activo_manana: base.web_activo_manana !== undefined ? Boolean(base.web_activo_manana) : true,
                web_activo_tarde: base.web_activo_tarde !== undefined ? Boolean(base.web_activo_tarde) : true,
                web_slots_deshabilitados: Array.isArray(base.web_slots_deshabilitados) ? base.web_slots_deshabilitados : [],
                profesional_id: profId
            }
        })
    }

    const [horarios, setHorarios] = useState<any[]>(() => getHorariosFor(selectedProfId))

    const profSel = profesionales.find(p => p.id === selectedProfId)
    const [modo, setModo] = useState<'recurrente' | 'fechas'>(profSel?.modo_disponibilidad === 'fechas' ? 'fechas' : 'recurrente')
    const [fechasAtencion, setFechasAtencion] = useState<string[]>(() => Array.isArray(profSel?.fechas_atencion) ? [...profSel.fechas_atencion] : [])
    const [fechasHorario, setFechasHorario] = useState<EsquemaFechas>(() => ({ ...ESQUEMA_FECHAS_DEFAULT, ...(profSel?.fechas_horario ?? {}) }))

    useEffect(() => {
        if (selectedProfId) {
            setHorarios(getHorariosFor(selectedProfId))
            const p = profesionales.find(x => x.id === selectedProfId)
            setModo(p?.modo_disponibilidad === 'fechas' ? 'fechas' : 'recurrente')
            setFechasAtencion(Array.isArray(p?.fechas_atencion) ? [...p.fechas_atencion] : [])
            setFechasHorario({ ...ESQUEMA_FECHAS_DEFAULT, ...(p?.fechas_horario ?? {}) })
        }
    }, [selectedProfId, initialHorarios, profesionales])

    function updateFechas<K extends keyof EsquemaFechas>(field: K, value: EsquemaFechas[K]) {
        setFechasHorario(f => ({ ...f, [field]: value }))
    }

    function guardarFechas() {
        if (fechasAtencion.length === 0) {
            glassAlert.error({ title: 'Error de Horarios', description: 'Marcá al menos una fecha de atención en el calendario.' })
            return
        }
        const f = fechasHorario
        if (!f.activo_manana && !f.activo_tarde) {
            glassAlert.error({ title: 'Error de Horarios', description: 'Activá al menos un turno (Mañana o Tarde).' })
            return
        }
        const toMin = (t: string) => { const [a, b] = t.split(':').map(Number); return a * 60 + b }
        if (f.activo_manana && toMin(f.cierre_manana) <= toMin(f.apertura_manana)) {
            glassAlert.error({ title: 'Error de Horarios', description: `El cierre de la mañana (${f.cierre_manana}) debe ser posterior a la apertura (${f.apertura_manana}).` })
            return
        }
        if (f.activo_tarde && toMin(f.cierre_tarde) <= toMin(f.apertura_tarde)) {
            glassAlert.error({ title: 'Error de Horarios', description: `El cierre de la tarde (${f.cierre_tarde}) debe ser posterior a la apertura (${f.apertura_tarde}).` })
            return
        }
        if (f.activo_manana && f.activo_tarde && toMin(f.apertura_tarde) < toMin(f.cierre_manana)) {
            glassAlert.error({ title: 'Error de Horarios', description: `El inicio de la tarde (${f.apertura_tarde}) no puede superponerse con el cierre de la mañana (${f.cierre_manana}).` })
            return
        }
        startTransition(async () => {
            const r = await actualizarProfesional(selectedProfId, {
                modo_disponibilidad: 'fechas',
                fechas_atencion: [...fechasAtencion].sort(),
                fechas_horario: fechasHorario,
            })
            r.error ? glassAlert.error({ title: 'Error', description: r.error }) : glassAlert.success({ title: 'Horarios actualizados correctamente' })
        })
    }

    function update(dia: number, field: string, value: any) {
        setHorarios(h => h.map(item => item.dia === dia ? { ...item, [field]: value } : item))
    }

    function toggleSlotWeb(dia: number, slot: string) {
        const item = horarios.find(x => x.dia === dia)
        if (!item) return
        const currentSlots: string[] = item.web_slots_deshabilitados || []
        const exists = currentSlots.includes(slot)
        const updated = exists ? currentSlots.filter(s => s !== slot) : [...currentSlots, slot]
        update(dia, 'web_slots_deshabilitados', updated)
    }

    function setAllSlotsWeb(dia: number, enableAll: boolean) {
        const item = horarios.find(x => x.dia === dia)
        if (!item) return
        if (enableAll) {
            update(dia, 'web_slots_deshabilitados', [])
        } else {
            const slotsM = item.activo_manana !== false ? getSlotsForShift(item.apertura_manana, item.cierre_manana) : []
            const slotsT = item.activo_tarde !== false ? getSlotsForShift(item.apertura_tarde, item.cierre_tarde) : []
            update(dia, 'web_slots_deshabilitados', [...slotsM, ...slotsT])
        }
    }

    function guardar() {
        if (!selectedProfId) {
            glassAlert.error({ title: 'Error', description: 'Seleccioná un profesional para guardar sus horarios.' })
            return
        }

        if (modo === 'fechas') {
            guardarFechas()
            return
        }

        for (const h of horarios) {
            if (!h.activo) continue;
            
            const tieneManana = h.activo_manana !== false
            const tieneTarde = h.activo_tarde !== false
            const labelDia = DIA_LABEL[h.dia]

            if (!tieneManana && !tieneTarde) {
                glassAlert.error({
                    title: 'Error de Horarios',
                    description: `En el día ${labelDia}, debés activar al menos un turno (Mañana o Tarde), o desactivar el día completo.`
                })
                return
            }

            let minM = 0, maxM = 0, minT = 0, maxT = 0

            if (tieneManana) {
                const [apMH, apMM] = (h.apertura_manana || '09:00').split(':').map(Number)
                const [ciMH, ciMM] = (h.cierre_manana || '13:00').split(':').map(Number)
                minM = apMH * 60 + apMM
                maxM = ciMH * 60 + ciMM

                if (maxM <= minM) {
                    glassAlert.error({
                        title: 'Error de Horarios',
                        description: `En el día ${labelDia}, el horario de cierre de la mañana (${h.cierre_manana}) debe ser posterior a la apertura (${h.apertura_manana}).`
                    })
                    return
                }
            }

            if (tieneTarde) {
                const [apTH, apTM] = (h.apertura_tarde || '14:00').split(':').map(Number)
                const [ciTH, ciTM] = (h.cierre_tarde || '18:00').split(':').map(Number)
                minT = apTH * 60 + apTM
                maxT = ciTH * 60 + ciTM

                if (maxT <= minT) {
                    glassAlert.error({
                        title: 'Error de Horarios',
                        description: `En el día ${labelDia}, el horario de cierre de la tarde (${h.cierre_tarde}) debe ser posterior a la apertura (${h.apertura_tarde}).`
                    })
                    return
                }
            }

            if (tieneManana && tieneTarde && minT < maxM) {
                glassAlert.error({
                    title: 'Error de Horarios',
                    description: `En el día ${labelDia}, el horario de inicio de la tarde (${h.apertura_tarde}) no puede ser anterior o superponerse con el cierre de la mañana (${h.cierre_manana}).`
                })
                return
            }
        }

        startTransition(async () => {
            const otherHorarios = initialHorarios ? initialHorarios.filter((x: any) => x.profesional_id !== selectedProfId) : []
            const updatedHorarios = horarios.map(h => ({
                ...h,
                profesional_id: selectedProfId
            }))
            const finalHorarios = [...otherHorarios, ...updatedHorarios]

            const r = await actualizarHorarios(finalHorarios)
            if (r.error) {
                glassAlert.error({ title: 'Error', description: r.error })
                return
            }
            const rm = await actualizarProfesional(selectedProfId, { modo_disponibilidad: 'recurrente' })
            rm.error ? glassAlert.error({ title: 'Error', description: rm.error }) : glassAlert.success({ title: 'Horarios actualizados correctamente' })
        })
    }

    return (
        <div className="glass rounded-2xl shadow-glass border border-border/60 p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/40 pb-5">
                <div className="flex items-center gap-3.5">
                    <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20 shrink-0">
                        <Clock className="h-5 w-5" />
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <h2 className="text-lg font-semibold text-foreground">Horarios de Atención</h2>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                            Disponibilidad operativa semanal, turnos matutinos y vespertinos por profesional
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-2 text-foreground">
                    <Label htmlFor="target-select" className="text-xs shrink-0 text-foreground font-medium">Configurar para:</Label>
                    <div className="w-56 relative">
                        <GlassSelect
                            value={selectedProfId}
                            onChange={(val) => {
                                setSelectedProfId(val)
                            }}
                            options={targetOptions}
                        />
                    </div>
                </div>
            </div>

            <div className="space-y-2">
                <div className="inline-flex p-1 rounded-xl bg-muted/40 border border-border/60 gap-1">
                    {([['recurrente', 'Días fijos'], ['fechas', 'Fechas puntuales']] as const).map(([val, label]) => (
                        <button
                            key={val}
                            type="button"
                            onClick={() => setModo(val)}
                            className={cn(
                                'px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer',
                                modo === val ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                            )}
                        >
                            {label}
                        </button>
                    ))}
                </div>
                <p className="text-xs text-muted-foreground">
                    {modo === 'fechas'
                        ? 'Elegí las fechas exactas en que atiende este profesional. Sólo esas fechas se ofrecen en la web y el bot.'
                        : 'Atiende los mismos días de la semana, todas las semanas.'}
                </p>
            </div>

            {modo === 'fechas' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    <div className="space-y-3">
                        <div className="rounded-2xl border border-white/10 glass shadow-glass p-2 w-fit">
                            <Calendar
                                mode="multiple"
                                locale={es}
                                selected={fechasAtencion.map(s => new Date(s + 'T00:00:00'))}
                                onSelect={(dates) => setFechasAtencion((dates ?? []).map(fechaAStr).sort())}
                                className="[--cell-size:--spacing(10)] [--cell-radius:0.65rem] bg-transparent p-2"
                                classNames={{
                                    month_caption: 'flex h-(--cell-size) w-full items-center justify-center',
                                    caption_label: 'text-sm font-semibold capitalize tracking-wide text-foreground select-none',
                                    button_previous: 'size-8 rounded-lg text-muted-foreground hover:text-foreground hover:bg-white/10 transition-colors',
                                    button_next: 'size-8 rounded-lg text-muted-foreground hover:text-foreground hover:bg-white/10 transition-colors',
                                    weekday: 'flex-1 text-[0.7rem] font-semibold uppercase tracking-wider text-muted-foreground/70 select-none',
                                    day: 'group/day relative aspect-square h-full w-full rounded-lg p-0 text-center select-none transition-colors hover:bg-primary/10',
                                    today: 'rounded-lg text-primary font-semibold ring-1 ring-inset ring-primary/40 data-[selected=true]:ring-0 data-[selected=true]:text-primary-foreground',
                                    outside: 'text-muted-foreground/40',
                                }}
                            />
                        </div>
                        <div className="text-xs text-muted-foreground">
                            {fechasAtencion.length === 0 ? (
                                <span className="italic">Todavía no marcaste ninguna fecha.</span>
                            ) : (
                                <>
                                    <span className="font-semibold text-foreground">{fechasAtencion.length} {fechasAtencion.length === 1 ? 'fecha' : 'fechas'}:</span>{' '}
                                    {[...fechasAtencion].sort().map(s => s.split('-').reverse().join('/')).join(', ')}
                                </>
                            )}
                        </div>
                    </div>
                    <div className="grid grid-cols-1 gap-3 content-start">
                        {([
                            { key: 'manana', label: 'Turno Mañana', Icon: Sun, color: 'text-amber-500' },
                            { key: 'tarde', label: 'Turno Tarde', Icon: Moon, color: 'text-indigo-500' },
                        ] as const).map(({ key, label, Icon, color }) => {
                            const activo = fechasHorario[`activo_${key}`]
                            return (
                                <div key={key} className={cn(
                                    'flex flex-col gap-2 p-2.5 rounded-lg border transition-all',
                                    activo ? 'bg-background/70 border-border/80 shadow-xs' : 'bg-muted/20 border-border/30 opacity-60'
                                )}>
                                    <div className="flex items-center justify-between border-b border-border/30 pb-1.5">
                                        <div className="flex items-center gap-1.5">
                                            <Icon className={cn('h-3.5 w-3.5', activo ? color : 'text-muted-foreground')} />
                                            <span className="text-xs font-semibold text-foreground">{label}</span>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => updateFechas(`activo_${key}`, !activo)}
                                            className={cn(
                                                'inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer border',
                                                activo
                                                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                                                    : 'bg-muted text-muted-foreground border-border/50 hover:bg-muted/80'
                                            )}
                                        >
                                            {activo ? 'Habilitado' : 'Desactivado'}
                                        </button>
                                    </div>
                                    {activo ? (
                                        <div className="flex items-center gap-2 justify-start pt-0.5">
                                            <TimeSelect value={fechasHorario[`apertura_${key}`]} onChange={val => updateFechas(`apertura_${key}`, val)} />
                                            <span className="text-xs text-muted-foreground font-medium">a</span>
                                            <TimeSelect value={fechasHorario[`cierre_${key}`]} onChange={val => updateFechas(`cierre_${key}`, val)} />
                                        </div>
                                    ) : (
                                        <div className="py-1 text-xs text-muted-foreground/80 italic">Sin atención en este turno</div>
                                    )}
                                </div>
                            )
                        })}
                        <p className="text-[11px] text-muted-foreground">El mismo horario aplica a todas las fechas marcadas.</p>
                    </div>
                </div>
            )}

            <div className={cn('space-y-3', modo === 'fechas' && 'hidden')}>
                {horarios.map(h => {
                    const isExpandedWeb = expandedWebDia === h.dia
                    const isMorningActive = h.activo && h.activo_manana !== false
                    const isAfternoonActive = h.activo && h.activo_tarde !== false

                    const slotsM = isMorningActive ? getSlotsForShift(h.apertura_manana, h.cierre_manana) : []
                    const slotsT = isAfternoonActive ? getSlotsForShift(h.apertura_tarde, h.cierre_tarde) : []
                    const totalSlots = [...slotsM, ...slotsT]
                    const disabledSlots: string[] = h.web_slots_deshabilitados || []
                    const activeWebSlotsCount = totalSlots.filter(s => !disabledSlots.includes(s)).length
                    const hasWebRestrictions = disabledSlots.length > 0 || h.web_activo_manana === false || h.web_activo_tarde === false

                    return (
                        <div 
                            key={h.dia} 
                            className={cn(
                                'flex flex-col gap-3 py-3.5 px-4 rounded-xl transition-all border', 
                                h.activo ? 'glass-subtle border-border/80 shadow-sm' : 'opacity-50 border-transparent bg-muted/20'
                            )}
                        >
                            {/* Dia Header */}
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-3">
                                    <button 
                                        type="button"
                                        onClick={() => update(h.dia, 'activo', !h.activo)}
                                        className={cn(
                                            'h-5 w-5 rounded flex items-center justify-center cursor-pointer border transition-colors', 
                                            h.activo ? 'bg-primary border-primary text-primary-foreground' : 'border-border bg-background'
                                        )}
                                        title={h.activo ? 'Desactivar día completo' : 'Activar día'}
                                    >
                                        {h.activo && <Check className="h-3 w-3 stroke-[3]" />}
                                    </button>
                                    <span className={cn('text-sm font-semibold', h.activo ? 'text-foreground' : 'text-muted-foreground')}>
                                        {DIA_LABEL[h.dia]}
                                    </span>
                                </div>

                                {h.activo && (
                                    <button
                                        type="button"
                                        onClick={() => setExpandedWebDia(isExpandedWeb ? null : h.dia)}
                                        className={cn(
                                            'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all border cursor-pointer',
                                            hasWebRestrictions
                                                ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30 hover:bg-amber-500/20'
                                                : 'bg-primary/10 text-primary border-primary/20 hover:bg-primary/20'
                                        )}
                                        title="Configurar qué horarios se exponen a los pacientes en el gestor web"
                                    >
                                        <Globe className="h-3.5 w-3.5" />
                                        <span>Turnos Web</span>
                                        {hasWebRestrictions ? (
                                            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-amber-500/20 text-amber-700 dark:text-amber-300 font-mono">
                                                {disabledSlots.length > 0 ? `-${disabledSlots.length}` : 'Limitado'}
                                            </span>
                                        ) : (
                                            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-mono">
                                                100%
                                            </span>
                                        )}
                                        {isExpandedWeb ? <ChevronUp className="h-3.5 w-3.5 ml-0.5" /> : <ChevronDown className="h-3.5 w-3.5 ml-0.5" />}
                                    </button>
                                )}
                            </div>

                            {/* Operational Shifts (Administration) */}
                            <div className="pl-0 sm:pl-8 grid grid-cols-1 md:grid-cols-2 gap-3 mt-0.5">
                                {/* Turno Mañana */}
                                <div className={cn(
                                    'flex flex-col gap-2 p-2.5 rounded-lg border transition-all',
                                    isMorningActive 
                                        ? 'bg-background/70 border-border/80 shadow-xs' 
                                        : 'bg-muted/20 border-border/30 opacity-60'
                                )}>
                                    <div className="flex items-center justify-between border-b border-border/30 pb-1.5">
                                        <div className="flex items-center gap-1.5">
                                            <Sun className={cn('h-3.5 w-3.5', isMorningActive ? 'text-amber-500' : 'text-muted-foreground')} />
                                            <span className="text-xs font-semibold text-foreground">Turno Mañana</span>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => update(h.dia, 'activo_manana', !isMorningActive)}
                                            disabled={!h.activo}
                                            className={cn(
                                                'inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer border',
                                                isMorningActive 
                                                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30' 
                                                    : 'bg-muted text-muted-foreground border-border/50 hover:bg-muted/80'
                                            )}
                                        >
                                            {isMorningActive ? 'Habilitado' : 'Desactivado'}
                                        </button>
                                    </div>

                                    {isMorningActive ? (
                                        <div className="flex items-center gap-2 justify-start pt-0.5">
                                            <TimeSelect 
                                                value={h.apertura_manana} 
                                                onChange={val => update(h.dia, 'apertura_manana', val)} 
                                                disabled={!h.activo || !isMorningActive} 
                                            />
                                            <span className="text-xs text-muted-foreground font-medium">a</span>
                                            <TimeSelect 
                                                value={h.cierre_manana} 
                                                onChange={val => update(h.dia, 'cierre_manana', val)} 
                                                disabled={!h.activo || !isMorningActive} 
                                            />
                                        </div>
                                    ) : (
                                        <div className="py-1 text-xs text-muted-foreground/80 italic flex items-center gap-1.5">
                                            <span>Sin atención en turno matutino</span>
                                        </div>
                                    )}
                                </div>

                                {/* Turno Tarde */}
                                <div className={cn(
                                    'flex flex-col gap-2 p-2.5 rounded-lg border transition-all',
                                    isAfternoonActive 
                                        ? 'bg-background/70 border-border/80 shadow-xs' 
                                        : 'bg-muted/20 border-border/30 opacity-60'
                                )}>
                                    <div className="flex items-center justify-between border-b border-border/30 pb-1.5">
                                        <div className="flex items-center gap-1.5">
                                            <Moon className={cn('h-3.5 w-3.5', isAfternoonActive ? 'text-indigo-500' : 'text-muted-foreground')} />
                                            <span className="text-xs font-semibold text-foreground">Turno Tarde</span>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => update(h.dia, 'activo_tarde', !isAfternoonActive)}
                                            disabled={!h.activo}
                                            className={cn(
                                                'inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer border',
                                                isAfternoonActive 
                                                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30' 
                                                    : 'bg-muted text-muted-foreground border-border/50 hover:bg-muted/80'
                                            )}
                                        >
                                            {isAfternoonActive ? 'Habilitado' : 'Desactivado'}
                                        </button>
                                    </div>

                                    {isAfternoonActive ? (
                                        <div className="flex items-center gap-2 justify-start pt-0.5">
                                            <TimeSelect 
                                                value={h.apertura_tarde} 
                                                onChange={val => update(h.dia, 'apertura_tarde', val)} 
                                                disabled={!h.activo || !isAfternoonActive} 
                                            />
                                            <span className="text-xs text-muted-foreground font-medium">a</span>
                                            <TimeSelect 
                                                value={h.cierre_tarde} 
                                                onChange={val => update(h.dia, 'cierre_tarde', val)} 
                                                disabled={!h.activo || !isAfternoonActive} 
                                            />
                                        </div>
                                    ) : (
                                        <div className="py-1 text-xs text-muted-foreground/80 italic flex items-center gap-1.5">
                                            <span>Sin atención en turno vespertino</span>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Subpanel: Disponibilidad en Turnos Web (Pacientes) */}
                            {h.activo && isExpandedWeb && (
                                <motion.div 
                                    initial={{ opacity: 0, height: 0 }}
                                    animate={{ opacity: 1, height: 'auto' }}
                                    exit={{ opacity: 0, height: 0 }}
                                    className="pl-0 sm:pl-8 mt-1 overflow-hidden"
                                >
                                    <div className="p-3.5 rounded-xl bg-muted/30 border border-primary/20 space-y-3">
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/40 pb-2.5">
                                            <div className="flex items-center gap-2">
                                                <SlidersHorizontal className="h-4 w-4 text-primary" />
                                                <span className="text-xs font-semibold text-foreground">
                                                    Horarios Disponibles para Pacientes en la Web
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-2 text-xs">
                                                <button
                                                    type="button"
                                                    onClick={() => setAllSlotsWeb(h.dia, true)}
                                                    className="px-2 py-0.5 rounded text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 transition-colors"
                                                >
                                                    Habilitar todos
                                                </button>
                                                <span className="text-border">|</span>
                                                <button
                                                    type="button"
                                                    onClick={() => setAllSlotsWeb(h.dia, false)}
                                                    className="px-2 py-0.5 rounded text-[11px] font-medium text-destructive hover:bg-destructive/10 transition-colors"
                                                >
                                                    Ocultar todos
                                                </button>
                                            </div>
                                        </div>

                                        <p className="text-[11px] text-muted-foreground leading-relaxed">
                                            Hacé click sobre los horarios para <strong>ocultarlos</strong> o <strong>habilitarlos</strong> en el gestor de turnos online de los pacientes. 
                                            La administración <em>siempre</em> mantendrá la disponibilidad completa desde &quot;Nuevo Turno&quot;.
                                        </p>

                                        {totalSlots.length === 0 ? (
                                            <div className="py-2 text-xs text-muted-foreground italic text-center">
                                                No hay turnos activos configurados para este día.
                                            </div>
                                        ) : (
                                            <div className="flex flex-wrap gap-1.5 pt-1">
                                                {totalSlots.map(slot => {
                                                    const isExcluded = disabledSlots.includes(slot)
                                                    return (
                                                        <button
                                                            key={slot}
                                                            type="button"
                                                            onClick={() => toggleSlotWeb(h.dia, slot)}
                                                            className={cn(
                                                                'px-2.5 py-1 rounded-lg text-xs font-mono font-medium transition-all border cursor-pointer flex items-center gap-1.5 select-none',
                                                                isExcluded
                                                                    ? 'bg-background/40 text-muted-foreground/60 border-border/40 line-through hover:border-border hover:text-foreground'
                                                                    : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20 shadow-xs'
                                                            )}
                                                            title={isExcluded ? `Habilitar ${slot} hs para reserva web` : `Ocultar ${slot} hs de la web`}
                                                        >
                                                            {isExcluded ? (
                                                                <EyeOff className="h-3 w-3 text-muted-foreground/50" />
                                                            ) : (
                                                                <Check className="h-3 w-3 text-emerald-500 stroke-[3]" />
                                                            )}
                                                            <span>{slot}</span>
                                                        </button>
                                                    )
                                                })}
                                            </div>
                                        )}

                                        <div className="text-[10px] text-muted-foreground/90 flex items-center gap-1.5 pt-1">
                                            <span className="inline-block w-2 h-2 rounded-full bg-emerald-500" />
                                            <span>Verde: Visible para pacientes en la web</span>
                                            <span className="inline-block w-2 h-2 rounded-full bg-muted-foreground/40 ml-2" />
                                            <span>Tachado: Solo reservable internamente por Administración</span>
                                        </div>
                                    </div>
                                </motion.div>
                            )}
                        </div>
                    )
                })}
            </div>

            <div className="flex justify-end pt-2 border-t border-border/40">
                <GlassButton onClick={guardar} loading={isPending}><Save className="h-4 w-4 mr-2" />Guardar horarios</GlassButton>
            </div>
        </div>
    )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div className="space-y-1.5">
            <Label className="text-xs text-foreground font-medium">{label}</Label>
            {children}
        </div>
    )
}

/* ──────────── Tab: Sonidos/Alertas ──────────── */
interface GlassSelectOption {
    id: string
    label: string
}

interface GlassSelectProps {
    value: string
    onChange: (value: string) => void
    options: GlassSelectOption[]
    placeholder?: string
    disabled?: boolean
}

function GlassSelect({ value, onChange, options, placeholder = 'Seleccionar...', disabled = false }: GlassSelectProps) {
    const [isOpen, setIsOpen] = useState(false)
    const containerRef = useRef<HTMLDivElement>(null)

    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setIsOpen(false)
            }
        }
        if (isOpen) {
            document.addEventListener('mousedown', handleClickOutside)
        }
        return () => {
            document.removeEventListener('mousedown', handleClickOutside)
        }
    }, [isOpen])

    const selectedOption = options.find(o => o.id === value)

    return (
        <div className="relative w-full text-foreground" ref={containerRef}>
            <button
                type="button"
                disabled={disabled}
                onClick={() => setIsOpen(!isOpen)}
                className="w-full flex items-center justify-between bg-input/40 border border-input hover:bg-input/60 active:scale-[0.98] rounded-xl text-xs px-3 py-2 text-foreground cursor-pointer transition-all duration-200 select-none disabled:opacity-50 disabled:pointer-events-none shadow-md"
            >
                <span className="truncate font-medium">{selectedOption ? selectedOption.label : placeholder}</span>
                <ChevronDown className={`h-3.5 w-3.5 text-muted-foreground transition-transform duration-200 shrink-0 ml-1.5 ${isOpen ? 'rotate-180' : ''}`} />
            </button>

            <AnimatePresence>
                {isOpen && (
                    <motion.div
                        initial={{ opacity: 0, y: -4, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -4, scale: 0.95 }}
                        transition={{ duration: 0.15, ease: 'easeOut' }}
                        className="absolute z-50 mt-1 w-full max-h-56 overflow-y-auto bg-popover text-popover-foreground shadow-[0_15px_35px_rgba(0,0,0,0.8)] rounded-xl p-1.5 border border-border focus:outline-none scrollbar-thin scrollbar-thumb-border/50 scrollbar-track-transparent"
                    >
                        <div className="space-y-0.5">
                            {options.map((option) => {
                                const isSelected = option.id === value
                                return (
                                    <button
                                        key={option.id}
                                        type="button"
                                        onClick={() => {
                                            onChange(option.id)
                                            setIsOpen(false)
                                        }}
                                        className={`w-full flex items-center justify-between text-left text-xs px-2.5 py-2 rounded-lg transition-all duration-150 cursor-pointer select-none ${
                                            isSelected
                                                ? 'bg-primary text-primary-foreground font-semibold shadow-sm'
                                                : 'hover:bg-accent hover:text-accent-foreground text-foreground'
                                        }`}
                                    >
                                        <span className="truncate">{option.label}</span>
                                        {isSelected && <Check className="h-3.5 w-3.5 text-primary-foreground shrink-0 ml-2" />}
                                    </button>
                                )
                            })}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}

const SONIDOS_DISPONIBLES = [
    { id: 'bell.ogg', label: 'Campana Clásica' },
    { id: 'chime.mp3', label: 'Campanilla (Chime)' },
    { id: 'ding.mp3', label: 'Timbre Digital (Ding)' },
    { id: 'beep.mp3', label: 'Beep Corto' },
    { id: 'chello.mp3', label: 'Violonchelo Alerta' },
    { id: 'door.mp3', label: 'Timbre de Entrada (Door)' },
    { id: 'chord.mp3', label: 'Acorde de Órgano (Chord)' },
    { id: 'sonar.mp3', label: 'Sonar Submarino (Sonar)' },
    { id: 'boing.mp3', label: 'Rebote Divertido (Boing)' },
    { id: 'alarm.mp3', label: 'Alarma Digital (Alarm)' },
]

interface ConfigNotificacion {
    sound: string
    volume: number
}

interface SonidosSettings {
    turno_nuevo: ConfigNotificacion
    alerta: ConfigNotificacion
    sistema: ConfigNotificacion
}

// ── Reservas online ──────────────────────────────────────────────
// Diseño: docs/plans/2026-10-08-roles-y-permisos-design.md §10
// Va acá y no en "Mi Portal Web", que es marca y textos, ni dentro de
// Horarios, que son días hábiles e intervalos.
function TabReservasOnline({ tenant }: { tenant: any }) {
    const [isPending, startTransition] = useTransition()
    const [eligeProfesional, setEligeProfesional] = useState<boolean>(
        tenant?.reserva_web_elige_profesional !== false
    )
    const [sillonCompartido, setSillonCompartido] = useState<boolean>(
        tenant?.agenda_sillon_compartido === true
    )

    function cambiar(valor: boolean) {
        setEligeProfesional(valor)
        startTransition(async () => {
            const res = await actualizarTenant({ reserva_web_elige_profesional: valor })
            if (res?.error) {
                setEligeProfesional(!valor)
                glassAlert.error({ title: 'No se pudo guardar', description: res.error })
            }
        })
    }

    function cambiarSillon(valor: boolean) {
        setSillonCompartido(valor)
        startTransition(async () => {
            const res = await actualizarTenant({ agenda_sillon_compartido: valor })
            if (res?.error) {
                setSillonCompartido(!valor)
                glassAlert.error({ title: 'No se pudo guardar', description: res.error })
            }
        })
    }

    return (
        <div className="space-y-6">
            <div>
                <h2 className="text-lg font-semibold text-foreground">Reservas online</h2>
                <p className="text-sm text-muted-foreground mt-1">
                    Cómo se comporta el formulario de turnos de tu web pública.
                </p>
            </div>

            <div className="glass rounded-xl p-4 sm:p-5 space-y-4">
                <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                        <p className="text-sm font-semibold text-foreground">
                            El paciente elige profesional
                        </p>
                        <p className="text-xs text-muted-foreground max-w-prose">
                            Activado, la reserva web empieza preguntando con quién se quiere atender.
                            Desactivado, el paciente elige tratamiento y horario, y el turno entra
                            sin profesional asignado: aparece en la agenda en el carril
                            «Sin asignar» para que recepción lo asigne.
                        </p>
                    </div>

                    <button
                        type="button"
                        role="switch"
                        aria-checked={eligeProfesional}
                        disabled={isPending}
                        onClick={() => cambiar(!eligeProfesional)}
                        className={cn(
                            'relative h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer disabled:opacity-60',
                            eligeProfesional ? 'bg-primary' : 'bg-muted-foreground/30'
                        )}
                    >
                        <span
                            className={cn(
                                'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform',
                                eligeProfesional ? 'translate-x-[22px]' : 'translate-x-0.5'
                            )}
                        />
                    </button>
                </div>
            </div>

            <div className="glass rounded-xl p-4 sm:p-5 space-y-4">
                <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                        <p className="text-sm font-semibold text-foreground">
                            Sillón compartido
                        </p>
                        <p className="text-xs text-muted-foreground max-w-prose">
                            Activado, un turno de cualquier profesional ocupa ese horario para
                            todos: usalo si el consultorio tiene un solo sillón y los profesionales
                            se turnan. Así la reserva online nunca ofrece una hora que otro
                            profesional ya tiene tomada en la agenda.
                            Desactivado, cada profesional tiene su propia agenda y pueden atender
                            en paralelo a la misma hora (varios consultorios o boxes).
                        </p>
                    </div>

                    <button
                        type="button"
                        role="switch"
                        aria-checked={sillonCompartido}
                        disabled={isPending}
                        onClick={() => cambiarSillon(!sillonCompartido)}
                        className={cn(
                            'relative h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer disabled:opacity-60',
                            sillonCompartido ? 'bg-primary' : 'bg-muted-foreground/30'
                        )}
                    >
                        <span
                            className={cn(
                                'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform',
                                sillonCompartido ? 'translate-x-[22px]' : 'translate-x-0.5'
                            )}
                        />
                    </button>
                </div>
            </div>
        </div>
    )
}

// ── Muela (asistente de voz) ─────────────────────────────────────
// Solo aparece si el consultorio tiene el add-on. Diseño: docs/superpowers/specs/2026-12-09-muela-asistente-voz-design.md
function TabMuela({ tenant }: { tenant: any }) {
    const [isPending, startTransition] = useTransition()
    const [profesionalesAgendan, setProfesionalesAgendan] = useState<boolean>(tenant?.muela_profesionales_agendan === true)
    const [uso, setUso] = useState<ResumenUso | null>(null)
    const [usoError, setUsoError] = useState<string | null>(null)
    // Host con el que el administrador tiene su sesión: es la dirección que hay que abrir en la tele (modo TV).
    const [host, setHost] = useState<string | null>(null)
    useEffect(() => { setHost(window.location.host) }, [])

    useEffect(() => {
        let cancelado = false
        getUsoMuela().then((r) => {
            if (cancelado) return
            if ('resumen' in r) setUso(r.resumen)
            else setUsoError(r.error)
        }).catch(() => { if (!cancelado) setUsoError('No se pudo leer el uso de Muela.') })
        return () => { cancelado = true }
    }, [])

    function cambiar(valor: boolean) {
        setProfesionalesAgendan(valor)
        startTransition(async () => {
            const res = await actualizarMuelaProfesionalesAgendan(valor)
            if (res?.error) {
                setProfesionalesAgendan(!valor)
                glassAlert.error({ title: 'No se pudo guardar', description: res.error })
            }
        })
    }

    return (
        <div className="space-y-6">
            <div>
                <h2 className="text-lg font-semibold text-foreground">Muela, asistente de voz</h2>
                <p className="text-sm text-muted-foreground mt-1">
                    Administración puede pedirle a Muela que agende, mueva o cancele turnos hablando. Toda escritura queda como propuesta y se confirma antes de hacerse.
                </p>
            </div>

            <div className="glass rounded-xl p-4 sm:p-5 space-y-4">
                <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                        <p className="text-sm font-semibold text-foreground">
                            Los profesionales agendan a sus pacientes
                        </p>
                        <p className="text-xs text-muted-foreground max-w-prose">
                            Activado, cada profesional puede pedirle a Muela que agende a SUS pacientes (los que tiene asignados)
                            en SU agenda, y que mueva o cancele SUS turnos. No puede tocar la agenda ni los pacientes de otro profesional.
                            Desactivado, los profesionales solo le piden ver su agenda.
                        </p>
                    </div>

                    <button
                        type="button"
                        role="switch"
                        aria-checked={profesionalesAgendan}
                        aria-label="Los profesionales agendan a sus pacientes"
                        disabled={isPending}
                        onClick={() => cambiar(!profesionalesAgendan)}
                        className={cn(
                            'relative h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer disabled:opacity-60',
                            profesionalesAgendan ? 'bg-primary' : 'bg-muted-foreground/30'
                        )}
                    >
                        <span
                            className={cn(
                                'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform',
                                profesionalesAgendan ? 'translate-x-[22px]' : 'translate-x-0.5'
                            )}
                        />
                    </button>
                </div>
            </div>

            <PantallasTV host={host} />

            <PanelUsoMuela uso={uso} error={usoError} />
        </div>
    )
}

function PanelUsoMuela({ uso, error }: { uso: ResumenUso | null; error: string | null }) {
    if (error) return <p className="text-sm text-muted-foreground">{error}</p>
    if (!uso) return <p className="text-sm text-muted-foreground">Cargando el uso de Muela…</p>

    const colorBarra = uso.nivel === 'limite' ? 'bg-red-500' : uso.nivel === 'aviso' ? 'bg-amber-500' : 'bg-primary'
    const maxDia = Math.max(1, ...uso.porDia.map((d) => d.total))
    const filaRes: Array<[string, number]> = [
        ['Resueltos', uso.resultados.ok + uso.resultados.propuesta],
        ['Con preguntas de vuelta', uso.resultados.pregunta],
        ['Rechazados', uso.resultados.rechazado],
        ['Con error', uso.resultados.error],
    ]
    const seg = (ms: number | null) => (ms === null ? '—' : `${(ms / 1000).toFixed(1)} s`)

    return (
        <div className="glass rounded-xl p-4 sm:p-5 space-y-5">
            <div>
                <h3 className="text-sm font-semibold text-foreground">Uso de Muela</h3>
                <p className="text-xs text-muted-foreground mt-0.5">Comandos de voz y texto de todo el equipo.</p>
            </div>

            <div className="space-y-1.5">
                <div className="flex items-baseline justify-between text-sm">
                    <span className="font-medium text-foreground">Hoy</span>
                    <span className="tabular-nums text-muted-foreground"><strong className="text-foreground">{uso.hoy}</strong> de {uso.tope}</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={uso.porcentajeHoy} aria-valuemin={0} aria-valuemax={100} aria-label="Uso diario de Muela">
                    <div className={cn('h-full rounded-full transition-all', colorBarra)} style={{ width: `${uso.porcentajeHoy}%` }} />
                </div>
                {uso.nivel !== 'normal' && (
                    <p className={cn('text-xs', uso.nivel === 'limite' ? 'text-red-600' : 'text-amber-600')}>
                        {uso.nivel === 'limite' ? 'Llegaron al límite de hoy. Vuelve a estar disponible mañana.' : 'Falta poco para el límite de hoy.'}
                    </p>
                )}
            </div>

            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {([['Últimos 7 días', uso.ultimos7], ['Últimos 30 días', uso.ultimos30], ['Por voz', uso.entradas.audio], ['Escritos', uso.entradas.texto]] as Array<[string, number]>).map(([t, v]) => (
                    <div key={t} className="rounded-lg bg-muted/50 px-3 py-2">
                        <dt className="text-[11px] text-muted-foreground">{t}</dt>
                        <dd className="text-lg font-semibold tabular-nums text-foreground">{v}</dd>
                    </div>
                ))}
            </dl>

            <div>
                <p className="mb-2 text-xs font-medium text-muted-foreground">Comandos por día (últimos 14 días)</p>
                <div className="flex h-20 items-end gap-1" role="img" aria-label={`Comandos por día: ${uso.porDia.map((d) => d.total).join(', ')}`}>
                    {uso.porDia.map((d) => (
                        <div key={d.fecha} className="flex flex-1 flex-col items-center justify-end gap-1" title={`${d.fecha}: ${d.total}`}>
                            <div className="w-full rounded-t bg-primary/70" style={{ height: `${Math.max(d.total ? 6 : 2, (d.total / maxDia) * 100)}%`, opacity: d.total ? 1 : 0.25 }} />
                        </div>
                    ))}
                </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
                <ul className="space-y-1 text-sm">
                    {filaRes.map(([t, v]) => (
                        <li key={t} className="flex justify-between"><span className="text-muted-foreground">{t}</span><span className="tabular-nums font-medium">{v}</span></li>
                    ))}
                </ul>
                <ul className="space-y-1 text-sm">
                    <li className="flex justify-between"><span className="text-muted-foreground">Tiempo de respuesta típico</span><span className="tabular-nums font-medium">{seg(uso.latenciaP50)}</span></li>
                    <li className="flex justify-between"><span className="text-muted-foreground">En el 5 % más lento</span><span className="tabular-nums font-medium">{seg(uso.latenciaP95)}</span></li>
                    <li className="flex justify-between"><span className="text-muted-foreground">Texto procesado (tokens)</span><span className="tabular-nums font-medium">{(uso.tokensIn + uso.tokensOut).toLocaleString('es-AR')}</span></li>
                </ul>
            </div>
        </div>
    )
}

function TabSonidos() {
    const [settings, setSettings] = useState<SonidosSettings>({
        turno_nuevo: { sound: 'bell.ogg', volume: 0.5 },
        alerta: { sound: 'chime.mp3', volume: 0.5 },
        sistema: { sound: 'beep.mp3', volume: 0.5 },
    })

    useEffect(() => {
        const saved = localStorage.getItem('consultorio-alvarez:notification-settings')
        if (saved) {
            try {
                const parsed = JSON.parse(saved)
                setSettings(prev => ({
                    ...prev,
                    ...parsed
                }))
            } catch (e) {
                console.error('Error al cargar config de sonidos:', e)
            }
        }
    }, [])

    function updateSetting(tipo: keyof SonidosSettings, field: keyof ConfigNotificacion, value: any) {
        setSettings(prev => ({
            ...prev,
            [tipo]: {
                ...prev[tipo],
                [field]: value
            }
        }))
    }

    function probarSonido(soundFile: string, volume: number) {
        if (!soundFile) return
        const audio = new Audio(`/sounds/${soundFile}`)
        audio.volume = volume
        audio.play().catch(err => {
            console.error('Error al reproducir audio de prueba:', err)
            const isNotAllowed = err.name === 'NotAllowedError'
            glassAlert.error({
                title: isNotAllowed ? 'Autoplay Bloqueado' : 'Error de Audio',
                description: isNotAllowed
                    ? 'El navegador bloqueó la reproducción de audio. Hace clic en cualquier parte de la pantalla e intentalo de nuevo.'
                    : `No se pudo reproducir el sonido: ${err.message || err.name}`
            })
        })
    }

    function guardar() {
        localStorage.setItem('consultorio-alvarez:notification-settings', JSON.stringify(settings))
        glassAlert.success({
            title: 'Configuración guardada',
            description: 'Las preferencias de sonido se guardaron en tu navegador.'
        })
    }

    const selectOptions = [{ id: '', label: 'Desactivado' }, ...SONIDOS_DISPONIBLES]

    return (
        <div className="glass rounded-2xl shadow-glass border border-border/60 p-6 space-y-6">
            <div className="flex items-center gap-3.5 border-b border-border/40 pb-5">
                <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20 shrink-0">
                    <Volume2 className="h-5 w-5" />
                </div>
                <div>
                    <h2 className="text-lg font-semibold text-foreground">Sonidos y Alertas Acústicas</h2>
                    <p className="text-xs text-muted-foreground mt-0.5">
                        Personalizá los timbres y el nivel de volumen para cada evento operativo del consultorio
                    </p>
                </div>
            </div>

            <div className="space-y-4">
                {/* Nuevo Turno */}
                <div className="glass-subtle rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 border border-border/20">
                    <div className="space-y-1 md:max-w-xs">
                        <p className="text-sm font-semibold text-foreground flex items-center gap-2">
                            <span className="h-2 w-2 rounded-full bg-primary" />
                            Nuevos Turnos
                        </p>
                        <p className="text-xs text-muted-foreground">
                            Sonido al recibir una reserva en línea desde la web pública.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 md:flex-1 md:justify-end">
                        <div className="w-full sm:w-48">
                            <GlassSelect
                                value={settings.turno_nuevo.sound}
                                onChange={val => updateSetting('turno_nuevo', 'sound', val)}
                                options={selectOptions}
                            />
                        </div>
                        <div className="flex items-center gap-2 flex-1 sm:flex-none">
                            <input
                                type="range"
                                min="0"
                                max="1"
                                step="0.05"
                                value={settings.turno_nuevo.volume}
                                onChange={e => updateSetting('turno_nuevo', 'volume', parseFloat(e.target.value))}
                                className="w-24 accent-primary cursor-pointer h-1.5 bg-border rounded-lg appearance-none"
                            />
                            <span className="text-[10px] text-muted-foreground w-8 text-right font-mono">
                                {Math.round(settings.turno_nuevo.volume * 100)}%
                            </span>
                        </div>
                        <button
                            type="button"
                            onClick={() => probarSonido(settings.turno_nuevo.sound, settings.turno_nuevo.volume)}
                            disabled={!settings.turno_nuevo.sound}
                            className="inline-flex items-center justify-center rounded-xl text-sm font-medium transition-all duration-200 disabled:pointer-events-none disabled:opacity-50 cursor-pointer select-none glass shadow-glass hover:shadow-glass-lg text-foreground p-2 h-9 w-9 hover:scale-105 active:scale-95"
                        >
                            <Volume2 className="h-4 w-4" />
                        </button>
                    </div>
                </div>

                {/* Alertas Críticas */}
                <div className="glass-subtle rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 border border-border/20">
                    <div className="space-y-1 md:max-w-xs">
                        <p className="text-sm font-semibold text-foreground flex items-center gap-2">
                            <span className="h-2 w-2 rounded-full bg-destructive animate-pulse" />
                            Avisos y Alertas
                        </p>
                        <p className="text-xs text-muted-foreground">
                            Sonido al registrarse alertas críticas o cancelaciones de turnos.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 md:flex-1 md:justify-end">
                        <div className="w-full sm:w-48">
                            <GlassSelect
                                value={settings.alerta.sound}
                                onChange={val => updateSetting('alerta', 'sound', val)}
                                options={selectOptions}
                            />
                        </div>
                        <div className="flex items-center gap-2 flex-1 sm:flex-none">
                            <input
                                type="range"
                                min="0"
                                max="1"
                                step="0.05"
                                value={settings.alerta.volume}
                                onChange={e => updateSetting('alerta', 'volume', parseFloat(e.target.value))}
                                className="w-24 accent-primary cursor-pointer h-1.5 bg-border rounded-lg appearance-none"
                            />
                            <span className="text-[10px] text-muted-foreground w-8 text-right font-mono">
                                {Math.round(settings.alerta.volume * 100)}%
                            </span>
                        </div>
                        <button
                            type="button"
                            onClick={() => probarSonido(settings.alerta.sound, settings.alerta.volume)}
                            disabled={!settings.alerta.sound}
                            className="inline-flex items-center justify-center rounded-xl text-sm font-medium transition-all duration-200 disabled:pointer-events-none disabled:opacity-50 cursor-pointer select-none glass shadow-glass hover:shadow-glass-lg text-foreground p-2 h-9 w-9 hover:scale-105 active:scale-95"
                        >
                            <Volume2 className="h-4 w-4" />
                        </button>
                    </div>
                </div>

                {/* Sistema / Avisos Generales */}
                <div className="glass-subtle rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 border border-border/20">
                    <div className="space-y-1 md:max-w-xs">
                        <p className="text-sm font-semibold text-foreground flex items-center gap-2">
                            <span className="h-2 w-2 rounded-full bg-blue-500" />
                            Sistema y Mensajes
                        </p>
                        <p className="text-xs text-muted-foreground">
                            Sonido para notificaciones de mantenimiento, avisos generales o logs.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 md:flex-1 md:justify-end">
                        <div className="w-full sm:w-48">
                            <GlassSelect
                                value={settings.sistema.sound}
                                onChange={val => updateSetting('sistema', 'sound', val)}
                                options={selectOptions}
                            />
                        </div>
                        <div className="flex items-center gap-2 flex-1 sm:flex-none">
                            <input
                                type="range"
                                min="0"
                                max="1"
                                step="0.05"
                                value={settings.sistema.volume}
                                onChange={e => updateSetting('sistema', 'volume', parseFloat(e.target.value))}
                                className="w-24 accent-primary cursor-pointer h-1.5 bg-border rounded-lg appearance-none"
                            />
                            <span className="text-[10px] text-muted-foreground w-8 text-right font-mono">
                                {Math.round(settings.sistema.volume * 100)}%
                            </span>
                        </div>
                        <button
                            type="button"
                            onClick={() => probarSonido(settings.sistema.sound, settings.sistema.volume)}
                            disabled={!settings.sistema.sound}
                            className="inline-flex items-center justify-center rounded-xl text-sm font-medium transition-all duration-200 disabled:pointer-events-none disabled:opacity-50 cursor-pointer select-none glass shadow-glass hover:shadow-glass-lg text-foreground p-2 h-9 w-9 hover:scale-105 active:scale-95"
                        >
                            <Volume2 className="h-4 w-4" />
                        </button>
                    </div>
                </div>
            </div>

            <div className="flex justify-end pt-2">
                <GlassButton onClick={guardar}><Save className="h-4 w-4 mr-2" />Guardar configuración</GlassButton>
            </div>
        </div>
    )
}
