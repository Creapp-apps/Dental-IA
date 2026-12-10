# Muela — Modo TV Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Una página pública `/tv` que funciona en navegadores de smart TV viejos, se vincula al consultorio escaneando un QR con el celular de un administrador y muestra todo lo que muestra `/pantalla` (incluida la ficha del paciente).

**Architecture:** Tres tablas nuevas (`muela_tv_vinculos`, `muela_tv_dispositivos`, `muela_tv_eventos`) accedidas solo con `service_role`. `emitirPantalla` escribe cada evento también en `muela_tv_eventos`; la tele lo consulta con long-poll a `/api/tv/eventos` usando un pase propio (hash en base, revocable). La tele es HTML + CSS + un `tv.js` escrito a mano en ES2015 (sin Next/React/Tailwind), con funciones puras testeadas en Node.

**Tech Stack:** Next 16 (route handlers; leer `node_modules/next/dist/docs/` antes de tocarlos), Supabase/Postgres (migración 063), vitest, TypeScript (compilador usado solo para la guarda de sintaxis), librería nueva `qrcode` (solo servidor).

**Spec:** `docs/superpowers/specs/2026-12-10-muela-modo-tv-design.md` (leerla antes de empezar; este plan la implementa).

## Global Constraints

- Navegador mínimo de la tele: motor equivalente a **Chrome 51+ / WebKit 2017+**. `tv.js`: sintaxis **ES2015**, red con `XMLHttpRequest`. `tv.css`: sin `gap` en flex, `clamp()`, `color-mix()`, `@layer`, `@property`, `:is()`, `:where()`, `aspect-ratio`, `inset:`.
- Código de vinculación: **8 caracteres**, alfabeto sin `0 O 1 I L` (31 símbolos), vence a los **10 min**, un solo uso. Límite **10 vínculos por hora por `ip_hash`**; **429** si hay más de **200 pendientes** en 10 min.
- Pase: 32 bytes aleatorios en base64url, guardado solo como SHA-256 hex; se entrega **una única vez** a quien presenta el `secreto` (128 bits); el celular nunca lo ve; sin vencimiento, revocable.
- Long-poll de `/api/tv/eventos`: espera hasta **~20 s**, revisa la tabla cada **~1 s**, `maxDuration` 30; `ultimo_visto` se actualiza a lo sumo una vez por minuto.
- `POST /api/tv/ficha` solo responde si hay un evento `paciente` con ese `pacienteId` de ese consultorio en los últimos **5 minutos**. Nunca salen DNI, teléfono, email, dirección, obra social, notas ni importes (`armarFichaTV`).
- Retención: `muela_tv_eventos` y `muela_tv_vinculos` se borran a **1 día**, dentro del cron `diario` (sin cron nuevo).
- `/api/tv/*` no leen cookies ni sesión: solo `Authorization: Bearer <pase>` (o el `secreto` en el cuerpo para vincular). El pase no sirve en ningún otro endpoint.
- Migración **063** idempotente con `063_muela_tv_rollback.sql`, RLS activada **sin políticas** para `anon`/`authenticated`, probada en un Postgres temporal con roles reales (método en `docs/superpowers/plans/2026-12-10-muela-HANDOFF.md` §11).
- Quien vincula: `requireAdmin()` con consultorio en su sesión (`actor.tenantId`), consultorio con `tenants.addon_muela`; nunca se elige otro consultorio.
- Rutas: pública `/tv`, aprobación `/muela/vincular?c=<código>`, API `/api/tv/*`. Todo usa el host con el que se abrió `/tv` (sin dominio canónico).
- Reloj de la tele en hora de Argentina (UTC−3 fija), calculado a mano, sin `Intl`.
- Textos de UI en español rioplatense (voseo). Un archivo `'use server'` no exporta funciones con `service_role` que reciban solo un id sin guard.

## Review Focus

Cosas que el spec implica y que ninguna tarea probaría por sí sola; cada una tiene su test en la tarea indicada.

1. **La tele estuvo sin internet un rato y vuelve**: no debe reproducir un "escuchando" o una propuesta de hace una hora; solo eventos de los últimos 2 minutos, avanzando el `seq` igual. (Tarea 4)
2. **`localStorage` no disponible o que tira error** (modo restringido de algunos navegadores de tele): la tele sigue funcionando en memoria y vuelve a mostrar el QR en la próxima carga. (Tarea 10)
3. **Código mal tipeado a mano**: minúsculas, espacios, guiones, `O` por `0`. Se normaliza o se rechaza con mensaje claro. (Tarea 2)
4. **Dos administradores aprueban el mismo código a la vez, o el mismo código dos veces**: solo uno gana y el pase no se entrega dos veces. (Tarea 3)
5. **Texto con `</script>` o HTML en el nombre del consultorio, del paciente, de una observación o de un evento**: no se ejecuta ni rompe la página (configuración inyectada en `/tv` y escenas de `tv.js`). (Tareas 7 y 9)

## Estructura de archivos

