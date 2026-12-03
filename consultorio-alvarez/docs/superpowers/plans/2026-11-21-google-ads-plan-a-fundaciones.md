# Gestión de Google Ads — Plan A (Fundaciones MVP) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Habilitar en Dental-IA la medición de punta a punta de leads de Google Ads (captura de atribución, embudo y alertas) y el consentimiento del sitio público, sin depender del developer token de Google.

**Architecture:** Un flag de add-on por tenant y un `gtm_container_id` por tenant (migración 052). Una tabla `atribucion_leads` (migración 053) que ata cada lead (turno) a su gclid/UTM, su fuente y su estado de embudo. La captura entra por una cookie de primer-party que los forms de reserva leen y pasan a `crearReservaPublica`; el bot de WhatsApp inserta su propia fila. El consentimiento (Consent Mode v2, default denegado) y GTM viven en el layout público, para todos los tenants. Una alerta por cron detecta leads sin atender. La lógica pura (parseo, fuente, construcción de fila, selección de leads sin atender) vive en funciones testeables; la DB/UI se verifica con `tsc` y prueba manual.

**Tech Stack:** Next.js 16 (App Router), Supabase (Postgres + RLS), TypeScript, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-21-gestion-google-ads.md`

## Global Constraints

- Multi-tenant con RLS: toda tabla nueva lleva `tenant_id UUID NOT NULL DEFAULT get_auth_tenant_id()` y políticas RLS por tenant, igual que las tablas existentes.
- Gate del add-on: la medición/UI de Ads solo para tenants con `addon_google_ads = true`. El banner de consentimiento es la única pieza que va a TODOS los sitios.
- Migraciones numeradas correlativas desde **052**, cada una con su `_rollback.sql`.
- El valor de conversión es estimado por tipo de lead (Plan B); Plan A NO calcula ni sube valores.
- `tsc --noEmit` es el gate; `lint` no gatea. Probar local antes de push (no deployar cada cambio de UI).
- Copy de UI en español rioplatense (es-AR).
- Cookie de atribución: nombre `da_attrib`, vida 90 días, primer-party. gclid no es PII: se captura siempre. Los tags de marketing (dataLayer/gtag) se disparan solo con consentimiento.
- Umbral de "lead sin atender": **30 minutos** desde `created_at` sin `primera_respuesta_at`.

## Review Focus

- **Lead sin atribución (reserva directa, sin gclid/UTM):** la fila de `atribucion_leads` se crea igual con `fuente='directo'` y campos null; no debe romper el alta de turno. (Cubierto en Task 7.)
- **Lead del bot de WhatsApp:** inserta `fuente='whatsapp'` con atribución null; el alta de turno del bot no debe fallar si el insert de atribución falla. (Cubierto en Task 8.)
- **Consentimiento denegado/ausente:** por default todo es `denied`; ningún tag de marketing dispara hasta el grant explícito. (Cubierto en Task 5.)
- **Doble reserva del mismo paciente:** cada reserva genera su propia fila de atribución atada a su `turno_id`, no se pisa la anterior. (Cubierto en Task 7.)
- **Lead ya atendido o perdido:** no debe generar alerta de "sin atender" aunque siga en estado temprano. (Cubierto en Task 11.)

---

## Task 1: Migración 052 — flag add-on + GTM por tenant

**Files:**
- Create: `supabase/migrations/052_tenant_addon_google_ads.sql`
- Create: `supabase/migrations/052_tenant_addon_google_ads_rollback.sql`

**Interfaces:**
- Produces: columnas `tenants.addon_google_ads BOOLEAN NOT NULL DEFAULT false` y `tenants.gtm_container_id TEXT` (nullable).

- [ ] **Step 1: Escribir la migración**

```sql
ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS addon_google_ads BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS gtm_container_id TEXT;
COMMENT ON COLUMN public.tenants.addon_google_ads IS 'Habilita la medición y el reporte de Google Ads para este tenant.';
COMMENT ON COLUMN public.tenants.gtm_container_id IS 'ID del contenedor GTM del sitio público del tenant (GTM-XXXX). NULL = sin GTM.';
```

- [ ] **Step 2: Escribir el rollback**

```sql
ALTER TABLE public.tenants
  DROP COLUMN IF EXISTS addon_google_ads,
  DROP COLUMN IF EXISTS gtm_container_id;
