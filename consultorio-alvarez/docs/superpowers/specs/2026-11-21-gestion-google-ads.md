# Spec — Servicio de Gestión de Google Ads (Dental-IA / CreApp)

**Fecha:** 2026-11-21
**Fuente original:** `~/Downloads/Plan de trabajo y checklist gestión de Google Ads.docx` (checklist operativo del servicio)
**Producto:** Dental-IA, producto oficial de CreApp – Software Lab.

## 1. Qué es el servicio

Gestión y administración de campañas de Google Ads para clientes (consultorios) bajo **fee mensual**. La inversión publicitaria la paga el cliente directo a Google; CreApp cobra por administrar. El método operativo (onboarding, auditoría, armado de campañas, rutina semanal/mensual/trimestral, reporte) vive en el .docx y es trabajo humano, no código.

## 2. Ventaja y alcance de producto

CreApp controla **la web pública y el CRM** de cada cliente. Eso permite medir el ciclo completo: clic → lead → cita → venta, y devolver esas conversiones a Google Ads. El trabajo de **código** es habilitar esa medición de punta a punta dentro de la plataforma Dental-IA.

## 3. Decisiones de producto (cerradas)

1. **MVP = reporte cruzado completo** (costo por lead / lead calificado / venta, cruzando Ads con CRM).
2. **Integración por Google Ads API** (no solo CSV).
3. **Feature con add-on**: solo tenants que pagan el add-on de Ads ven la medición/reporte de Ads. Flag por tenant + RLS.
4. **Valor de conversión = estimado por tipo de lead**, NO venta directa. En onboarding se pregunta el ticket promedio del consultorio y se fija un valor referencial por etapa (ej. `valor_lead_calificado`, `valor_cita`). `cobros` queda como dato real para afinar, no como lo que se sube a Ads.
5. **Tiempo de respuesta = métrica interna** (no se sube a Ads). Mide el tiempo hasta que **un humano** atiende un lead que el bot no cierra. Heurística v1: primer saliente manual (no-bot) en la bandeja de WhatsApp + botón "marcar atendido" como override + regla aparte para leads de reserva web (sin hilo). Imperfección aceptada: alimenta una alerta interna, no un valor contable.
6. **Landing única + UTM (opción A)** para el MVP. Variantes de landing por campaña (A/B) = fase 2.
7. **MCC con `creapp.ar@gmail.com`** (cuenta oficial de CreApp, dueña de la plataforma). Creds server-side en `tenant_integrations` provider `google_ads`, nunca en el cliente.
8. **Developer token**: trámite paso a paso, sin apuro. El schema y la captura NO lo esperan; solo la subida offline y el import de costo (Plan B) dependen de él.
9. **Banner de consentimiento = default en TODOS los sitios públicos** (plataforma). La medición/reporte de Ads queda gateada por el add-on.

## 4. Mapeo al código existente

- Multi-tenant: `tenants` (`supabase-schema.sql:21`). Flags por-tenant ya se usan como booleans.
- Integraciones: `tenant_integrations` (`:89`), `provider` + `credentials JSONB` + `is_active`.
- Lead web: `src/lib/actions/reservas.ts` → `crearReservaPublica` (`:370`), inserta `pacientes` (`:619`) y `turnos` (`:668`, `origen:'ONLINE'`).
- Lead del bot: `src/lib/whatsapp-guardia.ts:282` (turno `ONLINE` desde WhatsApp, sin gclid).
- Forms de reserva (clientes): `src/components/landing/ReservarForm.tsx` y `src/components/landing-v2/booking/BookingForm.tsx`.
- Layout público: `src/app/(public)/layout.tsx` (donde va GTM/GA4/consent).
- Venta real: tabla `cobros` (`:184`), `turno_id` + `monto_total/monto_pagado` + `estado`.
- Alertas: tabla `notificaciones` (mig 049) + push (`sendPushToRole`, `reservas.ts:711`).
- Cron existente: `src/app/api/cron`.
- Páginas legales ya presentes: `/privacidad`, `/cookies`, `/terminos`, `/reembolsos` (hoy solo informativas, sin gate funcional).

## 5. División en planes

- **Plan A — Fundaciones MVP** (sin developer token): consent + tracking, flag add-on + id de GTM por tenant, schema de atribución + captura (web y bot), embudo + alerta de lead sin atender. Entrega software funcionando: captura de gclid/UTM, leads con atribución visibles, alertas y banner de consentimiento vivo.
- **Plan B — Integración Google Ads** (requiere developer token): UI de creds `google_ads` + config de valores estimados, subida de conversiones offline por cron, import de costo por API, dashboard de reporte cruzado. Se escribe al arrancar el trámite del token.

## 6. Requisitos legales (a resolver en paralelo, fuera de código)

- Base legal + política de privacidad por tenant (Ley 25.326, AR): consentimiento del lead, link a política.
- Consent Mode v2 real (no solo la página informativa).
- Customer Data Terms de Google para Enhanced Conversions (consentimiento del usuario para subir email/teléfono hasheado).
- Developer token de Google Ads (revisión de Google).
- Contrato: CreApp administrador, cuenta y datos del cliente, rol de encargado de tratamiento, sin garantía de resultados.