| Archivo | Responsabilidad |
|---|---|
| `supabase/migrations/063_muela_tv.sql` / `_rollback.sql` | Tablas, índices, RLS sin políticas, `revoke` a `anon`/`authenticated` |
| `src/lib/muela/tv-core.ts` | Puro: constantes, códigos, hashes, URL de vinculación, tipos compartidos |
| `src/lib/muela/tv-vinculo.ts` | Servidor: crear/consultar/aprobar vínculos, QR |
| `src/lib/muela/tv-eventos.ts` | Servidor: pase, escritura y lectura de eventos, long-poll |
| `src/lib/muela/tv-ficha.ts` | Servidor: ficha por pase (ventana de 5 min) |
| `src/lib/muela/tv-pagina.ts` | Puro: HTML de `/tv` (con nonce y configuración) |
| `src/app/tv/route.ts`, `src/app/api/tv/{vinculo,vinculo/estado,eventos,ficha}/route.ts` | Envoltorios finos |
| `public/tv/tv.js`, `public/tv/tv.css` | La tele: lógica pura + capa de red/DOM + estilos |
| `src/lib/actions/muela-tv.ts` | Acciones de administración (`'use server'`) |
| `src/app/(admin)/muela/vincular/page.tsx`, `src/components/muela/VincularPantallaForm.tsx`, `src/components/config/PantallasTV.tsx` | Aprobación por QR y tarjeta de Configuración |
| Modificados: `src/lib/muela/pantalla.ts`, `src/lib/muela/retencion.ts`, `src/components/config/ConfigView.tsx` | Doble escritura de eventos, retención, tarjeta en `TabMuela` |
| Tests: `src/lib/muela/tv-*.test.ts` (incluye los de `tv.js`, que carga `public/tv/tv.js` con `createRequire`) | |

Rama de trabajo: `feature/muela-modo-tv`. Verificación estándar de cada tarea: `npx tsc --noEmit` limpio y el/los tests de la tarea en verde; al final de cada tarea `npx vitest run` completo en verde.

---

### Tarea 1: Migración 063

**Files:**
- Create: `supabase/migrations/063_muela_tv.sql`, `supabase/migrations/063_muela_tv_rollback.sql`

**Interfaces:**
- Produces (columnas que usan las tareas 3–5 y 13):
  - `muela_tv_vinculos(id uuid pk, codigo text unique check ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$', secreto_hash text not null, ip_hash text not null, estado text check in ('pendiente','aprobado','usado') default 'pendiente', tenant_id uuid null, nombre text null, aprobado_por uuid null, created_at timestamptz default now(), expira_at timestamptz not null)`
  - `muela_tv_dispositivos(id uuid pk, tenant_id uuid not null → tenants on delete cascade, nombre text not null, token_hash text not null unique, creado_por uuid null, created_at timestamptz default now(), ultimo_visto timestamptz null, revocado_at timestamptz null)`
  - `muela_tv_eventos(seq bigint generated always as identity pk, tenant_id uuid not null → tenants on delete cascade, payload jsonb not null, created_at timestamptz default now())`; índices `(tenant_id, seq)` y `(created_at)`; en vínculos `(expira_at)` y `(ip_hash, created_at)`.

- [ ] **Step 1:** Escribir `063_muela_tv.sql` en el estilo de `062` (comentario de cabecera, `create table if not exists`, `create index if not exists`, `alter table … enable row level security`, **sin** `create policy`, y `revoke all on … from anon, authenticated`; `grant all … to service_role`).
- [ ] **Step 2:** Escribir `063_muela_tv_rollback.sql` (`drop table if exists` de las tres, idempotente).
- [ ] **Step 3: Verificar en un Postgres temporal** (método del handoff §11: `initdb` en el scratchpad, roles `authenticated`/`anon`/`service_role`, `auth.uid()`/`get_user_tenant_id()` simulados, `tenants` mínima). Comprobar y anotar en el commit: (a) aplicar dos veces no falla; (b) como `anon` y como `authenticated`, `select` e `insert` en las tres tablas dan `permission denied`; (c) como `service_role` se puede insertar y leer; (d) un `codigo` con `0`, `O` o largo ≠ 8 viola el `check`; (e) dos dispositivos con el mismo `token_hash` violan el `unique`; (f) el rollback elimina las tablas y se puede repetir.
- [ ] **Step 4: Commit** `feat(muela): migración 063 — tablas del modo TV (vínculos, dispositivos, eventos)`.

---

### Tarea 2: Núcleo puro `tv-core.ts`

**Files:**
- Create: `src/lib/muela/tv-core.ts`; Test: `src/lib/muela/tv-core.test.ts`

**Interfaces:**
- Produces:
  - `ALFABETO_CODIGO: string` (31 símbolos, sin `0 O 1 I L`); `VINCULO_TTL_MS = 600_000`; `LIMITE_VINCULOS_POR_IP_HORA = 10`; `LIMITE_PENDIENTES = 200`; `VENTANA_FICHA_MS = 300_000`; `ESPERA_MAX_MS = 20_000`; `INTERVALO_CONSULTA_MS = 1_000`; `EDAD_MAX_EVENTO_MS = 120_000`; `RETENCION_TV_DIAS = 1`.
  - `generarCodigo(azar?: (n: number) => number): string` (8 caracteres del alfabeto)
  - `formatearCodigo(codigo: string): string` (`'ABCDEFGH'` → `'ABCD EFGH'`)
  - `normalizarCodigo(entrada: string): string | null` (mayúsculas, quita espacios y guiones; devuelve `null` si no son 8 del alfabeto)
  - `generarSecreto(): string` (16 bytes base64url), `generarPase(): string` (32 bytes base64url), `hashToken(valor: string): string` (SHA-256 hex), `hashIp(ip: string): string`
  - `origenDe(h: { get(n: string): string | null }): string` (`https://<x-forwarded-host o host>`; `http` solo si el host empieza con `localhost`)
  - `urlVincular(origen: string, codigo: string): string` → `${origen}/muela/vincular?c=${codigo}`
  - `textoVistoHace(ultimoVisto: string | null, ahora: Date): string` (`'nunca'`, `'hace un momento'` < 2 min, `'hace N min'`, `'hace N h'`, `'hace N días'`)
  - `export interface ConsultorioTV { nombre: string; logoUrl: string | null; color: string | null }`

