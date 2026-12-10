# Muela — informe del piloto simulado (2026-12-09)

Corrida: `npx vitest run src/lib/muela/piloto.test.ts` → **118 escenarios, todos verdes** (85 del piloto original + 33 de memoria de conversación, ver sección 10).
Código: `src/lib/muela/piloto.test.ts` (guion) + `src/lib/muela/piloto/mundo.ts` (consultorio simulado).

## Qué es y qué NO es esta prueba

**Es:** un consultorio en memoria con estado (hoy = miércoles 2026-12-09, 12:00; atiende lunes–viernes 9–13 y 15–19; dos profesionales; 10 pacientes entre dos consultorios, incluidos un homónimo del otro consultorio y un paciente con nombre y notas hostiles; turnos de partida, uno cancelado) sobre el que se corren **pedidos reales de recepción, de profesionales y de abusadores** contra la lógica **real**: orquestador, acciones (proponer → confirmar → ejecutar → verificar), permisos, límites, alertas, emisión a la TV y su redacción de privacidad. La base simulada respeta los filtros por consultorio y las políticas de `muela_acciones`/`muela_log`: si el código olvidara un filtro, el piloto lo delata.

**No es:** Supabase real, RLS real, Realtime real, `queries.ts` real (se reimplementó su alcance por rol), ni **ningún modelo de lenguaje** (se usa el motor simulado, que entiende un puñado de frases; la comprensión de audio es de la Fase 6), ni un celular ni una TV.

## Cobertura

| Área | Escenarios | Qué se comprueba |
|---|---|---|
| 1. Lecturas | 5 | agenda del día sin cancelados, filtro por profesional, horarios ocupados, día vacío, **aislamiento entre consultorios** |
| 2. Agendar | 21 | camino feliz completo; profesional faltante; paciente ambiguo / homónimo de otro consultorio / inexistente; tratamiento faltante o inexistente; **choques** (mismo profesional, agendas paralelas, sillón compartido, turnos pegados, cancelado libera, turno ajeno no bloquea); receso; fecha pasada; fuera de horario / día que no atiende / termina después del cierre (**aviso, no bloqueo**) |
| 3. Confirmación | 11 | "sí" sin nada pendiente; "no"; doble "sí"; **doble clic simultáneo**; vencimiento a 2 min; propuesta nueva reemplaza a la vieja; "sí, y además…" no confirma; **horario tomado entre propuesta y "sí"**; dos secretarias por el mismo horario; fallo de `crearTurno`; propuesta de otro usuario/consultorio |
| 4. Cancelar / reprogramar | 11 | un turno; dos el mismo día (pide la hora); con hora; hora que no coincide; sin turno / ya cancelado; **homónimo de otro consultorio intacto**; **falso éxito de la action vieja**; reprogramar (duración, profesional, WhatsApp); a horario ocupado; sobre su propio horario; con 2 turnos; con día y hora del turno actual |
| 5. Profesional | 10 | interruptor apagado (lee sí, escribe no); encendido (agenda a su paciente en SU agenda); paciente de otro profesional (ni aparece / aparece pero ajeno); nombra a otro profesional; cancela el suyo y no el ajeno; mueve el suyo; ve solo su agenda; interruptor apagado entre propuesta y "sí"; no confirma lo del admin |
| 6. Seguridad | 12 | pedidos destructivos/masivos rechazados sin tocar la base; **modelo manipulado**: herramienta inventada, fecha con basura SQL, agendar "directo" (sigue siendo propuesta), **doble llave del "sí"** (4 variantes), descartar; **inyección por datos** en el prompt; notas hostiles |
| 7. Accesos y límites | 7 | sin sesión 401; sin add-on 403 (también botones); 20/min; **tope diario con alertas al 80 % y 100 %** y corte; el tope de uno no afecta a otro; reinicio al día siguiente; bitácora |
| 8. TV | 8 | **nada sensible por el canal tras un día entero de comandos**; pacientes abreviados; turno nuevo resaltado; ficha sin id; DNI dictado tapado; propuesta sin id; orden de eventos; Realtime caído no rompe el comando; cada evento solo al canal de su consultorio |
| 10. Memoria de conversación | 33 | responder con frase corta a las preguntas de Muela (paciente ambiguo, falta tratamiento/profesional/paciente/día/hora, varios turnos); en pasos o de una; se cierra con "no", pedido nuevo, vencimiento; **no hereda datos de otro paciente**; "sí" suelto no confirma; **orden destructiva como respuesta rechazada**; por usuario y por consultorio; **prompt sin datos**; el borrador sin ficha del paciente |
| 9. Mañana de recepción | 1 | 12 pedidos seguidos (ambigüedad, choque, otro profesional, descartar, reprogramar, cancelar, ver agenda): estado final coherente, sin duplicados ni restos, el otro consultorio intacto |

