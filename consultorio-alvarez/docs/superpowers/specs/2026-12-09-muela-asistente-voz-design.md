# Muela — asistente de voz + pantalla espejo (diseño)

Fecha: 2026-12-09 · Estado: borrador para aprobar · Add-on de Dental-IA

## 1. Objetivo

Que doctores y administrador operen la plataforma **hablando**: "Hola Muela, agendame a Juan Pablo Caserli el miércoles a las 19". Segunda parte: una **pantalla espejo** (TV/monitor en el consultorio) donde se ve la orden ejecutándose en vivo, para que el paciente vea un consultorio tecnológico.

### Fuera de alcance (v1)
- Wake word / escucha permanente ("Hola Muela" a viva voz). v1 = botón push-to-talk.
- Micrófono ambiente en la TV. La TV solo muestra y habla.
- Acciones masivas (borrar varios, envíos masivos de WhatsApp).
- Datos clínicos sensibles por voz (escritura de odontograma, antecedentes). Solo lectura de ficha en fase posterior.

## 2. Decisiones cerradas

| Tema | Decisión |
|---|---|
| Modelo | Gemini Flash con **audio directo + function calling** (sin STT aparte). Modelo en env `MUELA_GEMINI_MODEL`. `gemini-2.5-flash` está en retiro: elegir en Fase 0 entre los Flash vigentes que acepten audio + function calling. |
| Key | `MUELA_GEMINI_API_KEY` **con billing activo**. El tier gratis NO se usa con pacientes reales (Google puede usar esos datos; son datos de salud, Ley 25.326). El tier gratis solo sirve para el spike con datos ficticios. |
| Transporte | Consistente con `ocr.ts`: REST `fetch` a la API de Gemini desde el servidor. Sin SDK nuevo salvo que Fase 0 muestre que hace falta. |
| Ejecución | El LLM **no toca la base**. Solo devuelve tool calls; el backend las ejecuta llamando a las **server actions existentes** (`crearTurno`, `moverTurno`, `buscarPacientes`, …) bajo la sesión del usuario. Permisos = `requireAdmin()/requireRol()` de siempre + RLS. Muela no tiene permisos propios. |
| Escrituras | **Dos pasos**: Muela *propone* → el usuario *confirma* (tap o "sí") → recién ahí se ejecuta. La confirmación ejecuta los argumentos **guardados en servidor**, no vuelve a pasar por el LLM. |
| Pantalla | Supabase Realtime **Broadcast privado** por consultorio. Celular y TV no se hablan entre sí. |
| Habilitación | Flag por tenant `tenants.addon_muela` (add-on comercial). |
| Audio | No se guarda. Se guarda solo transcripción + tool calls en `muela_log`. |
| Grabación | Reusar `iniciarGrabacionVoz()` (`src/lib/audio/grabador-voz.ts`, ogg/opus). Clip máximo 30 s. |

## 3. Arquitectura

```
Celular (PWA logueada)
  [🎙 mantener y hablar] → opus-recorder → POST /api/muela  (cookie de sesión)
                                              │
                      ┌───────────────────────┤
                      │ 1. actor = requireActor(); gate addon_muela; rate limit
                      │ 2. Gemini(audio + system prompt + tools + fecha/tz AR)
                      │ 3. tool call de LECTURA  → ejecuta, devuelve resultado al LLM (loop ≤ 4 pasos)
                      │    tool call de ESCRITURA → guarda propuesta en muela_acciones (TTL 2 min)
                      │ 4. respuesta {texto, propuesta?, navegacion?}
                      └──► broadcast a canal muela:{tenant_id}  (eventos de progreso, ya redactados)
                                              │
TV /pantalla (logueada, kiosco)  ◄────────────┘
  muestra onda, transcripción, navega agenda, resalta turno, habla (TTS)
```

Confirmación: `POST /api/muela/confirmar { accionId }` → valida dueño + TTL + estado `PROPUESTA` → ejecuta la server action → broadcast `ejecutado` → marca `EJECUTADA`. `POST /api/muela/cancelar` descarta.

## 4. Tools del LLM

**Contrato (implementado en `src/lib/muela/muela-core.ts`):** las tools reciben TEXTO ("Juan Pablo Caserli", "limpieza"), no ids. El servidor resuelve nombres → ids y detecta ambigüedad; el modelo nunca ve ni inventa ids (menos viajes al LLM, menos latencia). Todo arg del modelo se revalida con `validarArgs` antes de usarse.

