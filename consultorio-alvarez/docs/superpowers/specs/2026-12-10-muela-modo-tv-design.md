# Muela — Modo TV (pantalla vinculada por QR)

Fecha: 2026-12-10. Estado: diseño para revisión. Contexto: [handoff de Muela](../plans/2026-12-10-muela-HANDOFF.md) y [spec de Muela](2026-12-09-muela-asistente-voz-design.md).

## Intención y por qué

La pantalla espejo de Muela (`/pantalla`) es una página de la app (Next + React + Tailwind v4). El dueño la abrió en la tele del consultorio y se vio rota: el navegador integrado de las smart TV (Samsung Tizen, LG webOS, ~2017 en adelante, motores equivalentes a Chrome 53–108) no entiende el CSS moderno de la app (`@layer`, `color-mix()` usado 1.287 veces, `@property`, `:is()`/`:where()`; Tailwind v4 exige Chrome 111+) y, casi seguro, tampoco el JavaScript que genera Next/React. Además el login de la plataforma obliga a escribir email y contraseña con el control remoto.

Se quiere un **modo TV** que: (1) se vea bien en cualquier navegador de tele; (2) se vincule al consultorio escaneando un **QR** con el celular, sin escribir nada en la tele; (3) muestre todo lo que hoy muestra `/pantalla`, incluida la ficha resumida del paciente con historia y odontograma (función esencial de Muela, decidido el 2026-12-10).

## Objetivos

1. Página pública `/tv` hecha con HTML, CSS y un script propios, **sin Tailwind, React ni Supabase JS**, que funcione en navegadores de tele con motor equivalente a **Chrome 51+ / WebKit 2017+** (JavaScript ES2015, `XMLHttpRequest`, CSS sin `gap` en flex, `clamp()`, `color-mix()`, `@layer`, `:is()`, `:where()`, `aspect-ratio`).
2. **Vinculación por QR**: la tele muestra un QR y un código; el celular (ya con sesión de un administrador) lo escanea y confirma; la tele queda vinculada sin escribir nada.
3. Mismas escenas que `/pantalla`: reposo (reloj, fecha, logo), escuchando, pensando (con transcripción), respuesta/pregunta/error (con opciones), agenda del día, ocupación, propuesta pendiente, ejecutado (check + agenda con el turno nuevo resaltado) y **ficha del paciente** (nombre, edad, N° de historia, turnos, historia reciente, odontograma de solo lectura).
4. **Varias pantallas por consultorio**, cada una con nombre ("Sala 1"), listadas en Configuración → Muela con última conexión y botón **Desvincular** (revocación inmediata en el próximo ciclo de consulta, ≤ 20 s).
5. Un **pase robado o copiado** de una tele tiene alcance mínimo: solo lee los eventos de su consultorio y solo puede pedir la ficha de un paciente que Muela abrió en los últimos 5 minutos.

## No objetivos

- No reemplaza ni modifica `/pantalla` (sigue funcionando para Chromecast, Fire TV, mini PC y TVs modernas).
- La tele no tiene micrófono ni manda comandos: solo muestra. El micrófono sigue en el celular.
- Sin lectura en voz alta en el modo TV en esta versión (el `speechSynthesis` de las TV es poco confiable y pide un clic previo).
- Sin organización de Google ni Workspace, sin interruptor por consultorio para la ficha (decisión cerrada).
- Sin modo offline: sin conexión se muestra "Reconectando…".
- No se toca el login de la plataforma (no se agrega "volver a donde estabas").

## Anti-objetivos (aunque "funcione", sería un fracaso)

- Que la tele obtenga una sesión de Supabase o acceso a cualquier API general de la app.
- Que alguien pueda vincular una pantalla ajena al consultorio de otra persona (phishing del QR) sin darse cuenta.
- Que el pase permita recorrer pacientes o leer datos de contacto, notas o importes.
- Que quede un navegador de tele roto sin explicación: si el navegador es demasiado viejo, debe decirlo en pantalla.

## Restricciones