- [ ] **Step 1: Tests** (`tv-core.test.ts`): `generarCodigo` en 5000 muestras tiene siempre 8 caracteres del alfabeto y nunca `0 O 1 I L`; `normalizarCodigo('abcd-efgh')`, `('ABCD EFGH')` → `'ABCDEFGH'`; `normalizarCodigo('ABCDEFG0')` y `('ABC')` → `null`; `hashToken('x')` es determinista, 64 hex y distinto de `hashToken('y')`; `generarPase()` dos veces distintos y de 43 caracteres base64url; `urlVincular('https://www.dentalva.ar','ABCDEFGH')` → `'https://www.dentalva.ar/muela/vincular?c=ABCDEFGH'`; `origenDe` con `x-forwarded-host`; `textoVistoHace` en sus cinco tramos.
- [ ] **Step 2:** Ejecutar `npx vitest run src/lib/muela/tv-core.test.ts` → falla (módulo inexistente).
- [ ] **Step 3:** Implementar `tv-core.ts` con `node:crypto` (`randomInt`, `randomBytes`, `createHash`); sin dependencias de Next.
- [ ] **Step 4:** Ejecutar el test → pasa.
- [ ] **Step 5: Commit** `feat(muela): núcleo puro del modo TV (códigos, hashes, constantes)`.

---

### Tarea 3: Vinculación en el servidor (`tv-vinculo.ts`)

**Files:**
- Create: `src/lib/muela/tv-vinculo.ts`; Test: `src/lib/muela/tv-vinculo.test.ts`; Modify: `package.json` (dependencias `qrcode`, `@types/qrcode`).

**Interfaces:**
- Consumes: `tv-core.ts` (todo lo de la Tarea 2); `createAdminClient` de `@/lib/supabase/admin`; `ActorConTenant` de `@/lib/auth/actor`.
- Produces:
  - `export interface VinculoCreado { codigo: string; codigoFormateado: string; secreto: string; expiraEn: string; urlVincular: string; qrSvg: string }`
  - `crearVinculo(origen: string, ip: string, ahora?: Date): Promise<{ status: 200; vinculo: VinculoCreado } | { status: 429; error: string }>`
  - `export type EstadoVinculo = { estado: 'pendiente' } | { estado: 'expirado' } | { estado: 'invalido' } | { estado: 'aprobado'; pase: string; consultorio: ConsultorioTV }`
  - `consultarVinculo(secreto: string, ahora?: Date): Promise<EstadoVinculo>`
  - `aprobarVinculo(actor: ActorConTenant, codigoCrudo: string, nombre: string, ahora?: Date): Promise<{ ok: true; nombre: string } | { ok: false; error: string }>`

- [ ] **Step 1:** `npm install qrcode` y `npm install -D @types/qrcode`; commitear el cambio de `package.json`/lock junto con la tarea.
- [ ] **Step 2: Tests** (mock de `@/lib/supabase/admin` con una "base" en memoria como la de `orquestador.test.ts`; mock de `qrcode` no hace falta: debe devolver un `<svg`):
  - `crearVinculo` devuelve `qrSvg` que empieza con `<svg`, `urlVincular` con el origen recibido y guarda solo `secreto_hash` (nunca el secreto) ni la IP en claro (`ip_hash`).
  - 11.º vínculo de la misma IP en una hora → `status 429`; con 200 pendientes vigentes → `429`; los vencidos no cuentan y se borran de forma oportunista al crear.
  - **Ciclo completo**: crear → `consultarVinculo` = `pendiente` → `aprobarVinculo` → `consultarVinculo` = `aprobado` con `pase` de 43 caracteres y `consultorio` (nombre/logo/color del tenant) → se creó un dispositivo con `token_hash === hashToken(pase)` y nombre dado → una **segunda** `consultarVinculo` con el mismo secreto = `invalido` (entrega única).
  - Secreto desconocido → `invalido`; pasados 10 min sin aprobar → `expirado`.
  - **Review Focus 4**: dos `aprobarVinculo` simultáneos (`Promise.all`) del mismo código → exactamente uno `ok: true`; el otro `ok: false`. Aprobar un código ya aprobado, usado o vencido → `ok: false`.
  - `aprobarVinculo`: consultorio sin `addon_muela` → `ok: false`; nombre vacío → `'Pantalla'`; nombre de 80 caracteres → recortado a 40; código escrito `'abcd efgh'` se normaliza; código inválido → `ok: false` con mensaje claro; queda `aprobado_por = actor.userId` y `tenant_id = actor.tenantId`.
- [ ] **Step 3:** Ejecutar → falla.
- [ ] **Step 4:** Implementar `tv-vinculo.ts`. Aprobación y entrega del pase deben ser **atómicas**: `update … set estado='aprobado' where codigo=… and estado='pendiente' and expira_at > now()` con `.select()` y exigir una fila; en `consultarVinculo`, generar el pase, insertar el dispositivo y pasar el vínculo a `usado` con `update … where id=… and estado='aprobado'` exigiendo una fila (si no la hay, borrar el dispositivo recién creado y devolver `invalido`). QR: `QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 4 })`.
- [ ] **Step 5:** Ejecutar → pasa. **Step 6: Commit** `feat(muela): vinculación de pantallas por QR (servidor)`.

---

### Tarea 4: Pase y eventos (`tv-eventos.ts`) + doble escritura en `pantalla.ts`

**Files:**
- Create: `src/lib/muela/tv-eventos.ts`; Test: `src/lib/muela/tv-eventos.test.ts`
- Modify: `src/lib/muela/pantalla.ts` (`emitirPantalla`), `src/lib/muela/pantalla.test.ts`

