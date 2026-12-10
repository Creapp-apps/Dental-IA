# Muela — traspaso para retomar en una sesión nueva

Escrito el 2026-12-10, al cerrar la sesión de construcción. **Todo está commiteado y pusheado** a `origin/feature/muela-asistente-voz` (repo `Creapp-apps/Dental-IA`; NO se mergeó a `main`). **Leé esto primero.** Resume qué es Muela, qué está hecho (y cómo se verificó), qué NO se probó de verdad, las decisiones tomadas, las trampas del entorno y qué sigue.

> Documentos hermanos (más detalle):
> - Spec: `docs/superpowers/specs/2026-12-09-muela-asistente-voz-design.md`
> - Plan por fases con el estado de cada una: `docs/superpowers/plans/2026-12-09-muela-asistente-voz.md`
> - Informe del piloto simulado + **checklist del piloto real**: `docs/superpowers/plans/2026-12-09-muela-piloto-informe.md`

---

## 1. Qué es Muela

Asistente de voz de Dentalia (add-on por consultorio, flag `tenants.addon_muela`). Doctores y administración le hablan o le escriben desde el celular ("hola Muela, agendame a Juan Pablo Caserli el miércoles a las 19") y opera la plataforma. Segunda parte: una **pantalla espejo** (TV/monitor del consultorio, ruta `/pantalla`) donde se ve la orden ejecutándose en vivo, para que el paciente vea un consultorio tecnológico.

Idea central de la arquitectura: **el modelo no toca la base.** Solo interpreta lo que se dijo y devuelve una llamada a herramienta; el servidor valida, resuelve nombres, chequea permisos y horarios, y toda escritura queda como **propuesta que el usuario confirma** antes de ejecutarse.

```
Celular (botón 🎙 o modo escribir)            TV /pantalla (solo escucha)
   │  audio ogg/opus o texto                        ▲
   ▼                                                │ Realtime canal PRIVADO muela:{tenant}
POST /api/muela ──► gates (sesión → add-on → límites 20/min y tope diario)
   │                  │
   │                  ├─► motor (MotorMuela: simulado hoy, Gemini en Fase 6) → llamada a herramienta
   │                  ├─► servidor: faltantes → pregunta + memoria de conversación (borrador 3 min)
   │                  ├─► resolver nombres → ids, permisos, choques de horario, receso
   │                  ├─► LECTURAS: se ejecutan  |  ESCRITURAS: propuesta (muela_acciones, vence a 2 min)
   │                  └─► emite eventos redactados a la TV + bitácora muela_log
   ▼
"sí" / botón Confirmar ─► POST /api/muela/accion ─► revalida ─► ejecuta ─► VERIFICA en la base ─► "Listo"
```

---

## 2. Cómo retomar (checklist de arranque)

1. `cd` al repo, rama **`feature/muela-asistente-voz`** (git root = carpeta padre; la app está en el subdirectorio `consultorio-alvarez`). **Ya está commiteado y pusheado** (ver §10). `main` no se tocó: falta decidir cuándo y cómo se mergea.
2. Verificar que todo sigue verde:
   ```bash
   npx tsc --noEmit                      # tipos (el gate real; el lint no gatea)
   npx vitest run                        # 741 tests, 55 archivos
   npx vitest run src/lib/muela/piloto.test.ts   # el piloto: 118 escenarios
   npx next build                        # compila las rutas (/pantalla, /api/muela, /accion, /evento)
   ```
3. Leer `AGENTS.md`: **este Next es el 16** con cambios; antes de tocar route handlers / `proxy.ts` mirar `node_modules/next/dist/docs/`.
4. La memoria automática ya tiene `proyecto-muela-asistente-voz.md` y `seguridad-tenants-columnas-protegidas.md` (se cargan solas). Este archivo tiene más detalle.
5. Decidir con el usuario qué sigue: simular la prueba real (`/pantalla`), la Fase 6 (motor Gemini) o abrir el PR hacia `main` (ver §9).

---

## 3. Decisiones cerradas (no re-litigar)