- Next 16 (leer `node_modules/next/dist/docs/` antes de tocar route handlers; este Next tiene cambios). Producción en Vercel **Pro** (`mazasebastians-projects/dental-ia`).
- `src/proxy.ts` corre en todo lo que no sea `/api`, `_next/static`, `_next/image`, `favicon.ico`: agrega una CSP con nonce (`script-src 'self' 'nonce-…' 'strict-dynamic'`, `style-src 'unsafe-inline'`, `connect-src 'self' https: wss:`) y reenvía el nonce en el header de request `x-nonce`. `/api/*` queda fuera del proxy (también de su defensa CSRF): por eso los endpoints de la tele **no usan cookies**, solo `Authorization: Bearer`.
- La base de datos se migra a mano (el dueño aplica el SQL en Supabase). Migraciones idempotentes con su `_rollback.sql`, probadas en un Postgres temporal con los roles reales (`authenticated`/`anon`/`service_role`), como 058–062.
- Reglas de seguridad ya vigentes: una función con `service_role` que recibe solo un id no se exporta desde un archivo `'use server'` sin guard; toda acción con `.select()` para detectar falso éxito; nunca poner datos de terceros en el prompt (no aplica acá, pero no se rompe).
- Estilo de la plataforma: español rioplatense (es-AR), textos de UI en voseo.

## Enfoques considerados

| | Enfoque | Resultado |
|---|---|---|
| **A** | Página pública `/tv` independiente (HTML + CSS + JS propios), vinculación por QR, eventos por consulta larga al servidor. | **Elegido** por el dueño (2026-12-10). |
| B | Adaptar `/pantalla` a navegadores viejos (polyfills de CSS/JS sobre Next/React/Tailwind). | Descartado: sin garantía de funcionar, riesgo de romper la compilación de toda la app. |
| C | Solo agregar QR de login a `/pantalla`. | Descartado: la tele vieja sigue sin poder mostrar la página. |

Dentro de A se descartó usar Supabase Realtime desde la tele: haría falta un JWT para el canal privado (hoy la política de `realtime.messages` se apoya en un usuario autenticado del consultorio) y tocar SQL de seguridad crítica; además el cliente de Supabase es JavaScript moderno. Se eligió **consulta larga (long-poll) a nuestro propio servidor** sobre una tabla de eventos.

## Diseño

### Flujo de vinculación

1. La tele abre `https://<dominio>/tv`. Sin pase guardado en `localStorage`, el script pide `POST /api/tv/vinculo`. El servidor devuelve `{ codigo, secreto, expiraEn, urlVincular, qrSvg }`: un código de **8 caracteres** (alfabeto sin ambiguos: sin `0 O 1 I L`, ~31 símbolos), un `secreto` aleatorio de 128 bits que solo conoce esa tele, el QR ya dibujado como SVG (generado en el servidor con la librería `qrcode`, corrección de errores M, zona de silencio y fondo blanco) y la URL `https://<mismo host>/muela/vincular?c=<codigo>`.
2. La pantalla muestra "Vinculá esta pantalla": el QR sobre fondo blanco, el código en grande ("ABCD EFGH") y tres pasos ("Abrí Muela en tu celular · Escaneá el código · Confirmá"). Consulta `POST /api/tv/vinculo/estado` con el secreto cada 2 s.
3. En el celular, el QR abre `/muela/vincular?c=…` (página normal de la app, bajo el layout de admin, por lo tanto exige sesión). Muestra el código, un campo "Nombre de la pantalla" (por defecto "Pantalla") y el aviso **"Solo vinculá pantallas que tengas frente a vos. Confirmá que el código coincide con el de la tele."** Al confirmar llama a la acción `vincularPantallaTV(codigo, nombre)`.
4. La acción exige: sesión, rol administrador (o superadmin) **con consultorio en su sesión** (`actor.tenantId`; se usa `requireAdmin`), `tenants.addon_muela` activo, código existente, pendiente y no vencido. Marca el vínculo como aprobado para ese consultorio y **solo ese**: no hay selección explícita de consultorio. Un superadmin de plataforma sin consultorio en su sesión no puede vincular (error claro: "Entrá al consultorio para vincular una pantalla"); uno con consultorio vincula a ese.
5. En la siguiente consulta de la tele (≤ 2 s), el servidor genera el **pase** (32 bytes aleatorios en base64url), guarda solo su hash (SHA-256), crea el dispositivo y se lo entrega **una única vez** a quien presenta el `secreto`, junto con los datos del consultorio (nombre, logo, color). El celular nunca ve el pase. La tele lo guarda en `localStorage` y pasa a la pantalla de uso.
6. Respaldo sin cámara: Configuración → Muela → "Pantallas" permite escribir el código a mano (misma acción).
7. Si el código vence (10 min) sin vincular, la tele pide uno nuevo sola. Si el pase se revoca, la tele recibe 401 `revocado`, borra el pase y vuelve a la pantalla de vinculación.
8. **Host:** el QR, el pase y todos los `/api/tv/*` usan **el mismo host con el que se abrió `/tv`** (no hay un dominio canónico: la app sirve varios dominios de consultorio y las cookies de sesión son por host; `/api/tv/*` funciona en cualquiera de ellos y el pase vive en el `localStorage` de ese origen). Para que el host de la tele coincida con el de la sesión del administrador, Configuración → Muela → "Pantallas de la sala" muestra **la dirección exacta para escribir en la tele** (`<host de tu sesión>/tv`). Si aun así el celular no tiene sesión en ese host, el respaldo es abrir Configuración → Muela en el host donde sí la tiene y escribir el código a mano.
9. Si el celular no tiene sesión al abrir `/muela/vincular`, la app lo manda al login y, tras iniciar sesión, aterriza en `/admin` (el login no tiene "volver"): hay que escanear de nuevo. Se acepta (decisión del diseño; el escenario común es un administrador que ya tiene la sesión abierta).

