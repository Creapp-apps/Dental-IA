# Plan — Muela (voz + pantalla espejo)

Spec: `docs/superpowers/specs/2026-12-09-muela-asistente-voz-design.md`

Convenciones del repo: lógica pura en `*-core.ts` con test (patrón `receso-core`, `disponibilidad-core`); `tsc` es el gate; probar local antes de push; Next 16 → leer `node_modules/next/dist/docs/` antes de tocar route handlers / `proxy.ts`; git root es la carpeta padre (`git add consultorio-alvarez/...`), rama de feature, no worktree.

Cada fase termina con algo que se puede probar solo. No pasar a la siguiente sin cumplir su gate.

---

## Decisión de orden (2026-12-09)

La key del modelo se consigue **al final**. Todo se construye contra una interfaz `MotorMuela` con dos implementaciones:
- `simulado` (se construye en Fase 1): interpreta **texto** con reglas simples y devuelve tool calls. Permite desarrollar y testear toda la cadena (rutas, tools, confirmación, pantalla, permisos) sin API ni costo. También es el modo "escribir el comando" de la UI.
- `gemini` (se enchufa en Fase 6): audio directo + function calling.

Selección por env `MUELA_MOTOR=simulado|gemini`. El spike (`scratch/muela-spike/`) ya está listo para correr en Fase 6.

---

## Fase 1 — Backend de lecturas (sin UI)

- [x] Migración `058_muela.sql` + `058_muela_rollback.sql`: `tenants.addon_muela`, `muela_acciones`, `muela_log`, RLS. Aplicar en local primero.
- [x] `src/lib/muela/muela-core.ts` (puro, con tests): definición de tools (JSON schema), armado del system prompt (fecha de hoy + TZ AR), validación de args, validación de fecha futura/horizonte. (El redactor de payload público pasa a Fase 4.)
- [x] `src/lib/muela/motor.ts`: interfaz `MotorMuela` (`interpretar({audio?|texto?, historial, tools, system}) → {transcripcion, partes, uso}`) + selector por `MUELA_MOTOR`.
- [x] `src/lib/muela/motor-simulado.ts`: motor por reglas sobre texto (agendar/reprogramar/cancelar/ver agenda/disponibilidad/mostrar), con tests. Para audio devuelve error claro "motor simulado: usá texto".
- [x] Ejecutores de lectura dentro de `src/lib/muela/orquestador.ts` (usa `searchPacientes`, `getTurnosSemana`, `getProfesionales`, ya acotadas por rol) + `resolucion-core.ts` (nombre → registro, ambigüedad, tolerancia a 1 letra) + `lecturas-core.ts` (texto hablable y datos sin teléfono/DNI/notas) + `limites-core.ts`.
- [x] `src/app/api/muela/route.ts`: gates (sesión → flag → rate limit → tamaño de clip), escribe `muela_log`. (Una sola llamada al motor por comando; el loop multi-paso se evalúa con el motor real en Fase 6.)
- [x] Rate limit reutilizando el patrón de `login-rate-core`.
- **Estado (2026-12-09):** hecho salvo aplicar la migración 058 en una base y probar con `curl` real; lecturas cubiertas con tests y mocks (65 tests). Notas: `consultar_disponibilidad` devuelve por ahora franjas OCUPADAS; los huecos libres reales (horarios + `disponibilidad-core`) entran en Fase 3. Rate limit = conteo sobre `muela_log` (20/min por usuario, 500/día por consultorio).
- **Gate:** `curl` con un ogg de prueba → respuesta correcta a "¿qué turnos hay mañana?"; con flag apagado → 403; test de `muela-core` verde; `tsc` limpio.

## Fase 2 — UI en el celular (push-to-talk)