```

- [ ] **Step 3: Aplicar la migración en Supabase y verificar**

Verificar que las columnas existen: `addon_google_ads` default `false`, `gtm_container_id` nullable.

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/052_tenant_addon_google_ads.sql supabase/migrations/052_tenant_addon_google_ads_rollback.sql
git commit -m "feat(ads): flag addon_google_ads y gtm_container_id por tenant (mig 052)"
```

---

## Task 2: Migración 053 — enum de embudo + tabla `atribucion_leads`

**Files:**
- Create: `supabase/migrations/053_atribucion_leads.sql`
- Create: `supabase/migrations/053_atribucion_leads_rollback.sql`

**Interfaces:**
- Produces: tipo `estado_funnel AS ENUM ('nuevo','calificado','cita','venta','perdido')` y tabla `atribucion_leads` con RLS por tenant.

- [ ] **Step 1: Escribir la migración**

Tabla `atribucion_leads`: `id UUID PK`, `tenant_id UUID NOT NULL DEFAULT get_auth_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE`, `turno_id UUID REFERENCES turnos(id) ON DELETE CASCADE`, `paciente_id UUID REFERENCES pacientes(id) ON DELETE SET NULL`, `gclid TEXT`, `gbraid TEXT`, `wbraid TEXT`, `utm_source TEXT`, `utm_medium TEXT`, `utm_campaign TEXT`, `utm_term TEXT`, `utm_content TEXT`, `keyword TEXT`, `landing_url TEXT`, `fuente TEXT NOT NULL DEFAULT 'directo' CHECK (fuente IN ('web_ads','whatsapp','directo'))`, `estado_funnel estado_funnel NOT NULL DEFAULT 'nuevo'`, `primera_respuesta_at TIMESTAMPTZ`, `conversion_name TEXT`, `conversion_subida_at TIMESTAMPTZ`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.
Índices: `tenant_id`, `turno_id`, `estado_funnel`, y parcial `WHERE conversion_subida_at IS NULL`. RLS: habilitar y replicar el patrón de políticas por tenant usado en las tablas vecinas (select/insert/update por `tenant_id = get_auth_tenant_id()`).

- [ ] **Step 2: Escribir el rollback**

`DROP TABLE IF EXISTS public.atribucion_leads;` y `DROP TYPE IF EXISTS estado_funnel;`

- [ ] **Step 3: Aplicar y verificar**