| Tema | Decisión |
|---|---|
| Motor | **Enchufable** (`MotorMuela`). Hoy solo el **simulado** (reglas sobre texto). Gemini se enchufa en la Fase 6. Selector: env `MUELA_MOTOR=simulado` (default). Si alguien pone otro valor y no existe, falla fuerte (nunca cae al simulado en silencio). |
| Key del modelo | Se consigue **AL FINAL**, cuando se simule una prueba real de consultorio. La `GEMINI_API_KEY` de `.env.local` está **rechazada por Google** ("API key not valid"; la usa también el OCR de pacientes → revisar). Usar key con billing activo: **nunca** el tier gratis con pacientes reales. |
| Modelo | Gemini 2.5 Flash está **en retiro**; elegir el Flash vigente en Fase 6 listando los modelos de la key. |
| Escrituras | Siempre **propuesta + confirmación humana**; la confirmación ejecuta lo guardado (no vuelve a preguntarle al modelo), revalida permisos y horario y **verifica en la base** antes de decir "Listo". |
| Tratamiento faltante | Muela **pregunta siempre**, nunca asume "Consulta". |
| Profesionales | Pueden agendar/mover/cancelar **solo SUS pacientes y SU agenda**, con el interruptor `tenants.muela_profesionales_agendan` (apagado por defecto; lo maneja el admin en Configuración → Muela). Si está apagado, el profesional solo lee su agenda. |
| TV | v1: se loguea una vez con un usuario del consultorio. **Pairing por código/QR = v2.** La TV solo escucha (el micrófono está en el celular). Lista del día con componente propio (NO `AgendaView`). |
| Privacidad en la TV | Pacientes **abreviados** en las listas ("Juan C."); solo el turno recién agendado/movido sale completo; la ficha del paciente SÍ se muestra en la TV como **función esencial** (decisión del dueño, 2026-12-10: la TV está dentro del consultorio frente al sillón; **NO es un interruptor por consultorio**): por el canal viaja solo el `pacienteId` y la TV pide la ficha resumida (nombre, edad, N° HC, turnos, historia reciente, odontograma) a `GET /api/muela/ficha`, que valida sesión + add-on + alcance del rol y NUNCA devuelve DNI/teléfono/email/dirección/obra social/notas/importes; sin teléfonos/DNI/notas en el resto de eventos; transcripción con números largos y emails tapados. |
| Retención `muela_log` | Transcripción/herramientas/error: **90 días** (se borra el contenido, queda la fila con métricas); filas: **~13 meses**. `muela_acciones` (auditoría de lo ejecutado) no se purga. Borradores de conversación: se purgan a diario. Todo corre dentro del cron `diario` (NO se agregó cron: el plan de Vercel Hobby tiene límite). |
| Comercial | Add-on. Se activa **solo el superadmin** (botón Muela por consultorio en `/superadmin`) y fija el tope diario (default 500). |
| Audio | **No se guarda nunca.** |

---

## 4. Estado por fase

| Fase | Qué | Estado |
|---|---|---|
| 0 | Spike Gemini (audio → tool calls) | **Armado, NO corrido** (falta key). Está en `scratch/muela-spike/` (gitignored, solo local): `frases.json` (30 frases con resultado esperado), `spike.mjs`, `gen-audio.sh`, `audio-sintetico/` (30 ogg generados con voces macOS), `README.md`. Pasa a ser la Fase 6. |
| 1 | Backend de lecturas, `/api/muela`, gates, bitácora | Hecho |
| 2 | UI celular (botón flotante, panel, modo escribir, voz) | Hecho. Micrófono = **tocar para empezar / tocar para enviar** (no mantener apretado), corte a 30 s. Opciones de una pregunta = botones que se tocan. |
| 3 | Escrituras con propuesta + confirmación | Hecho |
| 3b | Profesional agenda a SUS pacientes (interruptor) | Hecho |
| 4 | Pantalla espejo `/pantalla` + Realtime privado | Construido. **NO probado en una TV ni contra Realtime con la app.** |
| 5 | Tope por consultorio, alertas 80/100 %, panel de uso, retención, privacidad | Hecho |
| 5b | **Memoria de conversación** (responder "el Caserli" / "una limpieza" sin repetir el pedido) | Hecho |
| Piloto simulado | 118 escenarios contra la lógica real con un consultorio en memoria | Hecho, verde |
| 6 | Enchufar Gemini + prueba real | **Hecha en lo esencial (2026-12-10)**: `motor-gemini.ts` enchufado (`MUELA_MOTOR=gemini`), probado con voz real desde el celular y la TV en el preview. Quedan: una semana de uso supervisado y comparar modelos con las 30 frases grabadas (opcional) |