- [x] `MuelaAsistente` (`src/components/muela/`) flotante (solo si `addon_muela` y rol permitido), montado en el layout admin; usa `iniciarGrabacionVoz()`; estados: reposo / grabando (onda) / pensando / respondiendo.
- [x] Panel de conversación mínimo: transcripción, respuesta de Muela, errores legibles.
- [x] Voz de respuesta en el celular con `speechSynthesis` (preferencia: mute).
- [x] Permiso de micrófono: mensaje claro si se deniega (hecho). [ ] Probar en iOS Safari (PWA) y Android Chrome (pendiente, manual).
- [x] Brand-guidelines: copy en es-AR rioplatense ("Hola, soy Muela. Mantené apretado y hablame").
- **Estado (2026-12-09):** código listo, `tsc` limpio, 321 tests verdes. Decisión: el micrófono es **tocar para empezar / tocar para enviar** (no mantener apretado; más robusto en celular), corte automático a 30 s. Con el motor simulado, el audio responde "escribí el comando"; el modo escribir funciona completo. Falta la prueba manual en celular real.
- **Gate:** desde un celular real, "¿qué turnos tengo mañana?" responde en texto y voz.

## Fase 3 — Escrituras con confirmación

- [x] `tools.ts`: `agendar_turno`, `reprogramar_turno`, `cancelar_turno` como **propuestas** → insertan en `muela_acciones` (TTL 2 min) con `resumen` legible. Revalidar disponibilidad con la misma lógica que reserva web/bot (`agenda_recurso_unico`, receso, solapes).
- [x] `src/app/api/muela/confirmar/route.ts` y `cancelar/route.ts`: validan dueño, TTL y estado; ejecutan la server action real; verifican con `.select()`; marcan estado.
- [x] UI: tarjeta de propuesta con **Confirmar / Cancelar**; también aceptar "sí" / "dale" por voz como confirmación de la propuesta pendiente (resuelta en servidor contra `muela_acciones`, no por el LLM).
- [x] Casos: paciente ambiguo, sin profesional, sin tratamiento, horario ocupado, receso, fecha pasada, doble confirmación, propuesta vencida.
- [x] Tests de `muela-core` para cada caso borde.
- **Estado (2026-12-09):** hecho para **administración** (384 tests verdes, `tsc` limpio, probado con mocks; sin base real ni motor real todavía). Cómo quedó:
  - `acciones.ts`: proponer → confirmar → ejecutar → **verificar en la base** (las actions `crearTurno/moverTurno/cambiarEstadoTurno` no verifican filas afectadas y `crearTurno/moverTurno` no validan choques: Muela valida antes de proponer y otra vez al confirmar). Confirmación con reclamo condicional (doble "sí" = una sola ejecución). Una sola propuesta pendiente por usuario, vence a los 2 min.
  - Nueva herramienta del modelo `responder_propuesta(decision)` para el "sí/no" por voz; el motor simulado la emite con `confirmacion-core` (solo si el mensaje ENTERO es una confirmación corta: "sí, y además cancelá a Pérez" no confirma nada). Botones Confirmar/Cancelar en el panel → `POST /api/muela/accion`.
  - `reprogramar_turno` acepta `fecha_actual` (de qué día es el turno que se mueve). Con 2+ turnos candidatos Muela pide aclarar; para cancelar con 2 turnos el mismo día manda a la agenda (no hay forma de elegir por voz todavía).
  - **Fase 3b (hecha, 2026-12-09): el profesional agenda a SUS pacientes.** Interruptor `tenants.muela_profesionales_agendan` (apagado por defecto) que el admin maneja en Configuración → "Muela" (solo aparece con el add-on; acción angosta `actualizarMuelaProfesionalesAgendan`). Reglas en `permisos-core.ts`: agendar = paciente con `pacientes.profesional_id` = él y en SU agenda; mover/cancelar = turno de SU agenda (no hace falta que el paciente esté asignado). Se revalidan contra la base al proponer y al confirmar (si el admin apaga el interruptor entremedio, no se ejecuta). Las escrituras viven en `turnos-profesional.ts` (service_role con chequeos explícitos y `.select()` para detectar falso éxito, origen `PROFESIONAL`, mismo WhatsApp al paciente que la carga manual). Ese archivo NO lleva `'use server'` a propósito: así no queda un endpoint de escritura sin guard.
  - **Elegir entre dos turnos del mismo día:** `cancelar_turno` acepta `hora`, `reprogramar_turno` acepta `hora_actual`. Con 2+ candidatos Muela pide repetirlo con la hora y da el ejemplo con el nombre del paciente ("cancelá el turno de X a las 10:00").
  - **Aviso de horario de atención** (`horario-core.ts`, misma lógica que la reserva web sin las restricciones "solo web", incluye modo "fechas" y horario propio del profesional): si el turno cae fuera de horario, en un día que no atiende o termina después del cierre, la propuesta agrega "Ojo: …". Es un aviso, no un bloqueo (como la carga manual).
  - Efectos colaterales que ya tenía `crearTurno` y se mantienen: WhatsApp/push/email al paciente y al profesional. Por eso la confirmación es obligatoria.