Insertar y leer una fila de prueba bajo un tenant; confirmar que RLS aísla por tenant y que el default de `estado_funnel` es `'nuevo'`.

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/053_atribucion_leads.sql supabase/migrations/053_atribucion_leads_rollback.sql
git commit -m "feat(ads): tabla atribucion_leads + enum estado_funnel (mig 053)"
```

---

## Task 3: Núcleo de atribución (parseo, tipos, fuente)

**Files:**
- Create: `src/lib/marketing/atribucion.ts`
- Test: `src/lib/marketing/atribucion.test.ts`

**Interfaces:**
- Produces:
  - `interface Atribucion { gclid, gbraid, wbraid, utmSource, utmMedium, utmCampaign, utmTerm, utmContent, keyword }` (todos `string | null`).
  - `type FuenteLead = 'web_ads' | 'whatsapp' | 'directo'`.
  - `type EstadoFunnel = 'nuevo' | 'calificado' | 'cita' | 'venta' | 'perdido'` (espejo del enum de la mig 053; lo consumen Task 9 y Task 11).
  - `parseAtribucion(search: string): Atribucion` — lee un querystring (con o sin `?`).
  - `fuenteDeLead(a: Atribucion): FuenteLead` — `'web_ads'` si hay `gclid|gbraid|wbraid` o `utmSource`; si no, `'directo'`.

- [ ] **Step 1: Escribir el test**

```ts
test('parseAtribucion extrae gclid y utm', () => {
  const a = parseAtribucion('?gclid=abc123&utm_source=google&utm_campaign=implantes&keyword=precio+implante')
  expect(a.gclid).toBe('abc123')
  expect(a.utmSource).toBe('google')
  expect(a.utmCampaign).toBe('implantes')
  expect(a.keyword).toBe('precio implante')
})
test('parseAtribucion sin params devuelve todo null', () => {
  expect(parseAtribucion('')).toEqual({ gclid:null,gbraid:null,wbraid:null,utmSource:null,utmMedium:null,utmCampaign:null,utmTerm:null,utmContent:null,keyword:null })
})
test('fuenteDeLead web_ads con gclid', () => {
  expect(fuenteDeLead(parseAtribucion('?gclid=x'))).toBe('web_ads')
})
test('fuenteDeLead directo sin señales', () => {
  expect(fuenteDeLead(parseAtribucion(''))).toBe('directo')
})
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npm test -- atribucion`
Expected: FAIL (módulo no existe).

- [ ] **Step 3: Implementar `parseAtribucion` y `fuenteDeLead` en `src/lib/marketing/atribucion.ts`**

Usar `URLSearchParams`. Mapear `utm_source→utmSource`, etc. `keyword` desde `keyword` o `utm_term` como fallback.

- [ ] **Step 4: Correr el test y verificar que pasa**

Run: `npm test -- atribucion`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/marketing/atribucion.ts src/lib/marketing/atribucion.test.ts
git commit -m "feat(ads): núcleo de atribución (parseAtribucion, fuenteDeLead)"
```

---

## Task 4: Captura en cookie en el layout público

**Files:**
- Create: `src/components/marketing/CapturaAtribucion.tsx` (client component)
- Modify: `src/app/(public)/layout.tsx`
- Test: `src/lib/marketing/atribucion.test.ts` (agregar casos del merge)

**Interfaces:**
- Consumes: `parseAtribucion`, `Atribucion` (Task 3).
- Produces:
  - `mergeAtribucion(previa: Atribucion | null, nueva: Atribucion): Atribucion` en `atribucion.ts` — conserva la previa salvo que la nueva traiga señales (first-touch gana; no se pisa un gclid existente con null).
  - Cookie `da_attrib` (JSON de `Atribucion`, 90 días) escrita por `CapturaAtribucion` en el primer load con señales.

- [ ] **Step 1: Escribir el test del merge**

```ts
test('mergeAtribucion mantiene first-touch', () => {
  const previa = parseAtribucion('?gclid=first')
  const nueva = parseAtribucion('')
  expect(mergeAtribucion(previa, nueva).gclid).toBe('first')
})
test('mergeAtribucion toma la nueva si no hay previa', () => {
  expect(mergeAtribucion(null, parseAtribucion('?gclid=new')).gclid).toBe('new')
})
```

- [ ] **Step 2: Correr y verificar que falla**

Run: `npm test -- atribucion`
Expected: FAIL (`mergeAtribucion` no existe).

- [ ] **Step 3: Implementar `mergeAtribucion` y el client `CapturaAtribucion`**

`mergeAtribucion` en `atribucion.ts`. `CapturaAtribucion`: en `useEffect`, `parseAtribucion(window.location.search)`; si `fuenteDeLead !== 'directo'`, leer cookie previa, `mergeAtribucion`, escribir cookie `da_attrib` 90 días. Montar `<CapturaAtribucion />` en `(public)/layout.tsx`.

- [ ] **Step 4: Correr tests y `tsc`**

Run: `npm test -- atribucion && npx tsc --noEmit`
Expected: PASS, sin errores de tipo.