### Datos (migración 063)

Todas con RLS activada y **sin políticas** para `anon`/`authenticated` (solo `service_role`); el código de servidor usa el cliente admin con guards explícitos.

- `muela_tv_vinculos`: `id`, `codigo` (único), `secreto_hash`, `ip_hash`, `estado` (`pendiente`/`aprobado`/`usado`), `tenant_id` null, `nombre` null, `aprobado_por` null, `creado_at`, `expira_at` (creado + 10 min).
- `muela_tv_dispositivos`: `id`, `tenant_id`, `nombre`, `token_hash` (único), `creado_por`, `created_at`, `ultimo_visto`, `revocado_at` null.
- `muela_tv_eventos`: `seq` (bigint identidad), `tenant_id`, `payload` (jsonb, el mismo evento saneado que viaja hoy a `/pantalla`, incluido `pacienteId` en el evento de ficha), `created_at`. Índice `(tenant_id, seq)`.

Retención: eventos y vínculos vencidos/usados se borran en el cron `diario` existente (junto a la retención de `muela_log`, sin crear un cron nuevo) y, de forma oportunista, al crear un vínculo.

### Eventos hacia la tele

`emitirPantalla` (`src/lib/muela/pantalla.ts`) sigue emitiendo por Realtime a `/pantalla` **y además** inserta el mismo evento en `muela_tv_eventos`, en paralelo (`Promise.allSettled`) y con la misma tolerancia a fallas: si una vía falla, el comando sigue. No cambia el contenido de los eventos ni su saneamiento (nombres abreviados, transcripción redactada).

`POST /api/tv/eventos` (header `Authorization: Bearer <pase>`, cuerpo `{ desde }`): valida el pase (hash en `muela_tv_dispositivos`, no revocado, consultorio con add-on activo) y responde con los eventos de **su** consultorio con `seq > desde`. Si no hay, **espera hasta ~20 s** revisando la tabla cada ~1 s y responde apenas aparece uno. Sin `desde` (primer arranque) devuelve el `seq` actual sin reproducir historia. Cada respuesta incluye `v` (versión del despliegue) y los datos del consultorio. Actualiza `ultimo_visto` a lo sumo una vez por minuto. Errores: 401 `{revocado:true}`, 403 `{sinAddon:true}`. `maxDuration` 30 s.

