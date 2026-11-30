# Receso del consultorio (cierre total por rango de fechas)

**Fecha:** 2026-11-30
**Autor:** Seba (con Claude)
**Estado:** Diseño para aprobación

## Intención y por qué

El consultorio necesita cerrar por completo durante un período (vacaciones /
receso), definido por un rango de fechas. Caso disparador: Eduardo atiende hasta
el jueves 17 de diciembre de 2026 inclusive, y el consultorio queda cerrado del
**viernes 18 de diciembre de 2026 al domingo 3 de enero de 2027 inclusive**,
reabriendo el **lunes 4 de enero de 2027**.

Hoy no existe ninguna lógica de cierre por rango. La única forma de "cerrar" es
crear turnos-bloqueo manuales slot por slot (lo que la secretaria llama "poner
feriado"), lo cual para 2,5 semanas es inviable y, además, **no comunica nada**
al paciente: la web y el bot simplemente muestran los horarios como no
disponibles, sin explicar por qué.

Queremos que, mientras el consultorio esté en receso, cualquiera que entre a
**Dentalva.ar** (y a los demás tenants, cada uno con su propio rango) vea un
cartel de inactividad a pantalla completa, animado y estilizado, con las fechas
del receso, y **no pueda interactuar con nada del sitio público ni con CinthIA**.

## Goals

- Configurar, por tenant, un rango de receso (desde / hasta) + un mensaje, desde
  el panel de administración.
- Durante el rango (automático por fecha, zona horaria Argentina):
  - La web pública (landing + `/reservar`) muestra una **pantalla de receso a
    pantalla completa** y bloquea toda interacción y reserva.
  - El bot de WhatsApp (CinthIA) **deja de atender/agendar** y responde un
    **auto-reply de receso** con la fecha de reapertura.
  - Las server actions de reserva **rechazan** cualquier intento, aunque se
    fuerce la petición salteando la UI.
- El cierre se activa y desactiva **solo por las fechas**: sin fecha vigente, el
  sitio opera normal.

## Non-goals (v1)

- **Gestión de los turnos ya reservados dentro del rango.** Se decidió
  **manual**: el cierre solo bloquea reservas nuevas; los turnos preexistentes
  los reprograma/avisa la secretaria a mano desde el panel (son pocos). No hay
  cancelación ni aviso automático.
- Cierres parciales (por profesional, por franja horaria del día, medio día).
  Esto es cierre **total** del consultorio.
- Múltiples rangos simultáneos o calendario de recesos. Un (1) rango vigente por
  tenant.

## Anti-goals (qué sería un fracaso aunque "funcione")

- Que CinthIA siga ofreciendo o confirmando turnos durante el receso por haber
  bloqueado solo la web y no el webhook de WhatsApp.
- Que el bloqueo viva únicamente en la UI y se pueda saltar pegándole
  directo a la server action de reserva.
- Que el panel de administración quede bloqueado y la secretaria/doctor no
  puedan entrar a trabajar (reprogramar, ver historias) durante el receso.
- Dejar turnos-bloqueo falsos en la agenda (el método viejo que reemplazamos).

## Constraints

- **Multi-tenant.** Cada consultorio tiene su propio receso. La resolución de
  tenant por dominio ya existe en `src/lib/tenant.ts#resolveTenant`
  (`select('*')` sobre la tabla `tenants`; mapa estático `dentalva.ar → alvarez`).
- **Zona horaria.** El rango se evalúa en `America/Argentina/Buenos_Aires`. "Hoy"
  es la fecha local AR, no UTC, para no abrir/cerrar con horas de desfase.
- **CSP estricta en prod** (`src/proxy.ts`, finding #8): la pantalla de receso no
  puede depender de JS inline con `onclick`/`<script>` sin nonce. Al ser una
  página React normal de Next, no hay problema (los scripts llevan nonce por
  request); solo hay que no meter handlers inline manuales.
- El panel de administración (`(admin)`, `(portal)`) **no** se ve afectado por el
  receso: el gate es solo de la cara pública y del bot.

## Approaches considerados

### A — Gate en la capa de tenant (ELEGIDA)

El rango de receso viaja con el tenant. Como cada superficie pública ya resuelve
el tenant, cada una pregunta `enReceso(tenant, ahora)` y corta server-side:

- **Web:** `src/app/(public)/layout.tsx` (único layout que envuelve landing +
  reservar + legales) renderiza la pantalla de receso en lugar de `children`.
- **Server actions de reserva** (`src/lib/actions/otp-reserva.ts`): guard que
  rechaza si el tenant está en receso.
- **Bot WhatsApp** (gate en el webhook `src/app/api/webhooks/whatsapp/route.ts`,
  tras `resolveTenantByPhoneNumberId`): si está en receso envía el auto-reply y
  corta, cubriendo de una tanto reservas normales como el flujo de guardia.

Una sola fuente de verdad (el rango en `tenants`), validación en el backend de
cada entrada, imposible de saltar. Varios puntos de enganche, pero mínimos.

**Elegida** porque cubre los tres canales con validación server-side y encaja con
cómo el proyecto ya resuelve tenants.

### B — Gate central en el proxy (edge) — descartada

Un choke point en `src/proxy.ts` que reescribe todo a `/receso`. Problema:
`proxy.ts` hoy no resuelve tenant ni consulta la DB por request (correría en el
edge), y **no cubre el webhook de WhatsApp** (es un POST de API, no una página).
Quedaría a medias y habría que gatear el bot aparte igual.

### C — "Feriado por rango" con turnos-bloqueo — descartada

Generar turnos-bloqueo en todo el rango para matar la disponibilidad. No produce
banner, no frena la charla de CinthIA, y ensucia la agenda con decenas de turnos
falsos: es exactamente el método manual que estamos reemplazando.

## Diseño (decisiones tomadas)

### Modelo de datos

**Decisión (mi call):** columnas nuevas en la tabla `tenants`, **no** un
settings-row aparte. Motivo: `resolveTenant` hace `select('*')` de `tenants`, así
que las columnas llegan gratis en cada resolución; un settings-row obligaría a un
query extra en cada gate.

Migración nueva `056_receso_consultorio.sql` (+ su `_rollback.sql`):

```sql
alter table tenants
  add column if not exists receso_desde   date,
  add column if not exists receso_hasta   date,
  add column if not exists receso_titulo  text,
  add column if not exists receso_mensaje text;
```

- `receso_desde` / `receso_hasta`: rango inclusivo. Ambos NULL = sin receso.
- `receso_titulo` / `receso_mensaje`: textos del cartel (con defaults sensatos si
  quedan vacíos).
- El rollback dropea las 4 columnas.

Actualizar la interfaz `TenantInfo` en `src/lib/tenant.ts` con los 4 campos.

### Helper `enReceso`

Nuevo core puro y testeable (ej. `src/lib/receso/receso-core.ts`):

```ts
export function enReceso(
  receso: { desde?: string | null; hasta?: string | null },
  hoyAR: string, // 'YYYY-MM-DD' en America/Argentina/Buenos_Aires
): boolean {
  if (!receso.desde || !receso.hasta) return false
  return hoyAR >= receso.desde && hoyAR <= receso.hasta
}
```

Con un helper separado `hoyEnAR(): string` que calcula la fecha local AR (vía
`Intl.DateTimeFormat` con `timeZone: 'America/Argentina/Buenos_Aires'`). Tests
unitarios del core: antes/durante/después del rango, límites inclusive, sin
rango, y borde de medianoche AR.

### Gate 1 — Web pública

En `src/app/(public)/layout.tsx`, tras resolver el tenant: si `enReceso`,
renderizar `<RecesoScreen tenant=... />` en lugar de `children`. Un solo punto
cubre landing, `/reservar` y legales. (Defense-in-depth opcional: el mismo check
al tope de `(public)/reservar/page.tsx`, pero con el layout alcanza.)

`RecesoScreen`: componente server/client a pantalla completa, animado y
estilizado, con el logo del tenant (navy Dentalva), título, mensaje y las fechas
del receso formateadas en es-AR ("Volvemos el lunes 4 de enero"). **El look
exacto es decisión del usuario**: se mockea aparte y se muestra en una pestaña de
navegador antes de implementar.

### Gate 2 — Server action de reserva

El punto que realmente crea la reserva es **`crearReservaPublica` en
`src/lib/actions/reservas.ts`** (usa `getTenantBySlug` con `select('*')`, así que
las columnas `receso_*` llegan gratis). Ahí: tras obtener el tenant, si
`enReceso`, devolver error controlado (`{ ok: false, motivo: 'receso' }`) sin
tocar la DB. Cierra el agujero de saltar la UI.

**Decisión (mi call):** en v1 **no** se gatea el flujo OTP
(`src/lib/actions/otp-reserva.ts`): no crea turno (solo verifica identidad y
revela datos del paciente) y en la práctica queda detrás de la pantalla de
receso. Bloquear `crearReservaPublica` ya impide reservas nuevas, que es el goal.
Si en el futuro se quiere cortar el OTP desde el arranque, habría que ampliar su
`getTenant` (hoy `select('id, nombre')`) a traer `receso_*` y sumar el guard.

### Gate 3 — Bot WhatsApp (CinthIA) — apaga TODO el bot

**Decisión del usuario:** en receso total se apaga **todo** el bot, incluido el
flujo de GUARDIA/URGENCIA. Hay dos caminos independientes que ofrecen y agendan:
`src/lib/whatsapp-auto-flow.ts#procesarMensajeAutonomo` (reservas normales) y
`src/lib/whatsapp-guardia.ts` (`agendarTurnoGuardiaWhatsApp` y afines, sobreturnos
de urgencia). Gatear solo el primero dejaría a la guardia agendando en pleno
receso → violaría el anti-goal.

Por eso el gate sube **un nivel, al webhook**:
`src/app/api/webhooks/whatsapp/route.ts`, justo después de resolver el tenant con
`resolveTenantByPhoneNumberId` (que devuelve solo `tenantId`, sin columnas de
receso). Ahí: fetch liviano de `receso_*` por `tenantId` (helper
`getRecesoByTenantId(tenantId)`), y si `enReceso`: enviar el auto-reply de receso
(`enviarTextoWhatsApp` con `receso_mensaje` + fecha de reapertura) y cortar
**antes** de despachar a `procesarMensajeAutonomo` o al flujo de guardia. Un solo
choke point cubre ambos. v1: responde a cada mensaje entrante durante el receso
(simple; sin control de frecuencia).

### Config UI (panel de administración)

En `src/components/config/ConfigView.tsx`, agregar la configuración del receso.
**Decisión (mi call):** dentro de la tab existente **"Horarios de Atención"**
(`TabHorarios`), en una sección "Receso / Vacaciones", para no inflar el menú de
tabs. Controles: dos date pickers (desde / hasta), título y mensaje, y un
resumen del estado ("Cerrado del 18 dic al 3 ene — reabre 4 ene" / "Sin receso
programado"). Botón para limpiar el rango (= desactivar). Guarda vía la server
action `actualizarTenant` ya existente, extendida con los campos `receso_*`.

### Preview / testing antes de la fecha

**Decisión (mi call):** el preview NO va por query param. Un `layout.tsx` de App
Router no recibe `searchParams`, así que `/reservar?preview_receso=1` no es
confiable. En su lugar: un panel **"Vista previa"** dentro de Configuración que
renderiza el componente `RecesoScreen` con los valores cargados (título, mensaje,
fechas), desacoplado del gate real. La secretaria/doctor ven cómo queda el cartel
sin esperar al 18 de diciembre y sin afectar a visitantes. El gate productivo
sigue siendo puramente por fecha.

### Admin sin afectar

No se toca `(admin)` ni `(portal)/(dashboard)`: el login y el trabajo interno
siguen normales durante el receso. Es un anti-goal explícito.

## Qué queda a criterio del builder

- Nombres finales de archivos/funciones del core y del componente.
- Formateo exacto de fechas en es-AR para el cartel y el auto-reply.
- Si el guard de reserva se centraliza en un helper compartido o se repite en
  cada action (preferible un helper).
- Textos default de título/mensaje cuando el tenant los deja vacíos.
- Detalle de accesibilidad de la animación (respetar `prefers-reduced-motion`).

## Pruebas / verificación

- Tests unitarios de `receso-core` (rango, límites, TZ AR).
- `tsc` como gate (lint no gatea).
- No reproducible en algunos aspectos en dev por CSP permisiva, pero esta feature
  no depende de JS inline en popups, así que dev refleja prod. Verificación real
  de la pantalla con el override de preview.

## Riesgos / notas

- Doble proyecto Vercel: el status rojo "Vercel – dental-ia" del proyecto
  duplicado `ecdm-houses` (Hobby, límite de crons) es ruido; el prod real es
  `mazasebastians-projects`.
- Asegurar que la pantalla de receso NO use handlers inline (CSP estricta).