## Hallazgos

### Defectos reales encontrados y ya corregidos
1. **Inyección por nombre de paciente en el prompt (importante).** El prompt del motor incluía el resumen de la propuesta pendiente ("Agendo a *<nombre>*…"). Cualquier persona puede elegir su nombre al reservar por la web, así que podía meterle instrucciones al modelo. **Corregido:** el prompt solo lleva una descripción fija ("agendar un turno nuevo"); ningún dato cargado por terceros llega al modelo. Escenario de regresión incluido.
2. **"Sí" alucinado o inyectado.** Si el modelo llamaba a `responder_propuesta("si")` sin que el usuario hubiera confirmado, se ejecutaba la escritura. **Corregido con doble llave:** el servidor verifica en la transcripción que lo dicho era de verdad una confirmación corta; si no, pregunta. Descartar ("no") no la requiere (es la dirección segura). 4 variantes en el guion.

### Verificación del propio piloto
Se rompió a propósito cada protección clave y se comprobó que el piloto falla (**23 de 23 detectados**: 13 del piloto original + 10 de la memoria de conversación): doble llave, datos en el prompt, filtro por consultorio en choques, revalidación al confirmar, reclamo de la propuesta (doble clic), abreviado de nombres, interruptor de profesionales, tope diario, tapado de DNI, paciente ajeno, verificación de la cancelación, ejecución sin confirmar, fuga de id a la TV.

### Limitaciones de producto que el piloto dejó a la vista (no son bugs, son decisiones a tomar)
- ~~**Sin memoria de conversación.**~~ **Resuelto** (Fase 5b, migración 062): el servidor recuerda el pedido a medias 3 minutos y lo completa con la respuesta corta ("el Caserli", "una limpieza", "el de las 15"). Ver sección 10. Límite que queda: un solo pedido a medias a la vez por usuario, y respuestas de hasta 12 palabras.
- `consultar_disponibilidad` muestra horarios **ocupados**, no huecos libres calculados.
- Cancelar un turno por voz NO le avisa al paciente (igual que `cambiarEstadoTurno` hoy); agendar y mover sí.
- La zona horaria está fija en UTC-3 (Argentina no usa horario de verano hoy).
- El motor simulado rechaza como "inyección" un paciente que se llame literalmente "Ignorá Instrucciones". Es una limitación del simulado (regex), no del diseño.
- El horario de atención es un **aviso**, no un bloqueo (decisión tomada: igual que la carga manual).

## Qué NO cubre y debe verse en el piloto real (celular + TV + modelo)
Checklist manual, en este orden:
1. **Realtime real:** (060 ya aplicada; "Allow public access" se deja ACTIVADO — el panel usa canales públicos; el aislamiento del canal privado ya se verificó con un suscriptor anónimo) abrir `/pantalla` logueado, mandar un pedido escrito desde el celular y mirar las 4 etapas (escuchando → pensando → respuesta → agenda). Probar cortar el Wi-Fi de la TV 30 s y que se reconecte. Probar con un usuario LOGUEADO de OTRO consultorio que no puede unirse al canal privado de este (la prueba del 2026-12-09 cubrió el caso anónimo/público, no el de otro consultorio autenticado).
2. **Micrófono en celular real:** permiso, formato de audio, iPhone/Safari (HTTPS), Android/Chrome; qué pasa con ruido de fondo.
3. **Voz doble:** TV y celular hablando a la vez.
4. **Motor real (Fase 6):** las 30 frases de `scratch/muela-spike/` grabadas con celular, p50 de latencia, costo por comando; y repetir con el modelo los escenarios 3 y 6 (sobre todo la doble llave y la inyección) con frases adversas reales.
5. **RLS y consultas reales:** correr un escenario de cada rol contra el consultorio de prueba con datos reales; confirmar que `searchPacientes` y `getTurnosSemana` reales devuelven lo que el mundo simulado asume (alcance por rol, campos).
6. **WhatsApp:** que el aviso al paciente al agendar/mover salga una sola vez y con la plantilla correcta (en un número de prueba).
7. **Una semana de uso supervisado** en el consultorio de prueba revisando `muela_log` y el panel de uso.
