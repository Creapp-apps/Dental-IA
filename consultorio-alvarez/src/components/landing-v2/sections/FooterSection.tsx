'use client'

import { pushEvento } from '@/lib/marketing/eventos'
import Link from 'next/link'
import { CLINIC } from '@/lib/landing-constants'
import { MapPin, Phone, Mail, Clock, ShieldCheck } from 'lucide-react'
import type { LandingConfig } from '@/lib/types/landing'
import { TenantLogo } from '@/components/ui/tenant-logo'

export function FooterSection({ 
    config, 
    clinicName, 
    slug 
}: { 
    config?: Partial<LandingConfig>
    clinicName?: string
    slug?: string 
}) {
    const isAlvarez = !slug || slug === 'alvarez'
    const effectiveClinicName = clinicName || ((config as any)?.logo_config?.text) || (isAlvarez ? CLINIC.name : 'Consultorio Odontológico')
    
    const defaultEmail = isAlvarez 
        ? CLINIC.email 
        : (slug === 'curadent' ? 'turnos@curadent.com.ar' : `turnos@${slug}.com.ar`)
    const defaultPhone = isAlvarez ? CLINIC.phone : '+54 9 11 0000-0000'
    const defaultAddress = isAlvarez ? `${CLINIC.address}, ${CLINIC.city}` : 'Atención Odontológica Personalizada'
    const defaultHours = isAlvarez ? CLINIC.hours : 'Lunes a Viernes 9–18hs'

    const address = config?.footer_address || defaultAddress
    const phone = config?.footer_phone || defaultPhone
    const email = config?.footer_email || defaultEmail
    const hours = config?.footer_hours || defaultHours

    return (
        <footer className="relative z-10 bg-gradient-to-b from-transparent to-white/70 backdrop-blur-sm">
            <div className="max-w-5xl mx-auto px-6 sm:px-10 py-14">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-10 text-center md:text-left">
                    {/* Brand */}
                    <div className="flex flex-col items-center md:items-start">
                        <div className="mb-3">
                            <TenantLogo
                                config={(config as any)?.logo_config}
                                colorPrimary={config?.color_primary}
                                fallbackName={effectiveClinicName}
                            />
                        </div>
                        <p className="text-sm text-gray-500 leading-relaxed max-w-xs mx-auto md:mx-0">
                            Atención odontológica de alta gama con tecnología de vanguardia.
                        </p>
                    </div>

                    {/* Contact */}
                    <div className="flex flex-col items-center md:items-start">
                        <h4 className="text-xs font-semibold tracking-[0.15em] uppercase text-gray-400 mb-4">Contacto</h4>
                        <div className="flex flex-col space-y-3 items-center md:items-start">
                            {(phone.split(/\|/)).map((p, idx) => {
                                const [num, lbl] = p.split('::')
                                const trimmedNum = num?.trim() || ''
                                const trimmedLbl = lbl?.trim() || ''
                                if (!trimmedNum && !trimmedLbl) return null
                                const telClean = trimmedNum.replace(/[^\d+]/g, '')
                                const isMobile = telClean.replace('+', '').length >= 10
                                const href = isMobile ? `https://wa.me/549${telClean.replace(/^\+?549?/, '')}` : `tel:${telClean}`
                                return (
                                    <a key={idx} href={href} onClick={() => pushEvento(isMobile ? 'click_whatsapp' : 'click_telefono', { ubicacion: 'footer' })} target={isMobile ? "_blank" : undefined} rel={isMobile ? "noopener noreferrer" : undefined} className="flex items-center gap-2 text-sm text-gray-600 transition-colors" style={{ '--tw-text-opacity': 1, ':hover': { color: 'var(--landing-primary, #0d9488)' } } as any}>
                                        <Phone className="h-3.5 w-3.5" />
                                        <span>
                                            {trimmedNum} {trimmedLbl && <span className="text-gray-400 font-medium">- {trimmedLbl}</span>}
                                        </span>
                                    </a>
                                )
                            })}
                            <a href={`mailto:${email}`} className="flex items-center gap-2 text-sm text-gray-600 transition-colors" style={{ '--tw-text-opacity': 1, ':hover': { color: 'var(--landing-primary, #0d9488)' } } as any}>
                                <Mail className="h-3.5 w-3.5" />
                                {email}
                            </a>
                            <a href={`https://maps.google.com/?q=${encodeURIComponent(address)}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-sm text-gray-600 transition-colors" style={{ '--tw-text-opacity': 1, ':hover': { color: 'var(--landing-primary, #0d9488)' } } as any}>
                                <MapPin className="h-3.5 w-3.5 shrink-0" />
                                {address}
                            </a>
                        </div>
                    </div>

                    {/* Hours */}
                    <div className="flex flex-col items-center md:items-start">
                        <h4 className="text-xs font-semibold tracking-[0.15em] uppercase text-gray-400 mb-4">Horarios</h4>
                        <span className="flex flex-col md:flex-row items-center md:items-start gap-2 text-sm text-gray-600">
                            <Clock className="h-3.5 w-3.5 shrink-0 hidden md:block" />
                            <span>{hours}</span>
                        </span>
                    </div>
                </div>

                <div className="mt-12 pt-6 border-t border-gray-100 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-gray-400">
                    <p>
                        © {new Date().getFullYear()} {((config as any)?.logo_config?.type === 'text' && (config as any)?.logo_config?.text) ? (config as any).logo_config.text : effectiveClinicName}. Todos los derechos reservados.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-gray-500">
                        <Link href="/privacidad" className="hover:text-gray-800 transition-colors">
                            Privacidad de Datos
                        </Link>
                        <span>•</span>
                        <Link href="/terminos" className="hover:text-gray-800 transition-colors">
                            Términos
                        </Link>
                        <span>•</span>
                        <Link href="/cookies" className="hover:text-gray-800 transition-colors">
                            Cookies
                        </Link>
                        <span>•</span>
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-medium">
                            <ShieldCheck className="size-3 text-emerald-600" />
                            Turnos Seguros con Dental-IA
                        </span>
                    </div>
                </div>
            </div>
        </footer>
    )
}
