# Curadent — cierre del setup de Google Ads (2026-12-03)

Todo lo de código está listo (modal de promo, evento `solicitud_promo`, atribución gclid/UTM en `promo_leads`).
Lo que queda vive en GTM y en Google Ads. Zona: Moreno, Buenos Aires.

Cuentas: GTM-N3RWWXPN · Google Ads AW-18558363199 (sesión de Chrome = cuenta de Curadent).

## Paso 1 — GTM: activador de la promo (5 min)

1. Abrir tagmanager.google.com directo (filtro Cuentas = Todas) → contenedor GTM-N3RWWXPN.
2. Activadores → Nuevo → tipo **Evento personalizado** → nombre de evento `solicitud_promo` (exacto, minúsculas) → "Todos los eventos personalizados". Nombre: `Evento - solicitud_promo`.
3. Etiquetas → `Ads - Solicitud de Promo` → Activación → elegir `Evento - solicitud_promo`. Guardar.
4. **Vista previa** (Preview) con https://curadent.com.ar → completar el modal con un dato de prueba → en el panel debe aparecer el evento `solicitud_promo` y la etiqueta "Fired".
5. Enviar → Publicar (versión "Activador solicitud_promo").

Nota: el aviso de cookies bloquea ads hasta que se acepte. Para la prueba, tocar **Aceptar**.

## Paso 2 — Verificar en Google Ads (24–48 h)

Metas → Conversiones: "Solicitud de Promo" debe pasar de "Sin actividad reciente" a "Registrando conversiones". Hacer 1 lead de prueba antes de lanzar y borrarlo de `promo_leads`.

## Paso 3 — Ajustes de cuenta antes de crear campañas

- Conversiones: dejar como **principales** Reserva de Turno, Solicitud de Promo y Clic Whatsapp. "Clic en llamar" queda secundaria.
- Facturación: método de pago cargado (saldo/tarjeta) y alerta de saldo bajo.
- Ubicación: radio de 10 km alrededor del consultorio (cubre Moreno, Paso del Rey, Francisco Álvarez, La Reja, Trujui; ampliar a 12 km sólo si el CPC y el volumen lo piden). Opción "Presencia" (personas en la ubicación), no "Presencia o interés".
- Red: sólo Búsqueda. Desmarcar "Red de Display" y "Socios de búsqueda".
- Programación de anuncios: horarios de atención + WhatsApp (el bot responde 24 h, se puede dejar todo el día).

## Campaña A — Marca (protección del nombre)

- Tipo: Búsqueda · Objetivo: Clientes potenciales · Estrategia: **Maximizar clics** con CPC máx. bajo (la marca es barata).
- Presupuesto: ARS 1.000/día (la marca gasta poco; es un tope).
- Palabras clave (concordancia de frase y exacta):
  `"curadent"`, `[curadent]`, `"curadent odontología"`, `"curadent [zona]"`, `"curadent turnos"`, `"clinica curadent"`
- Negativas: `empleo`, `trabajo`, `curriculum`, `gratis`, `receta`
- Anuncio responsive (RSA), URL final: https://curadent.com.ar/
  - Títulos (≤30 car.):
    1. Curadent Odontología
    2. Reservá tu turno online
    3. Tu sonrisa en buenas manos
    4. Atención personalizada
    5. Consultá por WhatsApp
    6. Turnos en el día
  - Descripciones (≤90 car.):
    1. Odontología integral en Moreno. Reservá tu turno online en minutos.
    2. Brackets, endodoncia, prótesis, blanqueamiento y más. Escribinos por WhatsApp.

## Campaña B — Promo Aranceles Navideños (hasta 31/12)

- Tipo: Búsqueda · Objetivo: Clientes potenciales · Conversión de la campaña: **Solicitud de Promo**.
- Estrategia: arrancar con **Maximizar clics** (CPC máx. fijo) las primeras 1–2 semanas; pasar a **Maximizar conversiones** con ≥15 conversiones.
- Presupuesto: ARS 3.500/día (~105.000 en 30 días). Con inversión mensual de 100.000–150.000: Marca 1.000/día + Promo 3.500/día ≈ 137.000/mes. Google puede gastar hasta el doble un día suelto; el promedio mensual respeta el tope.
- Grupos de anuncios y palabras clave (frase/exacta):
  - Prótesis: `"prótesis dental"`, `"prótesis dentales precio"`, `"dentadura postiza"`, `"prótesis removible"`, `"prótesis fija"`
  - Brackets/ortodoncia: `"brackets"`, `"ortodoncia [zona]"`, `"brackets precio"`
  - Servicios de la promo: `"endodoncia"`, `"extracción dental"`, `"blanqueamiento dental"`, `"limpieza dental"`, `"caries"`
  - Genérico: `"dentista [zona]"`, `"odontólogo [zona]"`, `"consultorio odontológico [zona]"`