- [ ] **Step 5: Commit**

```bash
git add src/lib/marketing/atribucion.ts src/lib/marketing/atribucion.test.ts src/components/marketing/CapturaAtribucion.tsx "src/app/(public)/layout.tsx"
git commit -m "feat(ads): captura de atribución a cookie da_attrib en el sitio público"
```

---

## Task 5: Consent Mode v2 + GTM + banner (plataforma)

**Files:**
- Create: `src/lib/marketing/consent.ts`
- Create: `src/components/marketing/BannerConsentimiento.tsx` (client)
- Create: `src/components/marketing/GtmScript.tsx` (client)
- Modify: `src/app/(public)/layout.tsx`
- Test: `src/lib/marketing/consent.test.ts`

**Interfaces:**
- Consumes: `tenants.gtm_container_id` (Task 1), pasado como prop desde el server component que resuelve el tenant.
- Produces:
  - `type ConsentState = { analytics: boolean; ads: boolean }`.
  - `consentPorDefecto(): ConsentState` — todo `false` (denied).
  - `leerConsent(raw: string | null): ConsentState` — parsea la cookie `da_consent`; inválida/ausente → default.
  - Banner es-AR que setea la cookie `da_consent` y actualiza Consent Mode v2 vía `gtag('consent','update',...)`.

- [ ] **Step 1: Escribir el test**

```ts
test('consentPorDefecto todo denegado', () => {
  expect(consentPorDefecto()).toEqual({ analytics:false, ads:false })
})
test('leerConsent ausente -> default', () => {
  expect(leerConsent(null)).toEqual({ analytics:false, ads:false })
})
test('leerConsent concedido', () => {
  expect(leerConsent(JSON.stringify({analytics:true,ads:true}))).toEqual({ analytics:true, ads:true })
})
```

- [ ] **Step 2: Correr y verificar que falla**

Run: `npm test -- consent`
Expected: FAIL.

- [ ] **Step 3: Implementar `consent.ts`, `GtmScript`, `BannerConsentimiento`**

`GtmScript`: si hay `gtmContainerId`, inyecta GTM con `gtag('consent','default',{ ad_storage:'denied', analytics_storage:'denied', ad_user_data:'denied', ad_personalization:'denied' })` ANTES del tag. Banner: default denegado, botones "Aceptar"/"Rechazar", persiste `da_consent` y llama `consent update`. Montar ambos en `(public)/layout.tsx` para todos los tenants (banner siempre; GTM solo si hay container id).

- [ ] **Step 4: Correr tests y `tsc`**

Run: `npm test -- consent && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/marketing/consent.ts src/components/marketing/BannerConsentimiento.tsx src/components/marketing/GtmScript.tsx "src/app/(public)/layout.tsx"
git commit -m "feat(ads): Consent Mode v2 + GTM por tenant + banner de consentimiento"
```

---

## Task 6: Eventos de conversión al dataLayer

**Files:**
- Create: `src/lib/marketing/eventos.ts`
- Modify: forms y CTAs del sitio público (`src/components/landing/ReservarForm.tsx`, `src/components/landing-v2/booking/BookingForm.tsx`, y los botones de WhatsApp/teléfono de la landing)
- Test: `src/lib/marketing/eventos.test.ts`

**Interfaces:**
- Produces: `pushEvento(nombre: 'reserva_enviada' | 'click_whatsapp' | 'click_telefono', datos?: Record<string, unknown>): void` — hace `window.dataLayer.push({ event: nombre, ...datos })` de forma segura (no-op en SSR o sin dataLayer).

- [ ] **Step 1: Escribir el test**

```ts
test('pushEvento empuja al dataLayer', () => {
  const dl: any[] = []; (globalThis as any).window = { dataLayer: dl }
  pushEvento('reserva_enviada', { tenant: 't1' })
  expect(dl[0]).toMatchObject({ event: 'reserva_enviada', tenant: 't1' })
})
test('pushEvento no rompe sin window', () => {
  delete (globalThis as any).window
  expect(() => pushEvento('click_whatsapp')).not.toThrow()
})
```