- **Gate:** "agendame a Juan Pablo Caserli el miércoles a las 19" → propuesta → confirmar → turno creado y visible en la agenda; confirmar dos veces no duplica; sin confirmar no se crea nada.

## Fase 4 — Pantalla espejo

> Prerrequisito cumplido (2026-12-09): se cerraron dos huecos de seguridad previos (ver `059_tenants_columnas_protegidas.sql`, `src/lib/config/tenant-campos-core.ts`, `src/lib/whatsapp-turnos.ts`, `src/lib/auth/acceso-turno-core.ts`).

- [x] Autorización del canal privado: política sobre `realtime.messages` por tenant (migración `060`; la 059 es la protección de columnas de `tenants`). **Test de aislamiento** entre dos tenants.
- [x] Emisor en servidor: broadcast de `escuchando / transcripcion / pensando / propuesta / ejecutado / error / navegar` desde `/api/muela*`, siempre con payload redactado (modo público).
- [x] El celular emite `escuchando` al apretar el botón (no esperar al servidor).
- [x] Ruta `/pantalla` (layout propio, fullscreen): suscripción + reconexión, onda, transcripción en vivo, lista del día (componente propio, NO `AgendaView`: tiene 3000+ líneas con edición/offline y la TV no necesita leer la base) que salta al día y resalta el turno, check de éxito, tarjeta de propuesta.
- [x] TTS en la TV (`speechSynthesis`), botón "Activar sonido" inicial, `Wake Lock`.
- [ ] Probar en la TV real / Chromecast / mini PC en kiosco (pendiente, manual).
- **Estado (2026-12-09):** construido y probado con mocks/render de servidor (516 tests; `next build` ver nota abajo). **No probado contra Supabase Realtime real ni en una TV.** Qué se hizo:
  - Migración **060**: función `public.muela_emitir` (solo `service_role` → `realtime.send(private => true)`; topic validado `muela:{uuid}`) + política de SELECT en `realtime.messages` por consultorio. No hay política de INSERT: ningún navegador puede inventar eventos. Probada en un Postgres temporal con un esquema `realtime` simulado (permisos y aislamiento).
  - **~~Paso manual: desactivar "Allow public access"~~ — NO HACERLO.** El resto del panel usa 9 canales públicos (`postgres_changes`) y se rompería. Verificado el 2026-12-09 con una prueba real (suscriptor anónimo en un canal público con el mismo nombre + control): el evento privado NO le llega. Además, la TV debe haberse conectado al menos una vez para que existan las particiones de `realtime.messages` del día (si no, la emisión falla y se ignora; es best-effort).
  - Servidor: `pantalla.ts` (emisión best-effort con timeout 2 s, `seq` creciente), enganchado en `procesarComando` y en los botones Confirmar/Cancelar; `POST /api/muela/evento` para que el celular avise "escuchando"/"cancelado".
  - Privacidad (`pantalla-core.ts`): pacientes **abreviados** en las listas ("Juan C."), completo solo el turno recién agendado/movido; la ficha resumida del paciente SÍ se muestra en la TV (función esencial, decisión del 2026-12-10; la TV está dentro del consultorio): por el canal viaja solo el id y la TV la pide a /api/muela/ficha (sin datos de contacto ni notas); fuera de ese evento no viajan ids; transcripción con números largos y emails tapados. La transcripción SÍ se muestra (es lo que el personal le dijo a Muela, parte de la demo).
  - TV: `/pantalla` (sesión + add-on), `PantallaMuela` con reconexión (vigía cada 15 s), reposo con reloj, onda, pensando, respuesta, agenda con resaltado, propuesta, check de éxito, voz con "Activar sonido", Wake Lock y pantalla completa.
  - Pendiente de mejora: si la TV y el celular hablan a la vez se oye doble; por ahora se silencia la voz en el celular (botón del panel). Idea: presencia de la TV para que el celular se calle solo.
