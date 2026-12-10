// Lista blanca de columnas de `tenants` que un ADMIN del consultorio puede editar desde el panel.
//
// Por qué: `actualizarTenant(updates)` es una server action invocable desde el navegador y antes
// pasaba `updates` tal cual a un UPDATE. Un admin podía mandar { addon_muela: true } (o
// addon_google_ads, plan, custom_domain, activo…) y activarse add-ons pagos o cambiar su plan/dominio.
// Esas columnas son del superadmin / de facturación y NO están acá.
//
// Si una pantalla nueva necesita editar otra columna, se agrega ACÁ a propósito (y en el test).

export const CAMPOS_TENANT_EDITABLES = [
    // Datos del consultorio
    'nombre', 'descripcion', 'telefono', 'email_contacto', 'direccion', 'ciudad', 'provincia', 'cuit',
    // Pagos (texto informativo para el paciente)
    'datos_pago',
    // Horarios de atención
    'horarios',
    // Reservas online / agenda
    'reserva_web_elige_profesional', 'agenda_sillon_compartido',
    // Promoción de la web pública
    'promo_activa', 'promo_titulo', 'promo_descripcion', 'promo_condiciones', 'promo_desde', 'promo_hasta', 'promo_imagen_url', 'promo_cta_texto',
    // Receso del consultorio
    'receso_desde', 'receso_hasta', 'receso_titulo', 'receso_mensaje',
] as const

const EDITABLES: ReadonlySet<string> = new Set(CAMPOS_TENANT_EDITABLES)

export type ValidacionCampos =
    | { ok: true; campos: Record<string, unknown> }
    | { ok: false; error: string; rechazados: string[] }

/** Rechaza el pedido ENTERO si trae cualquier columna fuera de la lista (falla fuerte, no descarta en silencio). */
export function validarCamposTenant(updates: unknown): ValidacionCampos {
    if (!updates || typeof updates !== 'object' || Array.isArray(updates)) {
        return { ok: false, error: 'Datos inválidos', rechazados: [] }
    }
    const claves = Object.keys(updates as Record<string, unknown>)
    if (claves.length === 0) return { ok: false, error: 'No hay nada para guardar', rechazados: [] }

    const rechazados = claves.filter((k) => !EDITABLES.has(k))
    if (rechazados.length > 0) {
        return { ok: false, error: `No tenés permiso para modificar: ${rechazados.join(', ')}`, rechazados }
    }
    return { ok: true, campos: { ...(updates as Record<string, unknown>) } }
}