**Interfaces:**
- Consumes: `tv-core.ts`; tipo `EventoPantalla` de `pantalla-core.ts`.
- Produces:
  - `export interface DispositivoTV { id: string; tenantId: string; nombre: string; ultimoVisto: string | null }`
  - `autenticarPase(authorization: string | null, ahora?: Date): Promise<{ ok: true; dispositivo: DispositivoTV; consultorio: ConsultorioTV } | { ok: false; status: 401; revocado?: true } | { ok: false; status: 403; sinAddon: true }>`
  - `guardarEventoTV(tenantId: string, evento: EventoPantalla): Promise<void>` (inserta en `muela_tv_eventos`; nunca lanza: registra con `console.warn`)
  - `export type EventoTV = EventoPantalla & { seq: number }`
  - `eventosDesde(tenantId: string, desde: number | null, ahora?: Date): Promise<{ eventos: EventoTV[]; seq: number }>` (`desde === null` → `eventos: []` y `seq` = el último actual; solo devuelve eventos de ese consultorio con `seq > desde` y de hace menos de `EDAD_MAX_EVENTO_MS`, pero el `seq` devuelto avanza igual hasta el último existente)
  - `esperarEventos(tenantId: string, desde: number | null, opciones?: { esperaMaxMs?: number; intervaloMs?: number; dormir?: (ms: number) => Promise<void>; ahoraMs?: () => number }): Promise<{ eventos: EventoTV[]; seq: number }>` (devuelve apenas `eventosDesde` trae algo; si no, reintenta cada `intervaloMs` hasta `esperaMaxMs`)
  - `marcarVisto(dispositivoId: string, ultimoVisto: string | null, ahora?: Date): Promise<void>` (actualiza solo si pasó ≥ 1 min)

- [ ] **Step 1: Tests de `tv-eventos.test.ts`** (base en memoria mockeando `@/lib/supabase/admin`): `autenticarPase(null)`, `('Basic x')`, `('Bearer desconocido')` → 401; pase revocado → 401 con `revocado: true`; consultorio con `addon_muela` apagado → 403 con `sinAddon: true`; pase válido → dispositivo y consultorio.
  - `eventosDesde(t1, null)` → `eventos: []`, `seq` = último de t1; con `desde = 5` devuelve solo `seq > 5` **de t1** (un evento de t2 no aparece).
  - **Review Focus 1**: eventos de hace 10 min no se devuelven pero `seq` avanza hasta el último; eventos de hace 30 s sí.
  - Dos dispositivos del mismo consultorio reciben los mismos eventos; revocar uno no afecta al otro.
  - `esperarEventos` con evento ya presente devuelve sin dormir (`dormir` espía no llamado); sin eventos llama a `dormir` repetidamente y termina al superar `esperaMaxMs` con `eventos: []`; si aparece un evento tras el segundo intervalo, lo devuelve.
  - `marcarVisto` no escribe si el `ultimoVisto` es de hace 30 s; escribe si es de hace 2 min.
- [ ] **Step 2: Tests en `pantalla.test.ts`**: `emitirPantalla` escribe en Realtime **y** en `muela_tv_eventos` (mismo evento, sin `seq` de Realtime); si falla una vía, la otra igual se ejecuta y la función no lanza. Actualizar los mocks existentes de `createAdminClient` para soportar `.from('muela_tv_eventos').insert(...)`.
- [ ] **Step 3:** Ejecutar → falla.
- [ ] **Step 4:** Implementar `tv-eventos.ts`; en `emitirPantalla` correr ambas vías con `Promise.allSettled`, conservando el `TIMEOUT_MS` de Realtime.
- [ ] **Step 5:** `npx vitest run src/lib/muela` completo → pasa (los tests del piloto cuentan eventos de Realtime: no deben cambiar).
- [ ] **Step 6: Commit** `feat(muela): eventos de la tele (pase, long-poll) y doble escritura desde emitirPantalla`.

---

### Tarea 5: Ficha por pase (`tv-ficha.ts`)

**Files:**
- Create: `src/lib/muela/tv-ficha.ts`; Test: `src/lib/muela/tv-ficha.test.ts`

**Interfaces:**
- Consumes: `DispositivoTV` (Tarea 4), `VENTANA_FICHA_MS`, `armarFichaTV` y `CrudoFicha` de `ficha-tv-core.ts`, `ResultadoFicha` de `ficha-tv.ts`.
- Produces: `fichaParaPase(dispositivo: DispositivoTV, pacienteId: string, ahora?: Date): Promise<ResultadoFicha>`.

- [ ] **Step 1: Tests** (mismo estilo de mocks que `ficha-tv.test.ts`): id que no es UUID → 400; **sin evento `paciente` reciente con ese `pacienteId` en su consultorio → 403**; evento de hace 6 min → 403; evento de hace 2 min → 200 con la ficha; evento de **otro** consultorio con ese id → 403; paciente de otro consultorio (aunque haya evento) → 404; todas las lecturas filtran por `tenant_id` del dispositivo **y** `paciente_id`; con `dni`, `telefono`, `email`, `direccion`, `notas_internas` presentes en el origen, ninguno aparece en el resultado; falla una consulta → 500 sin ficha.
- [ ] **Step 2:** Ejecutar → falla. **Step 3:** Implementar con `createAdminClient()` (columnas mínimas: `nombre, apellido, fecha_nacimiento, nro_historia_clinica, odontograma_tipo`) y `armarFichaTV`; la ventana se consulta en `muela_tv_eventos` con `payload->>tipo = 'paciente'` y `payload->>pacienteId = id` y `created_at >= ahora - VENTANA_FICHA_MS`.
- [ ] **Step 4:** Ejecutar → pasa. **Step 5: Commit** `feat(muela): ficha de la tele por pase, acotada a lo que Muela abrió hace menos de 5 min`.