Si `v` cambia respecto del script cargado y la tele está en reposo, la página se recarga sola: así las teles reciben las actualizaciones sin tocarlas.

### Ficha del paciente

`POST /api/tv/ficha` (Bearer, cuerpo `{ id }`): además de validar el pase, **solo responde si en `muela_tv_eventos` de ese consultorio hay un evento `paciente` con ese `pacienteId` de los últimos 5 minutos**. Lee con el cliente admin, siempre filtrando por `tenant_id` del pase y `paciente_id`: `pacientes` solo con las columnas permitidas, más `turnos`, `historial_clinico` y `odontograma_piezas`. Pasa todo por `armarFichaTV` (`src/lib/muela/ficha-tv-core.ts`, ya existente y testeado): nunca sale DNI, teléfono, email, dirección, obra social, notas ni importes. Como el id solo aparece en un evento si el usuario que dio la orden pudo abrir esa ficha (los permisos por rol ya se aplican al procesar el comando), la tele no amplía lo que cada persona puede ver. Pierde la restricción por rol de la ficha del panel a propósito: es la pantalla del consultorio.

### Página de la tele (`/tv`)

- `src/app/tv/route.ts` (route handler, **no** una página de React) devuelve un HTML mínimo: `<meta viewport>`, `<link>` a `/tv/tv.css?v=<versión>`, un contenedor y `<script nonce="…" src="/tv/tv.js?v=<versión>">`. El nonce sale del header `x-nonce` que reenvía `proxy.ts`. Inyecta además una configuración en JSON (`window.MUELA_TV`): lista de estados del odontograma y cuadrantes por dentición, tomados de `ESTADOS_ODONTOGRAMA` y `cuadrantesPorTipo` (fuente única; no se duplican en el script).
- Un pequeño bloque inline en ES5 (con nonce) detecta si el navegador no puede ejecutar ES2015 (por ejemplo sin `Promise`/`Symbol`) y muestra "Este navegador es demasiado viejo para Muela. Probá con otro dispositivo". Un `<noscript>` equivalente.
- `public/tv/tv.js`: JavaScript **escrito a mano en ES2015**, sin dependencias y sin paso de compilación. Expone funciones puras (reductor de estado, formateo, funciones que devuelven HTML como texto) y una capa fina que toca el DOM y la red. Todo texto dinámico se escapa. Reintentos con espera creciente ante errores de red (indicador "Reconectando…"). Reloj en hora de Argentina calculada a mano (UTC−3, sin `Intl`).
- `public/tv/tv.css`: CSS a mano, compatible con Chrome 51: flex con márgenes (sin `gap`), `rem` con el tamaño raíz fijado por script a 1 % del ancho de pantalla (así todo escala en cualquier resolución), variables CSS solo para el color del consultorio con color de respaldo, animaciones con `@keyframes`, odontograma en SVG en línea.
- Reglas del reductor y los tiempos (`DURACION_MS`, `DURACION_FICHA_MS`) iguales a `pantalla-estado-core.ts`.

### Administración (celular y PC)

- Nueva acción de servidor `src/lib/actions/muela-tv.ts` (con guard de administrador): `listarPantallasTV()`, `vincularPantallaTV(codigo, nombre)`, `desvincularPantallaTV(id)` (marca `revocado_at`; con `.select()` para detectar falso éxito).
- Configuración → pestaña **Muela** (ya existe): tarjeta "Pantallas de la sala" con la lista (nombre, "visto hace X"), campo de código + nombre para vincular a mano y botón **Desvincular**.
- Página `/muela/vincular` descripta arriba.

### Seguridad