- [ ] **Step 2: Correr y verificar que falla**

Run: `npm test -- eventos`
Expected: FAIL.

- [ ] **Step 3: Implementar `pushEvento` y llamarlo**

`pushEvento` en `eventos.ts`. Llamar `reserva_enviada` al éxito de la reserva en ambos forms; `click_whatsapp` y `click_telefono` en los CTAs correspondientes.

- [ ] **Step 4: Correr tests y `tsc`**

Run: `npm test -- eventos && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/marketing/eventos.ts src/lib/marketing/eventos.test.ts src/components/landing src/components/landing-v2
git commit -m "feat(ads): eventos de conversión (reserva, whatsapp, telefono) al dataLayer"
```

---

## Task 7: Persistir atribución en la reserva web

**Files:**
- Modify: `src/lib/actions/reservas.ts` (`crearReservaPublica`, firma en `:370` e insert de turno en `:668`)
- Modify: `src/components/landing/ReservarForm.tsx`, `src/components/landing-v2/booking/BookingForm.tsx`
- Create: `src/lib/marketing/fila-atribucion.ts`
- Test: `src/lib/marketing/fila-atribucion.test.ts`

**Interfaces:**
- Consumes: `Atribucion`, `fuenteDeLead` (Task 3); cookie `da_attrib` (Task 4).
- Produces:
  - `construirFilaAtribucion(input: { tenantId: string; turnoId: string; pacienteId: string | null; atribucion: Atribucion; landingUrl: string | null }): AtribucionLeadInsert` — arma la fila con `fuente = fuenteDeLead(atribucion)` y `conversion_name`/`estado_funnel` por default.
  - `crearReservaPublica` acepta campos opcionales `atribucion?: Atribucion` y `landingUrl?: string`.

- [ ] **Step 1: Escribir el test**

```ts
test('construirFilaAtribucion con gclid -> web_ads', () => {
  const fila = construirFilaAtribucion({ tenantId:'t', turnoId:'tu', pacienteId:'p', atribucion: parseAtribucion('?gclid=g'), landingUrl:'/reservar' })
  expect(fila).toMatchObject({ tenant_id:'t', turno_id:'tu', gclid:'g', fuente:'web_ads', estado_funnel:'nuevo' })
})
test('construirFilaAtribucion sin señales -> directo, campos null', () => {
  const fila = construirFilaAtribucion({ tenantId:'t', turnoId:'tu', pacienteId:'p', atribucion: parseAtribucion(''), landingUrl:null })
  expect(fila.fuente).toBe('directo')
  expect(fila.gclid).toBeNull()
})
```

- [ ] **Step 2: Correr y verificar que falla**

Run: `npm test -- fila-atribucion`
Expected: FAIL.

- [ ] **Step 3: Implementar y cablear**

Implementar `construirFilaAtribucion`. En los forms: leer cookie `da_attrib` + `window.location.pathname` y pasarlos a `crearReservaPublica`. En `crearReservaPublica`, después del insert de turno (`:682`), insertar la fila con el cliente admin. El insert de atribución va en try/catch: si falla, la reserva NO se cae (log y seguir).

- [ ] **Step 4: Correr tests y `tsc`**