---

### Tarea 6: Rutas `/api/tv/*`

**Files:**
- Create: `src/app/api/tv/vinculo/route.ts`, `src/app/api/tv/vinculo/estado/route.ts`, `src/app/api/tv/eventos/route.ts`, `src/app/api/tv/ficha/route.ts`; Test: `src/app/api/tv/rutas.test.ts`

**Interfaces:**
- Consumes: Tareas 3, 4 y 5. Cada ruta exporta `POST`, `dynamic = 'force-dynamic'` y responde con `Cache-Control: no-store`; `eventos` exporta además `maxDuration = 30`.
- Produces (contratos que consume `tv.js`):
  - `POST /api/tv/vinculo` (sin cuerpo) → 200 `VinculoCreado` | 429 `{ error }`. IP = primer valor de `x-forwarded-for` (o `'desconocida'`).
  - `POST /api/tv/vinculo/estado` cuerpo `{ secreto: string }` → 200 `EstadoVinculo`.
  - `POST /api/tv/eventos` header `Authorization`, cuerpo `{ desde: number | null }` → 200 `{ eventos: EventoTV[]; seq: number; v: string; ahora: number; consultorio: ConsultorioTV }` | 401 `{ revocado?: true }` | 403 `{ sinAddon: true }`. `v = process.env.VERCEL_GIT_COMMIT_SHA ?? 'dev'`; `ahora = Date.now()`.
  - `POST /api/tv/ficha` header `Authorization`, cuerpo `{ id: string }` → 200 `{ ficha }` | 4xx/5xx `{ error }`.

- [ ] **Step 1: Tests** (`rutas.test.ts`, libs mockeadas; invocar los handlers con `new NextRequest(...)`): cuerpo inválido → 400; `estado` sin `secreto` → 400; `eventos` sin `Authorization` → 401 y **no** llama a `esperarEventos`; con pase válido llama a `esperarEventos(tenantId, desde)` y actualiza `marcarVisto`; ninguna ruta lee `cookies()` (el test arma la request con una cookie de sesión válida y verifica que el resultado no cambia); los status de las libs se propagan; todas responden `Cache-Control: no-store`.
- [ ] **Step 2:** Ejecutar → falla. **Step 3:** Implementar los cuatro handlers como envoltorios finos (leer antes `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/route.md`).
- [ ] **Step 4:** Ejecutar → pasa; `npx tsc --noEmit` limpio. **Step 5: Commit** `feat(muela): rutas /api/tv/* (vinculación, eventos, ficha)`.

---

### Tarea 7: Página `/tv`

**Files:**
- Create: `src/lib/muela/tv-pagina.ts`, `src/app/tv/route.ts`; Test: `src/lib/muela/tv-pagina.test.ts`

**Interfaces:**
- Consumes: `ESTADOS_ODONTOGRAMA` y `cuadrantesPorTipo` de `@/lib/pacientes/odontograma`.
- Produces:
  - `export interface ConfigTV { version: string; estados: Array<{ value: string; label: string; color: string }>; cuadrantes: Record<'ADULTO' | 'NINO' | 'MIXTO', Array<{ posicion: string; lado: string; denticion: string; dientes: string[] }>> }`
  - `construirConfigTV(version: string): ConfigTV`
  - `construirPaginaTV(opciones: { nonce: string; version: string }): string` (documento HTML completo)
  - `GET /tv` → `text/html; charset=utf-8`, `Cache-Control: no-store`, nonce leído del header `x-nonce`.

- [ ] **Step 1: Tests**: el HTML contiene `<script nonce="N" src="/tv/tv.js?v=VER">` y `<link … href="/tv/tv.css?v=VER">`; el bloque de configuración y el detector ES5 llevan el mismo nonce; `construirConfigTV` trae los 9 estados y los cuadrantes de las 3 denticiones; **Review Focus 5**: con `version = '</script><script>alert(1)</script>'` el HTML no contiene un `</script>` adicional (la configuración JSON escapa `<` como `<`); contiene `<noscript>` y el texto "demasiado viejo"; `<meta name="viewport"`; ningún `<button`, `<input` ni `<a `.
- [ ] **Step 2:** Ejecutar → falla. **Step 3:** Implementar. El detector inline es ES5 puro: si falta `Promise`, `Symbol` o `Object.assign`, escribe "Este navegador es demasiado viejo para Muela. Probá con otro dispositivo." en el contenedor y marca `window.MUELA_VIEJO = true` para que `tv.js` no arranque.
- [ ] **Step 4:** Ejecutar → pasa. **Step 5: Commit** `feat(muela): página pública /tv con nonce y configuración`.

---

### Tarea 8: `tv.js` — núcleo puro (reductor y utilidades) + guarda de sintaxis

**Files:**
- Create: `public/tv/tv.js`; Test: `src/lib/muela/tv-js-nucleo.test.ts`, `src/lib/muela/tv-js-sintaxis.test.ts`

**Interfaces:**
- Produces (en `tv.js`, envoltorio UMD: `module.exports` si existe, si no `window.MuelaTV`):
  - `DURACION_MS`, `DURACION_FICHA_MS`, `REPOSO`, `reducir(vista, evento, ahoraMs)`, `conVencimiento(vista, ahoraMs)` — **mismas reglas y mismos valores que `src/lib/muela/pantalla-estado-core.ts`**
  - `esc(texto: unknown): string` (escapa `& < > " '`)
  - `horaAR(ms: number): string` (`'10:30'`), `diaLargoAR(ms: number): string` (`'Jueves 10 de diciembre'`), `fechaLarga(iso: string): string` (`'Viernes 11 de diciembre'`), `etiquetaFecha(iso: string): string` (`'vie 11/12'`) — UTC−3 calculado a mano