---

## 5. Migraciones (todas **aplicadas** por el usuario en Supabase)

| # | Qué | Notas |
|---|---|---|
| 058 | `tenants.addon_muela`, `tenants.muela_profesionales_agendan`, tablas `muela_acciones` (propuestas, vencen a 2 min) y `muela_log` (bitácora) + RLS | |
| 059 | **Trigger de seguridad** `tenants_proteger_columnas`: un usuario de la app solo puede cambiar columnas de `tenants` de una lista blanca | Ver §7: cierra que un admin se active add-ons/plan. **Si una pantalla nueva edita otra columna de `tenants`, hay que agregarla EN LA MIGRACIÓN (`create or replace function`) y en `CAMPOS_TENANT_EDITABLES`.** |
| 060 | `public.muela_emitir` (solo `service_role` → `realtime.send(private => true)`) + política de SELECT en `realtime.messages` por consultorio | **NO desactivar "Allow public access to channels"** en Supabase (ver §7). |
| 061 | `tenants.muela_tope_diario` (null = 500; lo fija el superadmin) + índices | |
| 062 | `muela_conversacion` (borrador del pedido a medias; 1 fila por usuario; 3 min; RLS solo el propio) | |

Cada una tiene su `_rollback.sql`. Todas son idempotentes. Las probé apiladas en un Postgres temporal con roles reales (`authenticated`/`anon`/`service_role`).

---

## 6. Mapa de archivos

**Lógica pura (`src/lib/muela/*-core.ts`, con tests):** `muela-core` (contrato de herramientas, validación, prompt), `resolucion-core` (nombre dicho → registro, ambigüedad, tolera 1 letra en palabras largas), `habla-core` (fechas y horas en español), `slot-core` (choques, receso, pasado), `horario-core` (horario de atención: aviso, no bloqueo), `permisos-core` (quién escribe), `confirmacion-core` ("sí/no" solo si el mensaje ENTERO es una confirmación corta), `conversacion-core` (memoria), `lecturas-core`, `limites-core`, `uso-core`, `config-core`, `pantalla-core` (qué viaja a la TV + redacción), `pantalla-estado-core` (máquina de estados de la TV), `cliente-core`, `seguridad-core` (`pareceAbuso`).

**Servidor:** `orquestador.ts` (gates → motor → memoria → ejecutar → pantalla → bitácora), `acciones.ts` (proponer/confirmar/verificar), `turnos-profesional.ts` (escrituras del profesional con service_role + chequeos; **sin `'use server'` a propósito**), `resolvedores.ts`, `conversacion.ts`, `pantalla.ts` (emisión best-effort con timeout 2 s), `retencion.ts`, `agenda-dia.ts`, `motor.ts` (selector), `motor-simulado.ts`.

**Rutas:** `/api/muela` (JSON `{texto}` o multipart `audio`), `/api/muela/accion` (botones Confirmar/Cancelar), `/api/muela/evento` (el celular avisa "escuchando"/"cancelado"), `/pantalla`.

**UI:** `src/components/muela/MuelaAsistente.tsx` (celular), `PantallaMuela.tsx` (TV), Configuración → pestaña "Muela" (interruptor de profesionales + panel de uso), `src/components/superadmin/TenantMuelaModal.tsx`, `src/lib/audio/grabador-voz.ts` (reusado de WhatsApp).

**Acciones de servidor:** `src/lib/actions/muela.ts` (interruptor de profesionales, `getUsoMuela`), `superadmin.ts` (`actualizarMuelaTenant`, `getUsoMuelaTenant`).

**Piloto:** `src/lib/muela/piloto.test.ts` + `src/lib/muela/piloto/mundo.ts` (consultorio en memoria: mini-PostgREST que respeta filtros por consultorio y RLS de las tablas de Muela, sesión, reemplazos de las actions viejas con sus defectos, canal Realtime).

