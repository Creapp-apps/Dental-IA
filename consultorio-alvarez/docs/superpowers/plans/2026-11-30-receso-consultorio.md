# Receso del Consultorio — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permitir cerrar un consultorio por completo durante un rango de fechas, mostrando un cartel de receso en la web pública y apagando CinthIA, configurable por tenant.

**Architecture:** El rango vive en columnas de `tenants` (viaja gratis en `resolveTenant`'s `select('*')`). Un core puro `enReceso(receso, hoyAR)` decide. Cada superficie pública valida server-side y corta: layout público → pantalla de receso; `crearReservaPublica` → rechaza; webhook de WhatsApp → auto-reply y corta antes de despachar a reservas o guardia.

**Tech Stack:** Next.js (App Router, server components), Supabase (Postgres + migraciones SQL), TypeScript, Vitest, Tailwind.

**Spec:** `docs/superpowers/specs/2026-11-30-receso-consultorio-design.md`

## Global Constraints

- Zona horaria de evaluación del rango: `America/Argentina/Buenos_Aires` (verbatim). "Hoy" = fecha local AR, no UTC.
- Rango **inclusivo** en ambos extremos. Ambas fechas NULL = sin receso.
- La pantalla de receso NO usa handlers JS inline (`onclick`/`<script>` sin nonce): CSP estricta en prod (finding #8). Componente React normal de Next = OK.
- El panel de administración (`(admin)`, `(portal)`) NUNCA se bloquea por receso.
- `tsc --noEmit` es el gate de tipos. Lint no gatea. Tests: `npx vitest run`.
- Copy de UI en es-AR rioplatense.

## Review Focus

- **Borde de medianoche AR / off-by-one:** `hoyEnAR()` debe dar la fecha local AR, no UTC; a las 22:00 AR del día `hasta` el consultorio sigue cerrado. → test en Task 2.
- **Rango parcial (solo `desde` o solo `hasta`):** no debe cerrar ni abrir por error; falta cualquiera de las dos → `enReceso` = false. → test en Task 2.
- **Día de reapertura:** el día `hasta` es el último cerrado; `hasta + 1` debe estar ABIERTO. → test en Task 2 (límite inclusive).
- **`resolveTenant` falla o tira excepción:** la web pública debe quedar ABIERTA (operar normal), nunca pantalla blanca. → test/guard en Task 3 (try/catch, default open).
- **Mensaje de guardia durante receso:** un inbound durante el receso no debe llegar NI a `procesarMensajeAutonomo` NI al flujo de guardia. → verificación de orden del gate en Task 5.

---

### Task 1: Migración DB + tipo `TenantInfo`

**Files:**
- Create: `supabase/migrations/056_receso_consultorio.sql`
- Create: `supabase/migrations/056_receso_consultorio_rollback.sql`
- Modify: `src/lib/tenant.ts` (interface `TenantInfo`, ~líneas 3-18)

**Interfaces:**
- Produces: columnas `receso_desde date`, `receso_hasta date`, `receso_titulo text`, `receso_mensaje text` en `tenants`. `TenantInfo` con esos 4 campos opcionales (`receso_desde?: string | null`, etc. — Postgres `date` llega como string `YYYY-MM-DD`).

- [ ] **Step 1: Escribir la migración**

```sql
alter table tenants
  add column if not exists receso_desde   date,
  add column if not exists receso_hasta   date,
  add column if not exists receso_titulo  text,
  add column if not exists receso_mensaje text;
```

- [ ] **Step 2: Escribir el rollback** (`drop column if exists` de las 4).

- [ ] **Step 3: Aplicar la migración** en la DB (Supabase) según el flujo del repo.

- [ ] **Step 4: Agregar los 4 campos a `TenantInfo`** en `src/lib/tenant.ts`. No tocar `resolveTenant` (ya hace `select('*')`).

- [ ] **Step 5: Verificar** `npx tsc --noEmit` → exit 0.

- [ ] **Step 6: Commit** `feat(receso): columnas de receso en tenants + tipo`.

---

### Task 2: Core `enReceso` + `hoyEnAR` (TDD)

**Files:**
- Create: `src/lib/receso/receso-core.ts`
- Test: `src/lib/receso/receso-core.test.ts`

**Interfaces:**
- Produces:
  - `export interface RecesoRango { desde?: string | null; hasta?: string | null }`
  - `export function enReceso(receso: RecesoRango, hoyAR: string): boolean`
  - `export function hoyEnAR(now?: Date): string` — devuelve `YYYY-MM-DD` en `America/Argentina/Buenos_Aires`.

- [ ] **Step 1: Escribir los tests que fallan**

```ts
import { describe, it, expect } from 'vitest'
import { enReceso, hoyEnAR } from './receso-core'

describe('enReceso', () => {
  const r = { desde: '2026-12-18', hasta: '2027-01-03' }
  it('dentro del rango = true (primer día, día medio, último día)', () => {
    expect(enReceso(r, '2026-12-18')).toBe(true)
    expect(enReceso(r, '2026-12-25')).toBe(true)
    expect(enReceso(r, '2027-01-03')).toBe(true)
  })
  it('fuera del rango = false (día previo y día de reapertura)', () => {
    expect(enReceso(r, '2026-12-17')).toBe(false)
    expect(enReceso(r, '2027-01-04')).toBe(false)
  })
  it('rango parcial o vacío = false', () => {
    expect(enReceso({ desde: '2026-12-18', hasta: null }, '2026-12-20')).toBe(false)
    expect(enReceso({ desde: null, hasta: '2027-01-03' }, '2026-12-20')).toBe(false)
    expect(enReceso({ desde: null, hasta: null }, '2026-12-20')).toBe(false)
  })
})

describe('hoyEnAR', () => {
  it('23:30 UTC del 3 ene sigue siendo 2027-01-03 en AR (UTC-3 → 20:30)', () => {
    expect(hoyEnAR(new Date('2027-01-03T23:30:00Z'))).toBe('2027-01-03')
  })
  it('02:30 UTC del 4 ene es todavía 2027-01-03 en AR (23:30 del 3)', () => {
    expect(hoyEnAR(new Date('2027-01-04T02:30:00Z'))).toBe('2027-01-03')
  })
})
```

- [ ] **Step 2: Correr y verificar que falla** — `npx vitest run src/lib/receso/receso-core.test.ts` → FAIL (módulo no existe).

- [ ] **Step 3: Implementar `receso-core.ts`.** `enReceso`: false si falta `desde` o `hasta`; si no, `hoyAR >= desde && hoyAR <= hasta` (comparación lexicográfica de `YYYY-MM-DD`). `hoyEnAR`: `Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(now ?? new Date())` (en-CA da `YYYY-MM-DD`).

- [ ] **Step 4: Correr y verificar que pasa** → PASS.

- [ ] **Step 5: Commit** `feat(receso): core enReceso + hoyEnAR con tests`.

---

### Task 3: Gate web + componente `RecesoScreen`

**Files:**
- Create: `src/components/receso/RecesoScreen.tsx`
- Modify: `src/app/(public)/layout.tsx`

**Interfaces:**
- Consumes: `enReceso`, `hoyEnAR` (Task 2); `TenantInfo.receso_*` (Task 1).
- Produces: `RecesoScreen` que recibe `{ titulo, mensaje, desde, hasta, logoUrl }` y renderiza el cartel full-screen.

- [ ] **Step 1: Crear `RecesoScreen`** — componente a pantalla completa, animado/estilizado (navy Dentalva), con logo del tenant, título, mensaje y fechas formateadas es-AR ("Volvemos el lunes 4 de enero"). Sin JS inline. Respetar `prefers-reduced-motion`. El look lo mockeamos y se muestra en navegador antes de cerrarlo (ver handoff).

- [ ] **Step 2: Enganchar el gate en `(public)/layout.tsx`.** Reusar el `resolveTenant(rawHost)` ya presente (ampliar el cast a incluir `receso_*`). Si `enReceso({ desde: tenant.receso_desde, hasta: tenant.receso_hasta }, hoyEnAR())`, retornar `<RecesoScreen .../>` en lugar de `{children}`. Mantener el `try/catch`: si `resolveTenant` falla, seguir con el sitio normal (ABIERTO) — nunca romper (Review Focus).

- [ ] **Step 3: Verificar** `npx tsc --noEmit` → exit 0, y build local `npm run build` → compila.

- [ ] **Step 4: Commit** `feat(receso): pantalla de receso + gate en layout público`.

---

### Task 4: Gate server action `crearReservaPublica`

**Files:**
- Modify: `src/lib/actions/reservas.ts` (tras línea ~408, dentro de `crearReservaPublica`)

**Interfaces:**
- Consumes: `enReceso`, `hoyEnAR` (Task 2). `getTenantBySlug` ya hace `select('*')` → `receso_*` presentes.

- [ ] **Step 1: Agregar el guard** justo después de `const tenant = await getTenantBySlug(data.tenantSlug); if (!tenant) return { error: 'Consultorio no encontrado' }`:
  si `enReceso({ desde: tenant.receso_desde, hasta: tenant.receso_hasta }, hoyEnAR())`, `return { error: 'El consultorio está en receso' }` sin tocar la DB. (Misma forma `{ error }` que ya usa la función.)

- [ ] **Step 2: Verificar** `npx tsc --noEmit` → exit 0.

- [ ] **Step 3: Commit** `feat(receso): rechazar crearReservaPublica en receso`.

---

### Task 5: Gate bot WhatsApp (webhook) — apaga TODO el bot

**Files:**
- Create: helper `getRecesoByTenantId` en `src/lib/receso/receso-db.ts`
- Modify: `src/app/api/webhooks/whatsapp/route.ts` (tras resolver `tenantId`, ~línea 223-229, antes de despachar a guardia/autónomo)

**Interfaces:**
- Consumes: `enReceso`, `hoyEnAR` (Task 2); `enviarTextoWhatsApp(creds, toPhone, body)` y `getWhatsAppCredentialsForTenant(tenantId)` (ya existen).
- Produces: `export async function getRecesoByTenantId(tenantId: string): Promise<{ desde: string | null; hasta: string | null; titulo: string | null; mensaje: string | null }>` — un `select('receso_desde, receso_hasta, receso_titulo, receso_mensaje')` de `tenants` por id (admin client).

- [ ] **Step 1: Crear `getRecesoByTenantId`** en `src/lib/receso/receso-db.ts`.

- [ ] **Step 2: Enganchar el gate en el webhook.** Después de `const tenantId = await resolveTenantByPhoneNumberId(...)` (y su guard de null), y una vez conocidos el teléfono del remitente y las creds (`getWhatsAppCredentialsForTenant(tenantId)`): si `enReceso(await getRecesoByTenantId(tenantId), hoyEnAR())`, enviar `enviarTextoWhatsApp(creds, fromPhone, mensajeDeReceso)` (usar `receso_mensaje`, con default es-AR + fecha de reapertura) y `return` con 200 **antes** de cualquier dispatch a `procesarMensajeAutonomo` o a los handlers de `whatsapp-guardia.ts`.

- [ ] **Step 3: Verificar orden (Review Focus):** revisar que el `return` del gate está antes de TODA rama que llame a `procesarMensajeAutonomo`, `enviarMenuTriageWhatsApp`, `enviarTipsYPropuestaTurno` o `agendarTurnoGuardiaWhatsApp`. `npx tsc --noEmit` → exit 0.

- [ ] **Step 4: Commit** `feat(receso): apagar bot WhatsApp (reservas + guardia) en receso`.

---

### Task 6: Config UI (rango + mensaje + vista previa)

**Files:**
- Modify: `src/components/config/ConfigView.tsx` (dentro de `TabHorarios`)

**Interfaces:**
- Consumes: `actualizarTenant(updates)` (`src/lib/actions/config.ts`) — acepta cualquier `updates`, así que `{ receso_desde, receso_hasta, receso_titulo, receso_mensaje }` va directo. `RecesoScreen` (Task 3) para la vista previa.

- [ ] **Step 1: Agregar sección "Receso / Vacaciones"** en `TabHorarios`: dos date pickers (desde/hasta), inputs título y mensaje, y un resumen de estado ("Cerrado del 18 dic al 3 ene — reabre 4 ene" / "Sin receso programado"). Botón "Quitar receso" que limpia el rango (setea las fechas a null).

- [ ] **Step 2: Guardar** vía `actualizarTenant({ receso_desde, receso_hasta, receso_titulo, receso_mensaje })`. Validación mínima: si hay una fecha, exigir la otra; `hasta >= desde`.

- [ ] **Step 3: Panel "Vista previa"** que renderiza `RecesoScreen` con los valores actuales del formulario (desacoplado del gate real; no por query param).

- [ ] **Step 4: Verificar** `npx tsc --noEmit` → exit 0, `npm run build` → compila.

- [ ] **Step 5: Commit** `feat(receso): configuración de receso + vista previa`.

---

## Notas de verificación final

- `npx vitest run` (core de Task 2 verde).
- `npx tsc --noEmit` exit 0 en todo el branch.
- El fix NO depende de JS inline en popups, así que dev refleja prod; la pantalla se valida con el panel de vista previa.
- Recordatorio infra: el status rojo "Vercel – dental-ia" del proyecto duplicado `ecdm-houses` (Hobby/crons) es ruido; el prod real es `mazasebastians-projects`.