- Carga en tests: `createRequire(import.meta.url)('../../../public/tv/tv.js')`.

- [ ] **Step 1: Tests `tv-js-nucleo.test.ts`**: **paridad** — una lista de eventos (escuchando, pensando con transcripción, respuesta con opciones, agenda, ocupación, paciente con y sin `pacienteId`, propuesta, ejecutado con agenda, cancelado, un evento desconocido, eventos con `seq` viejo/repetido) se aplica a `reducirPantalla` (TS) y a `MuelaTV.reducir` y los resultados (`modo`, `texto`, `pacienteId`, `fecha`, `items`, `transcripcion`, `ultimoSeq`) coinciden en cada paso; `conVencimiento` coincide en los límites de cada modo y para la ficha; `DURACION_MS` y `DURACION_FICHA_MS` iguales a los de TS; `esc('<img onerror=x>"\'&')` no contiene `<`, `"`, `'` ni `&` sin escapar; `horaAR(Date.UTC(2026,11,10,13,30))` → `'10:30'`; `diaLargoAR` → `'Jueves 10 de diciembre'`; `etiquetaFecha('2026-12-11')` → `'vie 11/12'`.
- [ ] **Step 2: Test `tv-js-sintaxis.test.ts`** (guarda): parsear `public/tv/tv.js` con `typescript` (`ts.createSourceFile(..., ts.ScriptTarget.ES2015, true)`) y fallar si el árbol contiene `AwaitExpression`, modificador `async`, `**`, `??`, encadenamiento opcional (`?.`), spread/rest en objetos (`SpreadAssignment`), campos de clase (`PropertyDeclaration`), `catch` sin variable, literales BigInt; y fallar si el texto contiene `Object.entries(`, `Object.values(`, `.padStart(`, `.padEnd(`, `fetch(`, `.finally(`, `.flat(`, `globalThis`, `structuredClone`, `AbortController`, `URLSearchParams`, `.at(`. Incluir un test de la guarda con un fragmento sucio (`const f = async () => a?.b ?? 1`) que **debe** detectarse.
- [ ] **Step 3:** Ejecutar → falla. **Step 4:** Implementar el núcleo en ES2015 (el reductor se transcribe de `pantalla-estado-core.ts`).
- [ ] **Step 5:** Ejecutar → pasa. **Step 6: Commit** `feat(muela): tv.js — núcleo puro (reductor, formateo) con paridad y guarda de sintaxis`.

---

### Tarea 9: `tv.js` — escenas (HTML como texto)

**Files:**
- Modify: `public/tv/tv.js`; Test: `src/lib/muela/tv-js-escenas.test.ts`

**Interfaces:**
- Consumes: el núcleo de la Tarea 8 y la forma de `ConfigTV` / `FichaTV` (`src/lib/muela/ficha-tv-core.ts`) / `ItemPublico` (`pantalla-core.ts`).
- Produces: `renderEscena(vista: VistaTV /* misma forma que `VistaPantalla` de `pantalla-estado-core.ts` */, ctx: { hora: string; dia: string; consultorio: ConsultorioTV | null; ficha: FichaTV | null; estadoFicha: 'cargando' | 'ok' | 'error'; config: ConfigTV }): string` y las auxiliares `renderLista(titulo, items, compacta)`, `renderFicha(ficha, config)`, `renderOdontograma(tipo, piezas, config)`. Referencia visual y de textos: `PantallaMuela.tsx` (`Escena`, `Lista`), `FichaPacienteTV.tsx`, `OdontogramaTV.tsx`. Las clases CSS usadas se definen en la Tarea 11.

- [ ] **Step 1: Tests** (por modo): reposo muestra la hora, el día y "Muela está lista"; escuchando "Escuchando"; pensando incluye la transcripción; respuesta, error (clase de error) y opciones; agenda: fecha larga, `Rosa D.`, turno resaltado con clase de resaltado, máximo 8 filas y "y 4 más…" con 12; sin turnos "No hay turnos"; ocupación y "El día está libre."; propuesta "Esperando confirmación"; ejecutado con check y agenda compacta (máx. 6); paciente sin `pacienteId` solo el aviso; paciente con id y `estadoFicha: 'cargando'` → "Cargando la ficha…", `'error'` → "No pude cargar la ficha en esta pantalla."; ficha `ok` con nombre, `35 años`, `HC N° 1234`, `sáb 12/12`, `10:00`, "Último", "Historia clínica", "Odontograma".
  - Odontograma: `aria-label="Pieza NN"` aparece 32 veces en ADULTO, 20 en NINO, 52 en MIXTO; el estado `CARIES` pinta su color (`#ef4444`), `AUSENTE` dibuja la X y no pinta caras.
  - **Review Focus 5**: nombre de consultorio, transcripción, paciente, tratamiento y observación con `<img src=x onerror=alert(1)>` y `</script>` salen escapados (`&lt;`) y no aparece la cadena literal `<img src=x`; ninguna escena contiene `<button`, `<input`, `<select`, `<textarea` ni `<a `.
- [ ] **Step 2:** Ejecutar → falla. **Step 3:** Implementar los renderizadores concatenando cadenas con `esc()` (sin `innerHTML` de datos sin escapar); geometría del diente igual a `OdontogramaTV.tsx` (viewBox `0 0 34 44`).
- [ ] **Step 4:** Ejecutar → pasa; la guarda de sintaxis de la Tarea 8 sigue en verde. **Step 5: Commit** `feat(muela): tv.js — escenas de la tele (agenda, propuesta, ficha, odontograma)`.