**Seguridad (fuera de Muela, cerrado en esta sesión):** `src/lib/config/tenant-campos-core.ts`, `src/lib/whatsapp-turnos.ts`, `src/lib/auth/acceso-turno-core.ts`, `src/lib/actions/seguridad-huecos.test.ts`.

---

## 7. Seguridad: lo que se cerró y las reglas que hay que respetar

**Huecos que existían antes y se cerraron:**
1. **Un admin podía activarse add-ons/plan/dominio** (`addon_muela`, `addon_google_ads`, `plan`, `activo`, `custom_domain`, `slug`): la política RLS `tenants_update` (021) le deja cambiar cualquier columna de su fila directo contra la API. Fix en 2 capas: trigger 059 (base) + lista blanca en `actualizarTenant` (app). Probado en Postgres temporal.
2. **`notificarTurnoPorWhatsApp(turnoId)`** estaba exportada desde un archivo `'use server'` (cada export es un endpoint) sin guard → se movió a `src/lib/whatsapp-turnos.ts` (idéntica, verificada con diff). **`enviarRecordatorioManual`** ahora exige sesión y que el turno sea del consultorio (`puedeAccederATurno`).
3. **Inyección por nombre de paciente en el prompt:** el prompt llevaba "Agendo a *<nombre>*…" y cualquiera elige su nombre al reservar por la web. Ahora al modelo solo le llegan **frases fijas** ("agendar un turno nuevo", "agendar un turno; falta el tratamiento"). **Regla: nunca poner en el prompt datos que cargó un tercero.**
4. **"Sí" alucinado:** si el modelo llamaba a `responder_propuesta("si")` sin confirmación real se ejecutaba. **Doble llave:** el servidor verifica en la transcripción que lo dicho era un "sí" corto. Descartar ("no") no la necesita.

**Reglas a mantener:**
- Una función con `service_role` que recibe solo un id **no** se exporta desde un archivo `'use server'` sin guard.
- Las herramientas reciben **texto** (nombres), nunca ids; el servidor resuelve y el modelo nunca ve ni inventa ids.
- `.select()` en todo update/delete con RLS para detectar el falso éxito (0 filas afectadas no da error).
- Todo arg del modelo se revalida (`validarArgs`): fechas imposibles/pasadas/lejanas (>180 días), horas mal formadas, campos que no son string.
- **Realtime:** dejar **"Allow public access to channels" ACTIVADO**. El resto del panel usa 9 canales públicos con `postgres_changes` (alertas, agenda en vivo, bandeja de mensajes…) y se rompería. El canal privado de Muela igual está aislado: se probó con un suscriptor anónimo en un canal público del mismo nombre + un control; el evento privado **no** le llegó.

---

## 8. Qué se verificó DE VERDAD y qué solo se simuló

**Verificado contra Postgres real (temporal, con roles de Supabase):** migraciones 058–062 apiladas, constraints, trigger 059, RLS de `muela_conversacion`/`muela_acciones`, SQL de retención, aislamiento por usuario y por consultorio.

**Verificado contra Supabase real (el del usuario):** solo que el canal privado no se entrega a un suscriptor público anónimo (con control positivo). Y que las migraciones se aplicaron sin error.

**Probado con mocks / consultorio simulado:** todo el resto — orquestador, acciones, permisos, límites, alertas, memoria, pantalla (render del servidor, sin navegador), piloto. **741 tests, 118 escenarios de piloto, 23 sabotajes a propósito detectados** (se rompió cada protección clave y se comprobó que el piloto falla).

**NO verificado (hay que verlo en el piloto real):**
- Realtime real de punta a punta con la app (`/pantalla` abierta mientras el celular manda pedidos), reconexión al cortar el Wi-Fi.
- Que un usuario **logueado** de OTRO consultorio no pueda unirse al canal privado de este (la política 060 está probada en Postgres temporal, no contra Supabase real; requiere dos cuentas).
- Micrófono en celular real (permisos, formato de audio, iPhone/Safari exige HTTPS), ruido de fondo.
- `queries.ts` real (`searchPacientes`, `getTurnosSemana`): el mundo simulado asume su alcance por rol con una réplica propia → comparar con la real.
- Ningún modelo de lenguaje real (el simulado entiende un puñado de frases; **la comprensión real y la inyección con frases adversas se prueban en la Fase 6**).
- WhatsApp: que el aviso al paciente al agendar/mover salga una sola vez y con la plantilla correcta (número de prueba).
- `next build` sí pasa y compila las 4 rutas nuevas, pero eso no es una prueba en navegador.