Run: `npm test -- fila-atribucion && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Prueba manual**

Reservar con `?gclid=test123` en la URL → confirmar una fila en `atribucion_leads` con `gclid='test123'`, `fuente='web_ads'`, atada al `turno_id` correcto. Reservar sin params → fila `fuente='directo'`, el turno se crea igual.

- [ ] **Step 6: Commit**

```bash
git add src/lib/marketing/fila-atribucion.ts src/lib/marketing/fila-atribucion.test.ts src/lib/actions/reservas.ts src/components/landing src/components/landing-v2
git commit -m "feat(ads): persistir atribución del lead web en atribucion_leads"
```

---

## Task 8: Atribución del lead del bot de WhatsApp

**Files:**
- Modify: `src/lib/whatsapp-guardia.ts` (insert de turno en `:282`)
- Test: reutiliza `construirFilaAtribucion` (ya testeado en Task 7)

**Interfaces:**
- Consumes: `construirFilaAtribucion` (Task 7).

- [ ] **Step 1: Cablear la inserción**

Tras el insert de turno del bot, insertar fila en `atribucion_leads` con `construirFilaAtribucion({ ..., atribucion: parseAtribucion(''), landingUrl:null })` y forzar `fuente='whatsapp'`. En try/catch: si falla, el turno del bot no se cae.

- [ ] **Step 2: `tsc`**

Run: `npx tsc --noEmit`
Expected: sin errores.

- [ ] **Step 3: Prueba manual**

Generar un turno vía el bot → confirmar fila `fuente='whatsapp'`, atribución null, turno intacto.

- [ ] **Step 4: Commit**

```bash
git add src/lib/whatsapp-guardia.ts
git commit -m "feat(ads): fila de atribución fuente=whatsapp para leads del bot"
```

---

## Task 9: Embudo + marcar atendido (UI admin, gateado por add-on)

**Files:**
- Create: `src/lib/actions/marketing-leads.ts` (server actions)
- Create: `src/components/marketing/EmbudoLeadControls.tsx` (client, en la vista de turno/agenda admin)
- Test: `src/lib/actions/marketing-leads.test.ts` (lógica pura de transición)

**Interfaces:**
- Produces:
  - `transicionValida(desde: EstadoFunnel, hacia: EstadoFunnel): boolean` — valida el avance del embudo.
  - server action `actualizarEstadoLead(turnoId, estado)` y `marcarLeadAtendido(turnoId)` (setea `primera_respuesta_at = now()` si está null). Ambas chequean `addon_google_ads` del tenant; si no, rechazan.

- [ ] **Step 1: Escribir el test**

```ts
test('nuevo -> calificado válido', () => { expect(transicionValida('nuevo','calificado')).toBe(true) })
test('venta -> nuevo inválido', () => { expect(transicionValida('venta','nuevo')).toBe(false) })
test('cualquiera -> perdido válido', () => { expect(transicionValida('cita','perdido')).toBe(true) })
```

- [ ] **Step 2: Correr y verificar que falla**

Run: `npm test -- marketing-leads`
Expected: FAIL.

- [ ] **Step 3: Implementar**

`transicionValida` (orden `nuevo<calificado<cita<venta`, `perdido` desde cualquiera, sin retroceso). Server actions con guard de add-on. `EmbudoLeadControls`: botones de estado + "Marcar atendido", visibles solo si el tenant tiene el add-on.

- [ ] **Step 4: Correr tests y `tsc`**

Run: `npm test -- marketing-leads && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/actions/marketing-leads.ts src/lib/actions/marketing-leads.test.ts src/components/marketing/EmbudoLeadControls.tsx
git commit -m "feat(ads): embudo de lead + marcar atendido (gateado por add-on)"
```

---

## Task 10: Auto-marcar `primera_respuesta_at` en el saliente manual de WhatsApp

**Files:**
- Modify: el server action de envío manual de WhatsApp de la bandeja (trazar desde `src/lib/whatsapp*` / la acción que usa la bandeja de mensajes)

**Interfaces:**
- Consumes: `atribucion_leads` por `paciente_id`/teléfono.

- [ ] **Step 1: Cablear**

En el envío manual (no-bot) saliente, tras enviar, buscar el `atribucion_leads` del lead (por `paciente_id` del hilo, estado temprano, `primera_respuesta_at IS NULL`) y setear `primera_respuesta_at = now()`. Solo para salientes marcados como manuales, no del bot.

- [ ] **Step 2: `tsc`**

Run: `npx tsc --noEmit`
Expected: sin errores.

- [ ] **Step 3: Prueba manual**

Enviar un mensaje manual a un lead `nuevo` sin `primera_respuesta_at` → confirmar que queda seteado. Un mensaje del bot NO lo setea.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat(ads): primera_respuesta_at desde el saliente manual de WhatsApp"
```