---

### Tarea 10: `tv.js` — red, vinculación y ciclo de vida

**Files:**
- Modify: `public/tv/tv.js`; Test: `src/lib/muela/tv-js-red.test.ts`

**Interfaces:**
- Produces: `iniciar(entorno: Entorno): { detener(): void }` con
  `Entorno = { doc: { getElementById(id: string): { innerHTML: string } | null; documentElement: { style: { fontSize: string } } }; ventana: { innerWidth: number }; xhr(): XHRLike; storage: { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }; setTimeout(fn: () => void, ms: number): number; clearTimeout(id: number): void; ahora(): number; recargar(): void; config: ConfigTV }` y `XHRLike = { open(m: string, u: string): void; setRequestHeader(k: string, v: string): void; send(body?: string): void; abort(): void; onload: (() => void) | null; onerror: (() => void) | null; ontimeout: (() => void) | null; timeout: number; status: number; responseText: string }`. Al cargarse en un navegador (`typeof window !== 'undefined'` y sin `window.MUELA_VIEJO`) arranca con el entorno real. Clave de `storage`: `'muelaTvPase'`.

- [ ] **Step 1: Tests** (entorno falso con `xhr` simulado, reloj y `setTimeout` controlados): 
  1. Sin pase guardado: `POST /api/tv/vinculo`, la pantalla muestra el `qrSvg`, el código formateado y los tres pasos; consulta `/api/tv/vinculo/estado` cada 2 s.
  2. Estado `aprobado`: guarda el pase en `storage`, muestra reposo con el nombre del consultorio y empieza `POST /api/tv/eventos` con `Authorization: Bearer <pase>` y `{ desde: null }`.
  3. Estado `expirado` o `invalido`: pide un código nuevo solo.
  4. Los eventos recibidos se aplican con `reducir` y se renderizan; el siguiente pedido usa `desde` = `seq` recibido; con un evento `paciente` con `pacienteId` hace `POST /api/tv/ficha` y renderiza la ficha (y "No pude cargar…" si falla).
  5. Respuesta 401 con `revocado: true`: borra el pase y vuelve a la pantalla de vinculación; 403 `sinAddon`: muestra "Muela no está habilitado en este consultorio." y reintenta cada 30 s.
  6. Error de red o timeout: muestra "Reconectando…" y reintenta con espera creciente (1 s, 2 s, 4 s … tope 15 s) y vuelve a la normalidad al recuperar.
  7. `v` distinto del de `config.version`: llama a `recargar()` solo si la vista es reposo; con la ficha en pantalla espera.
  8. **Review Focus 2**: `storage.getItem` lanza error → se comporta como sin pase; `storage.setItem` lanza error → igual se vincula y funciona en memoria en esa carga.
  9. `ventana.innerWidth = 1920` → `fontSize = '19.2px'` (1 rem = 1 % del ancho); reloj del reposo se actualiza cada segundo y las vistas vencidas vuelven a reposo (`conVencimiento`); si el servidor manda `ahora`, la tele corrige el reloj con esa diferencia.
- [ ] **Step 2:** Ejecutar → falla. **Step 3:** Implementar con `XMLHttpRequest` (nada de `fetch`), timeout de 25 s en el long-poll y 10 s en el resto, `JSON.parse` protegido; `detener()` cancela timers y requests.
- [ ] **Step 4:** Ejecutar → pasa; guarda de sintaxis en verde. **Step 5: Commit** `feat(muela): tv.js — vinculación, long-poll, ficha y reconexión`.

---

### Tarea 11: `tv.css`

**Files:**
- Create: `public/tv/tv.css`; Test: `src/lib/muela/tv-css.test.ts`

**Interfaces:**
- Consumes: las clases que emiten los renderizadores de la Tarea 9 y el HTML de `construirPaginaTV`.

- [ ] **Step 1: Tests**: el CSS no contiene `gap:` (ni `row-gap`/`column-gap` en flex), `clamp(`, `color-mix(`, `@layer`, `@property`, `:is(`, `:where(`, `aspect-ratio`, `inset:`; **todas las clases** (`class="…"`) que aparecen en el HTML de cada escena de la Tarea 9 y de la pantalla de vinculación existen como selector `.clase` en `tv.css`; las unidades son `rem`/`%`/`vh`/`vw` (sin `px` salvo bordes de 1–2 px).
- [ ] **Step 2:** Ejecutar → falla. **Step 3:** Escribir `tv.css` a mano: fondo `#070d1a`, texto blanco, tipografía del sistema (`-apple-system, "Segoe UI", Roboto, Arial, sans-serif`), tamaño raíz fijado por `tv.js`, `display:flex` con márgenes, variable `--p` solo para el color del consultorio **con color de respaldo declarado antes**, `@keyframes` para las barras de "escuchando" y los puntos de "pensando", odontograma en SVG sin estilos modernos, pantalla de vinculación con el QR sobre un cuadrado blanco.
- [ ] **Step 4:** Ejecutar → pasa. **Step 5: Commit** `feat(muela): tv.css compatible con navegadores de tele viejos`.

---

### Tarea 12: Administración (acciones, página `/muela/vincular`, tarjeta en Configuración)

**Files:**
- Create: `src/lib/actions/muela-tv.ts`, `src/app/(admin)/muela/vincular/page.tsx`, `src/components/muela/VincularPantallaForm.tsx`, `src/components/config/PantallasTV.tsx`; Test: `src/lib/actions/muela-tv.test.ts`, `src/components/config/PantallasTV.test.ts`
- Modify: `src/components/config/ConfigView.tsx` (`TabMuela`, ~línea 2285: agregar `<PantallasTV />` debajo del interruptor de profesionales)