Lecturas (se ejecutan directo):
- `buscar_paciente(texto)` → hasta 5 candidatos `{id, nombre, dni_ult4}`; usa búsqueda existente. Si >1 coincidencia razonable, el LLM **debe preguntar**.
- `ver_agenda(fecha, profesional?)` → turnos del día.
- `consultar_disponibilidad(fecha, profesional?)` → huecos libres (usa `disponibilidad-core` + regla `agenda_recurso_unico`).
- `listar_profesionales()` / `listar_tratamientos()` → para resolver nombres a ids.

Escrituras (siempre propuesta + confirmación):
- `agendar_turno({paciente_id, profesional_id, tipo_tratamiento_id, fecha_inicio, fecha_fin, notas?})` → `crearTurno`.
- `reprogramar_turno({turno_id, nueva_fecha_inicio, nueva_fecha_fin})` → `moverTurno`.
- `cancelar_turno({turno_id})` → `cambiarEstadoTurno` (CANCELADO). **No** se expone `eliminarTurno`.

Navegación (pantalla, sin efecto en datos):
- `mostrar_agenda(fecha)`, `mostrar_paciente(paciente_id)`.

Reglas de resolución que el servidor aplica **antes** de proponer (no confía en el LLM):
- Revalidar disponibilidad con la misma lógica que reserva web/bot (sillón único, profesional, receso, turnos solapados). Si choca, la propuesta falla con motivo y alternativas.
- `profesional_id` por defecto = `actor.profesionalId` si el usuario es profesional; si es admin y no se dijo, el LLM pregunta. Si el actor es profesional: solo pacientes propios y solo si `muela_profesionales_agendan` está activo.
- `tipo_tratamiento_id` requerido por `crearTurno`: si no se dijo, **preguntar siempre** (decisión cerrada §9).
- Fechas: el prompt lleva `hoy` y TZ `America/Argentina/Buenos_Aires`; el servidor valida que la fecha sea futura y dentro del horizonte.

## 5. Datos (migración 058)

```
tenants.addon_muela boolean not null default false
tenants.muela_profesionales_agendan boolean not null default false

muela_acciones  (propuestas pendientes)
  id uuid pk, tenant_id, usuario_id, tipo text, args jsonb,
  resumen text,                       -- texto legible de la propuesta
  estado text check in ('PROPUESTA','EJECUTADA','CANCELADA','EXPIRADA'),
  resultado jsonb, created_at, expira_at

muela_log  (auditoría y costos)
  id, tenant_id, usuario_id, transcripcion text, tools jsonb,
  resultado text, latencia_ms int, tokens_in int, tokens_out int, created_at
```
RLS: tenant-scoped; `muela_acciones` solo visible/modificable por su `usuario_id`; `muela_log` lectura solo admin. Escrituras de ambas tablas desde el servidor. Verificar que cada update/delete use `.select()` (trampa conocida de falso éxito con RLS).

## 6. Pantalla espejo (`/pantalla`)

- Ruta nueva, layout propio a pantalla completa, sin sidebar. Requiere sesión del consultorio (v1: se loguea una vez en la TV con un usuario del tenant; sesión persistente). Pairing por QR queda como mejora (§9).
- Se suscribe a canal **privado** `muela:{tenant_id}`. Autorización con política sobre `realtime.messages` que exige pertenecer al tenant (sin esto, quien adivine el nombre del canal ve datos). Test explícito de aislamiento entre tenants.
- Eventos: `escuchando`, `transcripcion{texto}`, `pensando`, `propuesta{resumen}`, `ejecutado{resumen, turnoId?, fecha?}`, `error{mensaje}`, `navegar{tipo, fecha|pacienteId}`.
- **Los payloads se redactan en el servidor** (modo público): nombre y apellido, fecha/hora, profesional, tratamiento. Nunca teléfono, DNI, email, notas ni datos clínicos. La TV obtiene el resto, si lo necesita, con su propia sesión + RLS.
- Visual: onda de audio animada, transcripción en vivo, lista del día (componente propio; los datos viajan en el evento, la TV no lee la base) que salta al día y resalta el turno nuevo, check de confirmación, tarjeta de propuesta. Los pacientes de la lista salen abreviados ("Juan C."); solo el turno recién agendado/movido sale completo. La ficha resumida del paciente (nombre, edad, N° HC, turnos, historia reciente y odontograma de solo lectura) SÍ se muestra en la TV: es parte esencial de Muela y no se configura por consultorio (decisión del 2026-12-10, la TV está dentro del consultorio frente al sillón). Por el canal solo viaja el id; los datos los pide la TV a `/api/muela/ficha` (mismos gates que la ficha del panel, sin datos de contacto, notas ni importes).
- Voz: la TV habla las respuestas con `speechSynthesis` (es-AR). Requiere un click inicial "Activar sonido" (política de autoplay). `Wake Lock API` para que no se duerma.
- Reconexión automática del canal + indicador de estado.