- **Gate:** con la TV abierta, una orden desde el celular se refleja en < 1 s en cada etapa; la TV no muestra teléfono/DNI/notas; un segundo tenant no recibe nada.

## Fase 5 — Endurecimiento y lanzamiento

- [x] **Tope diario por consultorio + alerta de uso.** `tenants.muela_tope_diario` (migración **061**, NULL = 500, lo fija solo el superadmin; el trigger 059 impide que un admin se lo suba — probado). El consultorio recibe una alerta en su Centro de Alertas al **80 %** (amarilla) y al **100 %** (roja), una vez cada una por día (por igualdad exacta del contador, sin tabla extra). Límite por minuto sigue en 20/usuario.
- [x] **Panel de uso** en Configuración → Muela (admin): hoy vs tope con barra, 7/30 días, voz vs texto, resultados (resueltos/preguntas/rechazos/errores), latencia típica y p95, tokens, gráfico de 14 días (`uso-core.ts`, `getUsoMuela`). El costo en plata no se calcula: depende del modelo (Fase 6).
- [x] **Superadmin:** botón Muela por consultorio (badge si está activo) → modal para activar el add-on y fijar el tope, con el uso de hoy/30 días (`actualizarMuelaTenant`, `getUsoMuelaTenant`; service_role; validación pura en `config-core.ts`).
- [x] **Retención** (`retencion.ts`, enganchada al cron `diario`, NO se agregó un cron nuevo por el límite del plan de Vercel): a los 90 días se borra transcripción/herramientas/error de `muela_log` dejando las métricas; a los 395 días (~13 meses) se borra la fila; las propuestas pendientes vencidas pasan a EXPIRADA; `muela_acciones` no se purga (auditoría). El SQL equivalente se probó en un Postgres temporal.
- [x] **Privacidad:** sección "3 bis" en `/privacidad` (qué se procesa, audio no guardado, retención, control humano, pantalla). ⚠ Afirma que se usan "exclusivamente planes de API de pago cuyas condiciones excluyen el entrenamiento": **verificar contra el contrato del proveedor elegido en Fase 6 antes de lanzar**; el texto previo de la página nombra OpenAI/Google y "Zero Data Retention" (no lo toqué).
- [ ] Tools adicionales (por demanda): resumen de cobros del día, recordatorio manual. No se hicieron: se deciden con lo que muestre el piloto.
- [ ] Dossier/propuesta comercial con Muela. No se hizo.
- [x] **Piloto simulado** (2026-12-09): 85 escenarios contra la lógica real con un consultorio en memoria; encontró y corrigió 2 defectos (inyección por nombre de paciente en el prompt; "sí" alucinado → doble llave). Ver `2026-12-09-muela-piloto-informe.md` (incluye la checklist del piloto REAL con celular, TV y modelo).
- **Gate:** semana de piloto sin escrituras erróneas ni fugas; costo por comando dentro del tope.

---

## Fase 5b — Memoria de conversación (2026-12-09)

Problema que resuelve (principal limitación hallada en el piloto simulado): tras una pregunta de Muela ("¿cuál Juan Pablo?", "¿para qué tratamiento?") había que repetir el pedido ENTERO; la respuesta corta ("el Caserli", "una limpieza") no se entendía.