**Interfaces:**
- Consumes: `aprobarVinculo` (Tarea 3), `textoVistoHace` (Tarea 2), `requireAdmin` de `@/lib/auth/actor`.
- Produces (`'use server'`, cada una abre con `requireAdmin()`):
  - `listarPantallasTV(): Promise<{ pantallas: Array<{ id: string; nombre: string; ultimoVisto: string | null; creada: string }> } | { error: string }>` (solo dispositivos no revocados del consultorio de la sesión)
  - `vincularPantallaTV(codigo: string, nombre: string): Promise<{ ok: true; nombre: string } | { error: string }>`
  - `desvincularPantallaTV(id: string): Promise<{ ok: true } | { error: string }>` (marca `revocado_at` con `.select()`; error si no afectó filas, p. ej. id de otro consultorio)

- [ ] **Step 1: Tests de acciones**: sin sesión o sin rol admin → `{ error }` y no toca la base; **superadmin sin consultorio en la sesión** → error "Entrá al consultorio para vincular una pantalla"; con admin, `vincularPantallaTV('abcd efgh', 'Sala 1')` llama a `aprobarVinculo` con el `actor` de la sesión (no un tenant recibido por parámetro); `desvincularPantallaTV` de un dispositivo de **otro** consultorio → error y no revoca; de uno propio → `ok` y queda `revocado_at`; `listarPantallasTV` no devuelve revocados ni de otros consultorios.
- [ ] **Step 2: Test de `PantallasTV`** (`renderToStaticMarkup` del estado inicial con datos de ejemplo): muestra la dirección exacta para la tele `<host>/tv` (el host llega por prop), cada pantalla con su nombre y "visto hace …", el botón "Desvincular", y el campo de código con su botón "Vincular".
- [ ] **Step 3:** Ejecutar → falla. **Step 4:** Implementar. `/muela/vincular` (servidor): lee `searchParams.c`, normaliza con `normalizarCodigo`, y muestra el código **grande**, el aviso "Solo vinculá pantallas que tengas frente a vos. Confirmá que el código coincide con el de la tele.", el campo "Nombre de la pantalla" (por defecto "Pantalla") y el botón "Vincular" (componente cliente `VincularPantallaForm` que llama a `vincularPantallaTV`); resultado exitoso muestra "Listo, la pantalla quedó vinculada." Código inválido → mensaje claro. La página reutiliza el layout de `(admin)`.
- [ ] **Step 5:** Ejecutar → pasa; `npx tsc --noEmit` limpio. **Step 6: Commit** `feat(muela): administración de pantallas (acciones, /muela/vincular, tarjeta en Configuración)`.

---

### Tarea 13: Retención de eventos y vínculos

**Files:**
- Modify: `src/lib/muela/retencion.ts` (`ejecutarRetencionMuela`, `ResultadoRetencion`), `src/lib/muela/retencion.test.ts`

**Interfaces:**
- Produces: `ResultadoRetencion` suma `tvEventosBorrados: number` y `tvVinculosBorrados: number`; dos pasos nuevos independientes (misma forma try/catch que los existentes): borrar `muela_tv_eventos` con `created_at < ahora − RETENCION_TV_DIAS` y `muela_tv_vinculos` con `expira_at < ahora − RETENCION_TV_DIAS`.

- [ ] **Step 1: Tests** (extender los de `retencion.test.ts`): borra eventos de hace 2 días y conserva los de hace 2 horas; borra vínculos vencidos hace 2 días y conserva los vigentes; si falla el borrado de eventos, el de vínculos y los pasos anteriores igual corren y el error queda en `errores`.
- [ ] **Step 2:** Ejecutar → falla. **Step 3:** Implementar. **Step 4:** Ejecutar → pasa (el cron `diario` ya llama a esta función; no se toca). **Step 5: Commit** `feat(muela): retención de eventos y vínculos de la tele`.

---

### Tarea 14: Cierre, documentación y prueba real

**Files:**
- Modify: `docs/superpowers/plans/2026-12-10-muela-HANDOFF.md` (agregar §14 "Modo TV": qué es, rutas, tablas, cómo vincular, cómo revocar, guardas de compatibilidad, qué falta)

- [ ] **Step 1:** `npx tsc --noEmit` limpio y `npx vitest run` completo en verde; `npx next build` compila (incluye `/tv`, `/api/tv/*`, `/muela/vincular`).
- [ ] **Step 2:** Revisar con `git diff main --stat` que no se tocó nada fuera de lo listado; buscar secretos en lo staged (`AIza…`, `sk-…`).
- [ ] **Step 3:** Actualizar el handoff (§14) y la memoria `proyecto-muela-asistente-voz.md` con el estado del modo TV.
- [ ] **Step 4:** Commit `docs(muela): handoff del modo TV` y push de la rama `feature/muela-modo-tv` (dispara el preview).
- [ ] **Step 5 (lo hace el dueño):** aplicar `063_muela_tv.sql` en el SQL Editor de Supabase **antes** de probar; en el celular abrir el preview de la rama, ir a Configuración → Muela → "Pantallas de la sala" y copiar la dirección `<host>/tv`; en la tele abrir esa dirección, escanear el QR con el celular y confirmar; dar una orden por voz **desde el celular abierto en ese mismo preview** y mirar la tele: reposo → escuchando → pensando → respuesta, agenda y ficha de un paciente (con odontograma); probar "Desvincular" y verificar que la tele vuelve a mostrar el QR en ≤ 20 s; probar cortar el Wi-Fi unos segundos ("Reconectando…").
- [ ] **Step 6:** Con el visto bueno del dueño, merge a `main` (avance limpio) y push.