- Negativas: `gratis`, `curso`, `estudiar`, `carrera`, `universidad`, `casero`, `casera`, `receta`, `dolor de muela remedio`, `wikipedia`, `pdf`, `empleo`, `trabajo`
- RSA por grupo, URL final: https://curadent.com.ar/?utm_source=google&utm_medium=cpc&utm_campaign=promo-dic-2026 (el modal sale solo en `/`, una vez por sesión).
  - Títulos (≤30 car.):
    1. 30% OFF en Prótesis Dentales
    2. Aranceles Navideños 2026
    3. Promo válida hasta el 31/12
    4. Brackets y Endodoncia
    5. Curadent Odontología
    6. Pedí tu promo por WhatsApp
    7. Dentista en Moreno
    8. Blanqueamiento y Limpieza
  - Descripciones (≤90 car.):
    1. 30% de descuento en prótesis y aranceles navideños. Solo efectivo. Hasta el 31/12.
    2. Brackets, endodoncia, caries, extracción y más. Dejá tus datos y te escribimos.
- Extensiones: sitelinks (Reservar turno, Servicios, Contacto), llamada, ubicación, texto destacado ("30% OFF prótesis", "Hasta el 31/12", "Atención personalizada"). Promoción: 30% de descuento, del 01/12 al 31/12.

## Estado al 2026-12-03 (noche): LISTO PARA SALDO

- GTM v3 publicada (activador `solicitud_promo`), probado en vista previa.
- Dos BORRADORES en Google Ads (modo experto → Campañas, estado "En curso", botón Finalizar):
  - "Marca - Curadent": 1.000/día, 6 palabras clave de marca, Maximizar clics (tope CPC 500).
  - "Promo Navideña - Curadent": 3.500/día, 16 palabras clave (frase), Maximizar clics, fin 31/12/2026, UTM promo-dic-2026.
  - Ambas: sólo Red de Búsqueda de Google, radio 10 km, Presencia, IA Max apagado.
- Campaña inteligente vieja "Consultorio en Moreno" (ARS 104/día, Apto): PAUSAR antes de cargar saldo.

### Checklist del día que haya saldo (actualizado 2026-12-03, noche)
Ya hecho: campaña vieja pausada, lead de prueba borrado, lista de exclusiones "Negativas Curadent" creada, recurso Promoción cargado (cuenta), vínculos/textos destacados/llamada cargados dentro de cada borrador (Navideña con fin 31/12/2026).
1. Cliente carga saldo (Facturación → hacer un pago). Ideal 1-2 días antes de arrancar.
2. Campañas → Finalizar cada borrador → Publicar campaña (Marca y Promo Navideña).
3. Aplicar la lista "Negativas Curadent" SÓLO a Promo Navideña (Herramientas → Biblioteca compartida → Listas de exclusiones → Aplicar a campañas).
4. Esperar revisión de Google (hasta 1 día hábil): estado "Apto" en campañas, anuncios y recursos.
5. Si el vínculo de WhatsApp (wa.me) o la llamada quedan rechazados, quitarlos o reemplazarlos.

## Paso 4 — Rutina de control (lo único que queda)

- **Diario (2 min):** saldo y gasto del día. Aviso si hay 0 impresiones.
- **Semanal:** términos de búsqueda → agregar negativas; conversiones por campaña; leads reales en la plataforma (`promo_leads`, atribución gclid/UTM) contra las conversiones de Ads.
- **31/12:** pausar Campaña B. En enero, nueva promo o campaña evergreen (implantes, ortodoncia).
- **Importante:** los valores de conversión son estimados (Reserva 10.000, Promo 5.000, WhatsApp 2.000 ARS). No tomar el ROAS de Ads como real hasta cargar ventas reales.

## Datos de Curadent para extensiones

- Dirección (centro del radio de 10 km): Av. del Libertador 148, B1744AAO Moreno, Provincia de Buenos Aires
- Teléfono (extensión de llamada): +54 9 11 3954-9639
- WhatsApp: +54 9 11 2337-9511 (link `https://wa.me/5491123379511`)

## Modelo comercial

Gestión inicial $150.000 (única vez) + 30% del presupuesto de campañas por mes. La inversión en Google la paga el cliente directo a Google (100.000–150.000/mes); el 30% va aparte (≈ 30.000–45.000/mes).