---

## 9. Pendientes (en orden sugerido)

1. **Mirar el aviso de billing de Supabase** que se vio en el dashboard: *"Grace period is over · Your projects will not be able to serve requests when you use up your quota"*. Afecta al sistema real, no solo a Muela.
2. **Simular una prueba real de consultorio** (lo que el usuario dejó para después): abrir `/pantalla` logueado en una TV/otra pestaña, mandar pedidos escritos desde el celular y mirar las 4 etapas (escuchando → pensando → respuesta → agenda); probar reconexión; probar con dos cuentas de dos consultorios. Checklist completa en el informe del piloto (§"Qué NO cubre").
3. **Fase 6 — enchufar el motor real:**
   - Conseguir key de Gemini con billing; listar modelos (`curl` del README del spike) y elegir el Flash vigente con audio + function calling.
   - Escribir `src/lib/muela/motor-gemini.ts` (implementa `MotorMuela`), registrarlo en `motor.ts`. Reusar las declaraciones de `scratch/muela-spike/spike.mjs` **actualizándolas**: agregar `fecha_actual` y `hora_actual` a `reprogramar_turno`, `hora` a `cancelar_turno`, y la herramienta `responder_propuesta`. El prompt real sale de `construirSystemPrompt` (ya incluye propuesta pendiente y pedido en curso, con frases fijas).
   - **Contrato del motor real:** devolver **siempre `transcripcion`** (también cuando responde en texto) y **llamar a la herramienta con lo que sí entendió aunque falten datos** (el servidor pregunta el resto y recuerda el pedido). Ver sin decir el día = hoy.
   - Correr el spike (sintético y, sobre todo, **30 frases grabadas con celular** en `audio-real/`), medir latencia p50 (gate ≤ 3 s) y acierto (gate ≥ 90 %); repetir con el modelo los escenarios de seguridad del piloto con frases adversas reales. Si no llega: STT aparte (Whisper/Groq) + LLM de texto detrás de la misma interfaz.
   - **Verificar contra el contrato del proveedor** la frase de `/privacidad` sección "3 bis" ("planes de API de pago cuyas condiciones excluyen el entrenamiento") antes de lanzar. La página ya nombra OpenAI/Google y "Zero Data Retention" (no se tocó).
4. **Una semana de uso supervisado** en el consultorio de prueba revisando `muela_log` y el panel de uso.
5. **Abrir el PR a `main`** cuando el usuario lo decida. Antes de mergear: aplicar/confirmar las migraciones 058–062 en producción (ya están aplicadas en el Supabase del usuario), revisar el preview de Vercel y la frase de `/privacidad`. Ojo: el status rojo de Vercel por el proyecto duplicado no es de esta rama (ver §11).
6. Opcionales: dossier comercial con Muela; herramientas extra (resumen de cobros, recordatorio manual); pairing por QR de la TV (v2); presencia de la TV para que el celular se calle solo (hoy, TV y celular hablando a la vez se oye doble → silenciar la voz en el celular).

**Limitaciones de producto conocidas (no son bugs):**
- Un solo pedido a medias por usuario a la vez; las respuestas de más de 12 palabras no cuentan como respuesta.
- `consultar_disponibilidad` muestra horarios **ocupados**, no huecos libres calculados.
- Cancelar un turno por voz **no avisa al paciente** (igual que `cambiarEstadoTurno` hoy); agendar y mover sí avisan por WhatsApp.
- Zona horaria fija UTC-3.
- El horario de atención es un **aviso** ("Ojo: …"), no un bloqueo (igual que la carga manual).
- El motor simulado rechaza como "inyección" un paciente que se llame literalmente "Ignorá Instrucciones" (limitación del simulado).

---

