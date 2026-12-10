import { describe, it, expect } from 'vitest'
import { CAMPOS_TENANT_EDITABLES, validarCamposTenant } from './tenant-campos-core'

describe('validarCamposTenant', () => {
    it('acepta lo que mandan las pantallas de hoy', () => {
        const pedidos = [
            { nombre: 'X', descripcion: '', telefono: '', email_contacto: '', direccion: '', ciudad: '', provincia: '', cuit: '' },
            { datos_pago: 'alias' },
            { reserva_web_elige_profesional: true },
            { agenda_sillon_compartido: false },
            { promo_activa: true, promo_titulo: 'a', promo_descripcion: null, promo_condiciones: null, promo_desde: null, promo_hasta: null, promo_imagen_url: null, promo_cta_texto: null },
            { receso_desde: null, receso_hasta: null, receso_titulo: null, receso_mensaje: null },
            { horarios: [] },
        ]
        for (const p of pedidos) expect(validarCamposTenant(p).ok).toBe(true)
    })

    it.each([
        'addon_muela', 'addon_google_ads', 'muela_profesionales_agendan', 'plan', 'activo', 'custom_domain', 'slug', 'id',
        'gtm_container_id', 'landing_activa', 'turnos_online_activos', 'compartir_clinica_entre_profesionales',
    ])('rechaza la columna sensible "%s"', (col) => {
        const r = validarCamposTenant({ [col]: true })
        expect(r.ok).toBe(false)
        if (!r.ok) expect(r.rechazados).toEqual([col])
    })

    it('un campo malo entre varios buenos rechaza TODO el pedido', () => {
        const r = validarCamposTenant({ nombre: 'X', addon_muela: true })
        expect(r.ok).toBe(false)
        if (!r.ok) expect(r.error).toMatch(/addon_muela/)
    })

    it('rechaza basura: null, array, string, vacío', () => {
        for (const x of [null, undefined, [], 'addon_muela', 5, {}]) expect(validarCamposTenant(x).ok).toBe(false)
    })

    it('una clave __proto__ en el JSON se rechaza (no se cuela como columna)', () => {
        const r = validarCamposTenant(JSON.parse('{"__proto__": {"addon_muela": true}, "nombre": "X"}'))
        expect(r.ok).toBe(false)
        if (!r.ok) expect(r.rechazados).toEqual(['__proto__'])
    })

    it('la lista no contiene add-ons, plan ni facturación', () => {
        for (const c of CAMPOS_TENANT_EDITABLES) expect(c).not.toMatch(/^addon_|^plan|custom_domain|^activo$|billing|slug|^id$/)
    })
})