- [x] **El servidor recuerda el pedido a medias** (migración **062**, tabla `muela_conversacion`, una fila por usuario, vive 3 minutos, RLS: cada usuario solo la suya; se purga a diario en el cron `diario`). Guarda **solo lo que dijo el usuario** y los nombres que Muela le ofreció. No depende del modelo: anda igual con el motor simulado y con el real.
- [x] **El servidor pregunta lo que falta** (`faltanteDe`/`preguntaFaltante`): paciente → día/hora → tratamiento, y los casos de varios turnos ("¿a qué hora es el que querés cancelar?"). El motor solo extrae lo que entendió y manda el pedido parcial; el simulado ya lo hace así.
- [x] **Completa con la respuesta corta** (`completarBorrador`): "el Caserli", "el segundo", "una limpieza", "con la doctora Pérez", "el lunes", "a las 10", "el de las 15", "el del viernes a las 15", un nombre nuevo si no era ninguna de las opciones. Si la respuesta sigue siendo ambigua, vuelve a preguntar; si no se entiende, repite la pregunta sin inventar.
- [x] **Si el modelo responde con la misma herramienta y solo el dato nuevo, se mezcla** con lo recordado; si cambió de paciente es otro pedido (no hereda día ni hora).
- [x] **Se cierra** con "no/olvidalo", con un pedido nuevo, al vencer, o al completarse. Un "sí" suelto mientras falta un dato no confirma nada: vuelve a preguntar.
- [x] **Seguridad:** completar un pedido NUNCA ejecuta (termina en propuesta + confirmación); una orden destructiva dicha como "respuesta" se rechaza y no se usa como dato (`seguridad-core.ts`, también en el servidor); las frases de más de 12 palabras no cuentan como respuesta; **al modelo solo le llega una frase fija** ("agendar un turno; falta el tratamiento"), nunca nombres ni datos; la conversación es por usuario y por consultorio.
- [x] **Panel del celular:** las opciones que ofrece Muela son botones que se tocan.
- [x] **Piloto:** 33 escenarios nuevos (118 en total) y **10 de 10 sabotajes detectados** (TTL, abuso como respuesta, frase larga, herencia de otro paciente, no limpiar, datos en el prompt, "sí" suelto, ejecución directa, no preguntar lo que falta, ficha en el borrador).
- Nota para la Fase 6: el motor real **debe devolver siempre `transcripcion`** (también cuando responde en texto) y **llamar a la herramienta con lo que sí entendió** aunque falten datos; el servidor pregunta el resto. El prompt ya incluye el "PEDIDO EN CURSO" con la frase fija.

---

## Fase 6 — Enchufar el motor real y pruebas reales (en casa)

Requisito: todo lo anterior construido y probado con el motor simulado.

- [ ] Conseguir key válida de Gemini (con billing para uso real; gratis solo con datos ficticios). La `GEMINI_API_KEY` actual de `.env.local` está rechazada por Google: revisar también el OCR.
- [ ] Elegir modelo: `gemini-2.5-flash` está en retiro; listar modelos de la key y probar los Flash vigentes con audio + function calling.
- [ ] `src/lib/muela/motor-gemini.ts` (implementa `MotorMuela`); reusar las declaraciones de `scratch/muela-spike/spike.mjs` (ya validado en sintaxis, no ejecutado) **actualizándolas**: agregar `fecha_actual` a `reprogramar_turno` y la herramienta `responder_propuesta`; el prompt real sale de `construirSystemPrompt` (incluye la propuesta pendiente).
- [ ] Correr el spike: sintético y, sobre todo, **30 frases grabadas con celular** (`audio-real/`).
- [ ] Ajustar prompt/tools según fallos; medir latencia, tokens y costo por comando.
- [ ] Pruebas reales de punta a punta en casa: celular + TV.
- **Gate:** ≥ 90 % correctas, p50 ≤ 3 s, cero escrituras sin confirmación. Si falla: STT aparte (Whisper/Groq) + LLM de texto detrás de la misma interfaz `MotorMuela`.

## Riesgos y mitigación

| Riesgo | Mitigación |
|---|---|
| Mala comprensión de nombres/fechas | Fase 0 mide; confirmación obligatoria en escrituras; el servidor revalida |
| Fuga de datos a la TV | Redacción en servidor + canal privado + test de aislamiento |
| Fuga de datos al proveedor de IA | Key con billing (no tier gratis), sin guardar audio, mención en privacidad |
| Costo descontrolado | Rate limit + tope diario por tenant + `muela_log` con tokens |
| iOS limita micrófono/audio | Probar PWA en iPhone en Fase 2 y 4; fallback a escribir el comando |
| Falso éxito por RLS | `.select()` en todo write; mensaje "Listo" solo tras verificar |
| Inyección vía notas/nombres | Resultados de tools = datos; sin tools destructivas; confirmación humana |