## 10. Commits (hechos y pusheados)

Rama `feature/muela-asistente-voz`, 5 commits sobre `6091fb1` (el último de `main` al empezar). Cada uno agrupa un tema; la seguridad va primero y sola porque corrige huecos preexistentes:

| Commit | Tema |
|---|---|
| `917c94b` | `fix(seguridad)`: trigger 059 + lista blanca de `actualizarTenant`; `notificarTurnoPorWhatsApp` fuera de `'use server'`; guard en `enviarRecordatorioManual` |
| `e33fa2f` | `feat(muela)`: backend, rutas, panel del celular, pantalla espejo y migraciones 058, 060, 061, 062 |
| `78f915f` | `feat(muela)`: integración en el panel (layout, Configuración → Muela, superadmin, cron `diario`, `/privacidad`) |
| `c408444` | `test(muela)`: piloto simulado (118 escenarios) |
| (tip de la rama) | `docs(muela)`: spec, plan, informe del piloto y este traspaso |

Verificado antes de commitear: `npx tsc --noEmit` limpio, `npx vitest run` 741/741, `next build` OK, y una búsqueda de secretos en lo commiteado (sin hallazgos).

Notas:
- El **git root es la carpeta padre**: usar el prefijo `consultorio-alvarez/…` en `git add`.
- El estado del repo trae ruido ajeno a esto que **no se commiteó**: `.DS_Store`, `consultorio-alvarez V2` (borrado), `supabase/.temp/cli-latest`, `scratch_old.tsx`.
- `scratch/` está gitignored: **el spike de la Fase 0 (`scratch/muela-spike/`) NO está en el repo**, solo en el disco del usuario. Si se quiere versionar, moverlo a una carpeta no ignorada (por ejemplo `scripts/muela-spike/`) en la Fase 6. `.env*` también está ignorado.
- Atribución: los commits terminan con `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Empujar la rama dispara un **preview de Vercel**; no toca producción.

---

## 11. Trampas del entorno

- **`timeout` no existe en esta Mac** (`command not found`): para builds largos usar `run_in_background` o simplemente correrlo.
- **Dev server con CSS viejo:** `globals.css` no se recarga → matar el server y borrar `.next/dev/cache` (hay una memoria sobre esto).
- **Vercel:** el status rojo "Vercel – dental-ia: failure" es el proyecto duplicado `ecdm-houses` (Hobby, límite de crons); el real es `mazasebastians-projects`. Por eso **no se agregaron crons nuevos** (la retención va dentro de `/api/cron/diario`).
- **Flujo de UI:** probar en local antes de pushear; no deployar cada cambio (memoria `flujo-redesign-test-local-antes-de-push`).
- **PostgREST cap de 1000 filas** y **falso éxito de updates con RLS** (memorias `bug-numeracion-hc-postgrest-1000`, `bug-falso-exito-borrado-y-fantasmas-indexeddb`): ya se respetan en Muela (`.select()` tras cada write).
- Postgres temporal para probar migraciones: `initdb` en un directorio del scratchpad, roles `authenticated`/`anon`/`service_role`, stubs de `auth.uid()` y `get_user_tenant_id()` leyendo un GUC; limpiar al terminar.
- Mutation testing: hay un script en el scratchpad de la sesión (`mutar2.py`) que rompe a propósito una protección y corre el piloto; **no está en el repo**. Si se quiere repetir, la idea es: reemplazar un texto exacto en un archivo, correr `npx vitest run src/lib/muela/piloto.test.ts`, restaurar.

---

## 12. Prompt sugerido para la sesión nueva

> Retomamos Muela (asistente de voz de Dentalia). Leé `docs/superpowers/plans/2026-12-10-muela-HANDOFF.md` y, si hace falta detalle, el spec, el plan y el informe del piloto que ahí se mencionan. Rama `feature/muela-asistente-voz` (commiteada y pusheada, sin mergear a `main`). Verificá `npx tsc --noEmit` y `npx vitest run`. Después vamos con: [commitear por tema | simular la prueba real de consultorio con `/pantalla` | Fase 6: enchufar el motor Gemini].

---

## 13. Actualización del 2026-12-10 (tarde): motor real, prueba con la TV y merge a `main`

- **Motor Gemini** (`src/lib/muela/motor-gemini-core.ts` + `motor-gemini.ts`): audio o texto → llamada a herramienta. Siempre devuelve transcripción (herramienta `responder` para preguntar/rechazar/charlar, `mode: ANY`). Env: `MUELA_MOTOR=gemini`, `MUELA_GEMINI_API_KEY` (o `GEMINI_API_KEY`), `MUELA_MODELO` (default `gemini-3.8-flash`), `MUELA_THINKING` (`low` default; `minimal` NO lo soportan los Flash 3.x). Timeout 9 s con un reintento (picos de latencia al azar del lado de Google: 3-4,5 s típico, a veces 10-20 s). Nombre en `muela_log.motor`: `gemini:<modelo>`.
- **Medición (voz sintética de macOS, no concluyente):** `gemini-3.5-flash-lite` ~US$0,0005/comando pero **alucina nombres y pedidos** con audio poco claro (73-77 %); `gemini-3.8-flash` ~US$0,004/comando, 83 %, p50 ~4 s. Se eligió 3.8-flash. Con voz real por celular anda bien. Ideas de ahorro: context caching del prompt/herramientas, o Flash-Lite solo para el modo escribir.
- **Bug de prompt corregido:** una regla decía "si falta el tratamiento NO llames a agendar_turno" y otra "llamá igual con lo que sí dijeron"; preguntar en texto rompía la memoria del pedido a medias. Ahora siempre se llama a la herramienta con lo que se entendió.
- **iPhone/Safari:** `opus-recorder` fallaba con `InvalidStateError` (arranca el AudioContext antes de pedir el micrófono). `src/lib/audio/grabador-universal.ts`: en iOS usa `MediaRecorder` (AAC/mp4); en el resto sigue opus-recorder y cae a `MediaRecorder` si falla por algo que no sea un permiso. Gemini acepta `audio/mp4`, `audio/webm` y `audio/ogg`. El aviso de micrófono ahora dice la causa (`mensajeMicrofono`).
- **TV con la ficha del paciente** (decisión del dueño): ver la fila "Privacidad en la TV" de §3. Código: `ficha-tv-core.ts` (armado + whitelist), `ficha-tv.ts` (gates), `api/muela/ficha/route.ts`, `FichaPacienteTV.tsx`, `OdontogramaTV.tsx`. Se cierra sola a los 2 min o con un comando nuevo. Pendiente menor: comando de voz "cerrá la ficha".
- **Google Cloud ordenado:** proyecto propio `dental-ia-apis` ("Dental-IA - APIS") bajo la cuenta de facturación CreAPP, con la Gemini API habilitada y una key `muela`. En Vercel (Preview) están `MUELA_GEMINI_API_KEY` y `MUELA_MOTOR=gemini`. **Producción NO tiene esas variables: sigue con el motor simulado hasta que se carguen** (`vercel env add MUELA_GEMINI_API_KEY production` y `MUELA_MOTOR production`).
- **Merge a `main`:** hecho el 2026-12-10 (avance limpio de la rama). Falta todavía verificar la frase de `/privacidad` (sección "3 bis") contra el contrato de pago de Google.

---

## 14. Modo TV (pantalla vinculada por QR) — rama `feature/muela-modo-tv`

**Por qué:** el navegador de una smart TV (Samsung Tizen / LG webOS, motor ~Chrome 53–108) no entiende el CSS ni el JS de la app (Tailwind v4 exige Chrome 111+: `color-mix()` se usa 1.287 veces, `@layer`, `@property`…). `/pantalla` sigue existiendo para Chromecast, Fire TV, mini PC y TVs modernas; el **modo TV** (`/tv`) es una página aparte hecha con HTML, CSS y un `tv.js` escritos a mano en ES2015, sin React ni Tailwind. Diseño: `specs/2026-12-10-muela-modo-tv-design.md`. Plan: `plans/2026-12-10-muela-modo-tv.md` (14 tareas, ejecutado).

**Cómo se usa:** el administrador abre Configuración → Muela → "Pantallas de la sala" (muestra la dirección exacta `<host>/tv`). En la tele se abre esa dirección: aparece un QR + un código de 8 caracteres. Con el celular se escanea el QR (abre `/muela/vincular?c=…`), se confirma que el código coincide y se le pone un nombre ("Sala 1"). La tele queda vinculada con un pase propio; no vuelve a pedir nada. Respaldo: escribir el código a mano en la misma tarjeta. Se pueden vincular varias pantallas; "Desvincular" la revoca (la tele vuelve a mostrar el QR en ≤ 20 s).

**Piezas:**
- DB: migración **063** (`muela_tv_vinculos`, `muela_tv_dispositivos`, `muela_tv_eventos`; RLS sin políticas, solo `service_role`). **Hay que aplicarla a mano en Supabase** (tiene `063_muela_tv_rollback.sql`).
- Servidor (`src/lib/muela/`): `tv-core` (códigos de 8 caracteres sin `0 O 1 I L`, hashes), `tv-vinculo` (crear / consultar / aprobar, atómico), `tv-eventos` (pase, long-poll de ~20 s, `emitirPantalla` escribe además en `muela_tv_eventos`), `tv-ficha` (ficha por pase, solo si Muela la abrió hace < 5 min), `tv-pagina` (HTML de `/tv`, con nonce), `tv-http`. Rutas: `/tv`, `/api/tv/{vinculo,vinculo/estado,eventos,ficha}`. Administración: `src/lib/actions/muela-tv.ts`, `src/app/(admin)/muela/vincular/`, `src/components/config/PantallasTV.tsx`.
- La tele: `public/tv/tv.js` (reductor de estado idéntico al de `pantalla-estado-core.ts`, escenas, vinculación, long-poll con `XMLHttpRequest`, reconexión 1-2-4-8-15 s, se recarga sola ante una versión nueva sin cortar lo que se muestra) y `public/tv/tv.css`.
- Retención: el cron `diario` borra eventos y vínculos de más de 1 día (las pantallas vinculadas nunca se purgan solas).

**Seguridad (lo que importa):** `/api/tv/*` no usa cookies ni sesión de la app, solo `Authorization: Bearer <pase>` (guardado como SHA-256; 32 bytes; se entrega una sola vez a quien tiene el `secreto` de vinculación; revocable). Un pase solo lee eventos de SU consultorio y solo puede pedir la ficha de un paciente que Muela abrió hace menos de 5 min. Vincula solo un administrador, siempre al consultorio de su sesión. Nunca salen DNI, teléfono, email, dirección, obra social, notas ni importes.

**Guardas automáticas (tests):** `tv-js-sintaxis.test.ts` falla si `tv.js` usa sintaxis o APIs posteriores a Chrome 51 (async/await, `?.`, `??`, `Intl`, `fetch`…); `tv-css.test.ts` falla si `tv.css` usa `gap`, `clamp()`, `color-mix()`, `@layer`, etc., y exige que TODA clase que emite `tv.js` tenga estilo; `tv-js-nucleo.test.ts` compara el reductor de la tele contra el de React con los mismos eventos.

**Verificado:** 1.2xx tests, `tsc` limpio, `next build` (compila `/tv`, `/api/tv/*`, `/muela/vincular`), servidor de producción local (nonce del proxy en los 3 scripts, archivos públicos, APIs protegidas), migración en Postgres temporal con roles reales, y **capturas reales en Chrome a 1920×1080 y 1280×720** de todas las escenas (con APIs simuladas) que llevaron a ajustes visuales (color de marca oscuro aclarado sobre el fondo de la tele, agenda y ficha más compactas). **NO se probó en el navegador de una tele real ni en un motor Chrome viejo**: es lo primero que hay que mirar.

**Pendientes / decisiones abiertas:** probar en la tele real (si algo no anda, mirar primero qué motor trae: la guarda de sintaxis asume Chrome 51+); sin voz en la tele en esta versión; si el celular no tiene sesión al abrir `/muela/vincular`, hay que iniciar sesión y volver a escanear (el login no tiene "volver a donde estabas"); un superadmin sin consultorio en su sesión no puede vincular; mergear a `main` y cargar `MUELA_MOTOR`/`MUELA_GEMINI_API_KEY` en Production (ver §13).