## 7. Seguridad y privacidad

- Gate triple en cada request: sesión válida → `addon_muela` → rol permitido para la tool.
- **Prompt injection**: nombres/notas que vuelven desde la base al LLM se tratan como datos; ninguna tool de escritura se ejecuta sin confirmación humana; no hay tools destructivas masivas.
- Rate limit por usuario (p. ej. 20 req/min) y tope diario por tenant (costo). Reusar patrón de `login-rate-core`.
- Clip ≤ 30 s / ≤ 1 MB; rechazar el resto.
- El audio no se persiste; la key vive solo en servidor (`MUELA_GEMINI_API_KEY`).
- Política de privacidad (`/privacidad`): mencionar procesamiento por proveedor de IA cuando el add-on esté activo.
- `muela_log`: transcripción/args se purgan a los 90 días (cron); métricas sin texto 13 meses.

## 8. Errores y UX

- Sin permiso, sin disponibilidad, paciente ambiguo, fecha pasada, receso, sin red, timeout de Gemini: Muela responde **en texto y voz** qué pasó y qué falta ("Hay dos Juan Pablo: Caserli y Casermeiro, ¿cuál?"). Nada falla en silencio.
- Falso éxito prohibido: el mensaje "Listo" sale solo después de que la server action devolvió OK **y** el insert se verificó (`.select()`).
- Latencia objetivo: p50 ≤ 3 s desde soltar el botón hasta la respuesta; estados intermedios en pantalla disimulan la espera.

## 9. Decisiones (cerradas el 2026-12-09) y pendientes

Cerradas:
1. **Tratamiento faltante → Muela pregunta siempre.** Nunca asume "Consulta". Se testea en el spike (frases 09-11).
2. **Pantalla: v1 login con usuario del consultorio; pairing por QR en v2.** El QR es útil (la TV no necesita contraseña ni usuario compartido, se pueden revocar pantallas, varias salas) pero es trabajo extra: tabla `muela_pantallas`, código de un solo uso, token acotado al canal. No bloquea nada de lo demás.
3. **Profesionales agendan solo SUS pacientes, con interruptor.** Columna `tenants.muela_profesionales_agendan boolean default false` (configurable por el admin). Con el interruptor apagado el profesional solo lee agenda y cambia estado de sus turnos. Encendido: puede agendar/reprogramar/cancelar **únicamente** turnos de pacientes cuyo profesional asignado (`pacientes.profesional_id`, ver `asignarProfesional`) sea él. El filtro se aplica en el servidor, no en el prompt. Riesgo a verificar en Fase 3: `crearTurno` hoy es `requireAdmin()` y la migración 021 (RLS) bloquea inserts de profesionales; hará falta una acción específica de Muela con su propia validación (paciente propio) y revisar si RLS lo permite o si va con cliente admin + chequeo explícito.
4. **`muela_log` = bitácora de uso del asistente.** Una fila por comando: quién, cuándo, qué se entendió (transcripción), qué herramientas se llamaron, si se ejecutó, latencia y tokens. Sirve para (a) auditar quién cambió qué usando la voz, (b) medir costo por consultorio, (c) corregir errores de comprensión. **Retención: transcripción y args 90 días y después se borran (la transcripción puede contener nombres de pacientes = dato personal); las métricas agregadas (conteos, tokens, latencia, sin texto) se conservan 13 meses.** El registro de escrituras ejecutadas queda además en `muela_acciones` (permanente, sin audio).
5. **Se vende como add-on** (flag `addon_muela`). Más adelante se evalúa si pasa a producto/función propia.

Pendientes:
- Voz de salida: `speechSynthesis` del navegador (gratis, calidad variable) vs TTS de Gemini. Se decide en Fase 2.
- Precio y tope de uso incluido del add-on.
- **Modelo:** Gemini 2.5 Flash está en proceso de retiro; Google recomienda modelos más nuevos. Se elige en Fase 0 con la lista real de modelos de la key.

## 10. Criterios de éxito

- ≥ 90 % de órdenes de agendar bien resueltas en un set de 30 frases reales es-AR (Fase 0).
- Cero escrituras sin confirmación; cero fuga entre tenants en el canal (tests).
- p50 ≤ 3 s; costo por comando medido y por debajo del tope definido.