- Pase de 256 bits, guardado solo como hash; sin vencimiento (la tele corre 24/7) pero **revocable**; `ultimo_visto` visible para detectar una pantalla desconocida.
- Código de 8 caracteres de ~31 símbolos (~8,5·10¹¹ combinaciones), vence a los 10 min, de un solo uso; limitar a 10 vínculos por hora por `ip_hash` y rechazar con 429 si hay más de 200 vínculos pendientes en 10 min (frena inundación de la tabla).
- Quien vincula debe ser administrador y confirmar viendo el código; el texto advierte "solo pantallas que tengas frente a vos".
- Los endpoints `/api/tv/*` no leen cookies ni sesión de la app y el pase no sirve en ningún otro endpoint de la plataforma.
- Todo HTML dinámico en la tele se escapa; la CSP de `proxy.ts` sigue aplicando (el script lleva nonce).
- La ficha en la tele queda acotada por la ventana de 5 minutos y por consultorio, y los datos de contacto nunca salen (tests).

### Pruebas

- **Funciones puras de `tv.js`** probadas en Node con vitest (el archivo exporta con `module.exports` cuando existe): reductor de estado idéntico al de `pantalla-estado-core.ts` ejecutando **los mismos casos contra ambas implementaciones** (paridad), funciones que arman el HTML de cada escena (con escape de HTML malicioso, sin botones ni campos) y formateo de fechas.
- **Guardia de sintaxis**: un test recorre el árbol sintáctico de `tv.js` con `typescript` y falla si aparece sintaxis posterior a ES2015 (`?.`, `??`, `async/await`, `**`, spread de objetos, campos de clase, etc.). Otro test falla si `tv.css` usa `gap`, `clamp(`, `color-mix(`, `@layer`, `@property`, `:is(`, `:where(`, `aspect-ratio` o `inset:`.
- **Servidor**, con mocks como `orquestador.test.ts`: ciclo completo de vinculación (crear, aprobar, entrega única del pase, expiración, reutilización rechazada), validación de pase (revocado, consultorio sin add-on, pase de otro consultorio no ve eventos ajenos), límites de ritmo, long-poll (devuelve apenas hay evento y corta a los ~20 s), ventana de 5 minutos de la ficha, y que la ficha nunca contenga datos de contacto.
- **Migración 063** probada en un Postgres temporal con roles reales (RLS sin políticas: `anon` y `authenticated` no leen nada), más su rollback.
- **Prueba real**: el dueño la abre en la tele real; mientras no se sepa el motor exacto del navegador de la tele, la base es ES2015 + `XMLHttpRequest`.

### Despliegue

1. El dueño aplica la migración 063 en Supabase.
2. Primera prueba en la tele con el **preview de la rama** (los previews de este proyecto son públicos, sin protección de Vercel: verificado el 2026-12-10). Ojo: la orden por voz hay que darla **desde el celular abierto en ese mismo preview**, porque el código que escribe en `muela_tv_eventos` no está en producción hasta el merge (la base es la misma, así que la tele del preview ve los eventos que genere cualquier despliegue que ya tenga el código). Después, merge a `main`.
3. En la tele: abrir `https://<dominio>/tv`, escanear, confirmar.

## Decisiones del diseño que son mías (para que las revises)

- Pantalla pública en HTML/CSS/JS propios, sin compilación: el script se mantiene a mano y se vigila con tests de paridad y de sintaxis, en vez de sumar una herramienta de compilación.
- `localStorage` para el pase; sin cookies.
- Alfabeto, longitud y vencimiento del código; límites de ritmo; retención de 1 día; ventana de 5 minutos para la ficha; consulta larga de ~20 s.
- Sin voz en la tele (esta versión) y sin "volver a donde estabas" tras el login.
- Solo administradores vinculan pantallas, y solo al consultorio de su sesión.
- Sin dominio canónico: todo usa el host con que se abrió `/tv`; Configuración muestra la dirección exacta para la tele y permite cargar el código a mano.
- Dependencia nueva: `qrcode` (solo en el servidor).
- Ruta de aprobación `/muela/vincular`; ruta pública `/tv`.

## Lo que se deja al constructor

Estructura exacta de archivos y nombres de funciones, intervalos finos de consulta y reintento, detalle del bucle de la consulta larga, tamaño y estilo exacto del QR y de la pantalla de vinculación (siguiendo la marca del consultorio: logo, color y fuente del sistema), textos de error, y diseño visual detallado de cada escena en CSS simple (la referencia es `PantallaMuela.tsx` y `FichaPacienteTV.tsx`).