---

## Task 11: Alerta de lead sin atender (cron)

**Files:**
- Create: `src/lib/marketing/leads-sin-atender.ts`
- Create o Modify: ruta de cron bajo `src/app/api/cron` (nuevo endpoint `leads-sin-atender`)
- Modify: `vercel.json` (registrar el cron)
- Test: `src/lib/marketing/leads-sin-atender.test.ts`

**Interfaces:**
- Consumes: filas de `atribucion_leads`; `notificaciones` + `sendPushToRole` (patrón de `reservas.ts:695` y `:711`).
- Produces: `leadsSinAtender(leads, ahora: Date, umbralMin = 30): Lead[]` — filtra `estado_funnel='nuevo'` && `primera_respuesta_at == null` && `created_at` más viejo que el umbral.

- [ ] **Step 1: Escribir el test**

```ts
const base = { estado_funnel:'nuevo', primera_respuesta_at:null }
test('lead viejo sin atender entra', () => {
  const leads = [{ ...base, id:'1', created_at:'2026-11-21T10:00:00Z' }]
  expect(leadsSinAtender(leads as any, new Date('2026-11-21T10:31:00Z'), 30).map(l=>l.id)).toEqual(['1'])
})
test('lead reciente no entra', () => {
  const leads = [{ ...base, id:'2', created_at:'2026-11-21T10:00:00Z' }]
  expect(leadsSinAtender(leads as any, new Date('2026-11-21T10:10:00Z'), 30)).toEqual([])
})
test('lead ya atendido no entra', () => {
  const leads = [{ ...base, id:'3', primera_respuesta_at:'2026-11-21T10:05:00Z', created_at:'2026-11-21T10:00:00Z' }]
  expect(leadsSinAtender(leads as any, new Date('2026-11-21T11:00:00Z'), 30)).toEqual([])
})
test('lead perdido no entra', () => {
  const leads = [{ id:'4', estado_funnel:'perdido', primera_respuesta_at:null, created_at:'2026-11-21T10:00:00Z' }]
  expect(leadsSinAtender(leads as any, new Date('2026-11-21T11:00:00Z'), 30)).toEqual([])
})
```

- [ ] **Step 2: Correr y verificar que falla**

Run: `npm test -- leads-sin-atender`
Expected: FAIL.

- [ ] **Step 3: Implementar la función y el cron**

`leadsSinAtender` puro. Endpoint de cron: por cada tenant con `addon_google_ads`, leer leads, aplicar `leadsSinAtender`, e insertar `notificaciones` (tipo `'alerta'`, `prioridad 'amarillo'`, `motivo 'lead_sin_atender'`) + push a `admin`. Evitar duplicar la alerta del mismo lead (chequear notificación previa por `referencia_id`). Registrar el cron en `vercel.json`.

- [ ] **Step 4: Correr tests y `tsc`**

Run: `npm test -- leads-sin-atender && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/marketing/leads-sin-atender.ts src/lib/marketing/leads-sin-atender.test.ts src/app/api/cron vercel.json
git commit -m "feat(ads): alerta de lead sin atender por cron (umbral 30 min)"
```

---

## Cierre del Plan A

Al terminar: el sitio público captura gclid/UTM a cookie y lo persiste por lead en `atribucion_leads` (web y bot), hay consentimiento Consent Mode v2 en todos los sitios, los tenants con add-on gestionan el embudo y reciben alertas de leads sin atender. Nada de esto depende del developer token. **Plan B** (creds `google_ads`, valores estimados, subida offline, import de costo, reporte cruzado) se escribe al arrancar el trámite del token.
