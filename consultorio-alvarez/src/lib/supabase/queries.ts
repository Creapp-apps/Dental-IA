import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { getActor } from '@/lib/auth/actor'
import { idsPacientesEnScope, puedeVerFichaPaciente, unirIdsPacientes } from '@/lib/pacientes/scope'
import { cache } from 'react'

// ============================================================
// QUERIES — Server-side data fetching
// Usa admin client (service_role) + tenant_id del usuario autenticado.
// ============================================================

function getAdmin() {
    return createAdminClient()
}

const tenantCache = new Map<string, { tenantId: string; expiresAt: number }>()
const metadataCache = new Map<string, { data: any; expiresAt: number }>()

async function getCachedProfesionalesMap(tenantId: string) {
    const key = `profesionales_${tenantId}`
    const cached = metadataCache.get(key)
    if (cached && cached.expiresAt > Date.now()) {
        return cached.data as Map<string, any>
    }
    const supabase = getAdmin()
    const { data } = await supabase
        .from('profesionales')
        .select('id, nombre, apellido, color_agenda')
        .eq('tenant_id', tenantId)
    const map = new Map((data || []).map((p: any) => [p.id, p]))
    metadataCache.set(key, { data: map, expiresAt: Date.now() + 1000 * 60 * 3 })
    return map
}

async function getCachedTiposTratamientoMap(tenantId: string) {
    const key = `tipos_${tenantId}`
    const cached = metadataCache.get(key)
    if (cached && cached.expiresAt > Date.now()) {
        return cached.data as Map<string, any>
    }
    const supabase = getAdmin()
    const { data } = await supabase
        .from('tipos_tratamiento')
        .select('id, nombre, duracion_minutos, prioridad, color')
        .eq('tenant_id', tenantId)
    const map = new Map((data || []).map((t: any) => [t.id, t]))
    metadataCache.set(key, { data: map, expiresAt: Date.now() + 1000 * 60 * 3 })
    return map
}


// Obtiene el tenant_id del usuario logueado desde public.usuarios (caching por request + memoria 3min)
export const getTenantId = cache(async (): Promise<string | null> => {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return null

    const cached = tenantCache.get(user.id)
    if (cached && cached.expiresAt > Date.now()) {
        return cached.tenantId
    }

    const admin = getAdmin()
    const { data } = await admin
        .from('usuarios')
        .select('tenant_id')
        .eq('id', user.id)
        .single()

    const tenantId = data?.tenant_id ?? null
    if (tenantId) {
        tenantCache.set(user.id, { tenantId, expiresAt: Date.now() + 1000 * 60 * 3 })
    }

    return tenantId
})

export const getAuthenticatedTenantId = getTenantId

export const getCurrentUsuario = cache(async () => {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return null

    const admin = getAdmin()
    const { data } = await admin
        .from('usuarios')
        .select('*')
        .eq('id', user.id)
        .single()

    return data ?? null
})

// Datos del consultorio al que pertenece el usuario logueado (para títulos, branding, etc.)
export const getCurrentTenant = cache(async () => {
    const tenantId = await getTenantId()
    if (!tenantId) return null

    const admin = getAdmin()
    const { data } = await admin
        .from('tenants')
        .select('id, slug, nombre, logo_url, addon_muela')
        .eq('id', tenantId)
        .maybeSingle()

    return data ?? null
})

// ---- PROFESIONALES ----

export async function getProfesionales(onlyActive: boolean = true) {
    const supabase = getAdmin()
    const tenantId = await getTenantId()
    if (!tenantId) return []

    // usuarios(id, rol): la pantalla de equipo muestra y edita el rol de la
    // cuenta vinculada (diseño §4: el consultorio tiene admin y profesional).
    let query = supabase.from('profesionales').select('*, usuarios(id, rol)').eq('tenant_id', tenantId).order('nombre')
    if (onlyActive) query = query.eq('activo', true)
    const { data, error } = await query
    if (error) { console.error('getProfesionales:', error); return [] }
    return data ?? []
}

// ---- OBRAS SOCIALES ----

export async function getObrasSociales(onlyActive: boolean = true) {
    const supabase = getAdmin()
    const tenantId = await getTenantId()
    if (!tenantId) return []

    let query = supabase.from('obras_sociales').select('*').eq('tenant_id', tenantId).order('nombre')
    if (onlyActive) query = query.eq('activo', true)
    const { data, error } = await query
    if (error) { console.error('getObrasSociales:', error); return [] }
    return data ?? []
}

// ---- TIPOS DE TRATAMIENTO ----

export async function getTiposTratamiento(onlyActive: boolean = true) {
    const supabase = getAdmin()
    const tenantId = await getTenantId()
    if (!tenantId) return []

    let query = supabase.from('tipos_tratamiento').select('*').eq('tenant_id', tenantId).order('nombre')
    if (onlyActive) query = query.eq('activo', true)
    const { data, error } = await query
    if (error) { console.error('getTiposTratamiento:', error); return [] }
    return data ?? []
}

// ---- PACIENTES ----

const PACIENTE_SELECT_FIELDS = `
    id,
    nro_historia_clinica,
    nombre,
    apellido,
    dni,
    cuit,
    fecha_nacimiento,
    genero,
    telefono,
    email,
    direccion,
    ciudad,
    obra_social_id,
    plan_obra_social,
    n_afiliado,
    alergias,
    medicacion_actual,
    antecedentes,
    antecedentes_salud,
    notas_internas,
    registro_completo,
    foto_url,
    profesional_id,
    odontograma_tipo,
    created_at,
    obra_social:obras_sociales(id, nombre)
`

// Las mismas columnas que expone la vista pacientes_clinico (migración 022):
// ni teléfono, ni email, ni DNI, ni CUIT, ni dirección, ni ciudad, ni número de
// afiliado, ni notas internas. Esta constante es la que rige en los caminos que
// leen con el cliente admin, donde RLS no se evalúa.
// Diseño: docs/plans/2026-10-08-roles-y-permisos-design.md §8
export const PACIENTE_CLINICO_COLUMNAS = `
    id,
    tenant_id,
    nro_historia_clinica,
    nombre,
    apellido,
    fecha_nacimiento,
    genero,
    obra_social_id,
    plan_obra_social,
    motivo_consulta,
    alergias,
    medicacion_actual,
    antecedentes,
    antecedentes_salud,
    registro_completo,
    foto_url,
    odontograma_tipo,
    created_at,
    updated_at
`

// Las cuatro columnas clínicas que el profesional sí puede escribir (§8).
export const COLUMNAS_CLINICAS_EDITABLES = [
    'motivo_consulta',
    'alergias',
    'medicacion_actual',
    'antecedentes',
] as const

const PACIENTE_CLINICO_FIELDS = `${PACIENTE_CLINICO_COLUMNAS}, obra_social:obras_sociales(id, nombre)`

// Igual que PACIENTE_CLINICO_COLUMNAS pero sumando notas_internas. Sólo se usa
// cuando el tenant comparte la info clínica entre profesionales (flag
// compartir_clinica_entre_profesionales). El contacto sigue sin exponerse.
export const PACIENTE_CLINICO_COLUMNAS_CON_NOTAS = `${PACIENTE_CLINICO_COLUMNAS}, notas_internas`
const PACIENTE_CLINICO_FIELDS_CON_NOTAS = `${PACIENTE_CLINICO_COLUMNAS_CON_NOTAS}, obra_social:obras_sociales(id, nombre)`

const PACIENTE_CLINICO_COMPACT_FIELDS = `
    id,
    nro_historia_clinica,
    nombre,
    apellido,
    registro_completo,
    obra_social_id
`

// Un turno arrastra datos del paciente para la agenda; al profesional no le
// viaja el teléfono.
const PACIENTE_EN_TURNO_FIELDS = 'id, nombre, apellido, telefono, obra_social_id'
const PACIENTE_EN_TURNO_CLINICO_FIELDS = 'id, nombre, apellido, obra_social_id'

/**
 * Qué puede leer de un paciente quien está pidiendo los datos.
 * El superadmin de la plataforma lee como admin.
 */
export const origenPacientes = cache(async () => {
    const actor = await getActor()
    const esProfesional = actor?.rol === 'profesional' && !actor.esSuperadmin
    // Si el consultorio comparte la info clínica, el profesional también ve las
    // notas internas (sigue sin ver el contacto).
    const comparteClinica = esProfesional ? await tenantComparteClinica() : false
    const camposClinicos = comparteClinica ? PACIENTE_CLINICO_FIELDS_CON_NOTAS : PACIENTE_CLINICO_FIELDS
    return {
        esProfesional,
        campos: esProfesional ? camposClinicos : PACIENTE_SELECT_FIELDS,
        camposCompactos: esProfesional ? PACIENTE_CLINICO_COMPACT_FIELDS : PACIENTE_COMPACT_FIELDS,
        camposEnTurno: esProfesional ? PACIENTE_EN_TURNO_CLINICO_FIELDS : PACIENTE_EN_TURNO_FIELDS,
    }
})

/**
 * Hasta dónde llega la agenda de quien consulta: el profesional ve sólo los
 * turnos que tiene asignados.
 * Diseño: docs/plans/2026-10-08-roles-y-permisos-design.md §9
 */
export const alcanceAgenda = cache(async () => {
    const actor = await getActor()
    const esProfesional = actor?.rol === 'profesional' && !actor.esSuperadmin
    return {
        esProfesional,
        profesionalId: actor?.profesionalId ?? null,
    }
})

/**
 * ¿El consultorio comparte la info clínica de los pacientes entre todos sus
 * profesionales? Cuando está activo, el rol profesional ve y edita la ficha
 * clínica (incluidas las notas internas) de cualquier paciente del tenant; la
 * agenda sigue acotada y el contacto nunca se comparte.
 * Flag `tenants.compartir_clinica_entre_profesionales` (pedido de Curadent).
 */
export const tenantComparteClinica = cache(async (): Promise<boolean> => {
    const tenantId = await getTenantId()
    if (!tenantId) return false
    const supabase = getAdmin()
    const { data, error } = await supabase
        .from('tenants')
        .select('compartir_clinica_entre_profesionales')
        .eq('id', tenantId)
        .maybeSingle()
    if (error) { console.error('tenantComparteClinica:', error); return false }
    return data?.compartir_clinica_entre_profesionales === true
})

/**
 * IDs de los pacientes que el profesional tiene permitido ver: aquellos con
 * los que tuvo al menos un turno asignado + sus pacientes de cabecera. Acota
 * listado y ficha. Devuelve `null` cuando no hay restricción (admin /
 * superadmin, o tenant que comparte la info clínica).
 * Diseño: docs/plans/2026-10-08-roles-y-permisos-design.md §9
 */
export const idsPacientesDelProfesional = cache(async (): Promise<string[] | null> => {
    const { esProfesional, profesionalId } = await alcanceAgenda()
    if (!esProfesional) return null

    // Si el consultorio comparte la info clínica entre profesionales, no se
    // acota el acceso a pacientes: el profesional ve/edita la ficha de todos.
    // La agenda sigue acotada (alcanceAgenda, camino aparte).
    if (await tenantComparteClinica()) return null

    const supabase = getAdmin()
    const tenantId = await getTenantId()
    if (!tenantId || !profesionalId) return []

    // Alcance = unión de: pacientes asignados a este profesional (de cabecera)
    // y pacientes con los que tuvo turnos en su agenda. (addendum 2026-10-13)
    const [asignadosRes, turnosRes] = await Promise.all([
        supabase
            .from('pacientes')
            .select('id')
            .eq('tenant_id', tenantId)
            .eq('profesional_id', profesionalId),
        supabase
            .from('turnos')
            .select('paciente_id')
            .eq('tenant_id', tenantId)
            .eq('profesional_id', profesionalId),
    ])

    if (asignadosRes.error) console.error('idsPacientesDelProfesional (asignados):', asignadosRes.error)
    if (turnosRes.error) console.error('idsPacientesDelProfesional (turnos):', turnosRes.error)

    const asignados = (asignadosRes.data ?? []).map((p: any) => p.id)
    const deTurnos = idsPacientesEnScope(turnosRes.data ?? [])
    return unirIdsPacientes(asignados, deTurnos)
})

/**
 * ¿El usuario actual puede escribir/leer sobre este paciente?
 * Admin/superadmin: siempre. Profesional: sólo sus pacientes (los de su agenda).
 * Es el guard que usan las acciones de escritura clínica. (§8 y §9)
 */
export async function pacienteEnAlcance(pacienteId: string): Promise<boolean> {
    const scope = await idsPacientesDelProfesional()
    return puedeVerFichaPaciente({
        esProfesional: scope !== null,
        idsEnScope: scope ?? [],
        pacienteId,
    })
}

export const PACIENTE_COMPACT_FIELDS = `
    id,
    nro_historia_clinica,
    nombre,
    apellido,
    dni,
    telefono,
    email,
    registro_completo,
    obra_social_id
`

function formatDniVariants(raw: string): string[] {
    const clean = raw.replace(/\D/g, '')
    const variants = [clean]
    if (clean.length === 8) {
        variants.push(`${clean.slice(0, 2)}.${clean.slice(2, 5)}.${clean.slice(5)}`)
    } else if (clean.length === 7) {
        variants.push(`${clean.slice(0, 1)}.${clean.slice(1, 4)}.${clean.slice(4)}`)
    }
    return variants
}

function getSearchTokenVariants(str: string): string[] {
    const unaccented = str.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    const set = new Set<string>([str, unaccented])
    const commonAccents: Record<string, string> = {
        'leon': 'león',
        'ruben': 'rubén',
        'maria': 'maría',
        'jose': 'josé',
        'perez': 'pérez',
        'gonzalez': 'gonzález',
        'rodriguez': 'rodríguez',
        'lopez': 'lópez',
        'martinez': 'martínez',
        'sanchez': 'sánchez',
        'diaz': 'díaz',
        'gomez': 'gómez',
        'alvarez': 'álvarez',
        'fernandez': 'fernández',
        'hernandez': 'hernández',
        'ramirez': 'ramírez',
    }
    const lower = unaccented.toLowerCase()
    if (commonAccents[lower]) {
        set.add(commonAccents[lower])
    }
    return Array.from(set)
}

export async function getTotalPacientesCount(): Promise<number> {
    const supabase = getAdmin()
    const tenantId = await getTenantId()
    if (!tenantId) return 0

    // El profesional sólo cuenta sus pacientes (los de su agenda).
    const scope = await idsPacientesDelProfesional()
    if (scope !== null) return scope.length

    const { count, error } = await supabase
        .from('pacientes')
        .select('*', { count: 'exact', head: true })
        .eq('tenant_id', tenantId)

    if (error) {
        console.error('getTotalPacientesCount error:', error)
        return 0
    }

    return count ?? 0
}

export async function getPacientes(limit: number = 50, offset: number = 0) {
    const supabase = getAdmin()
    const tenantId = await getTenantId()
    if (!tenantId) return []

    const effectiveLimit = limit > 0 ? limit : 50
    const { campos } = await origenPacientes()

    // El profesional sólo lista a sus pacientes (los de su agenda).
    const scope = await idsPacientesDelProfesional()
    if (scope !== null && scope.length === 0) return []

    let query = supabase
        .from('pacientes')
        .select(campos)
        .eq('tenant_id', tenantId)
    if (scope !== null) query = query.in('id', scope)

    const { data, error } = await query
        .order('apellido', { ascending: true })
        .range(offset, offset + effectiveLimit - 1)

    if (error) {
        console.error('getPacientes error:', error)
        return []
    }
    // El select se arma según el rol, así que supabase-js no puede tipar la fila.
    return (data ?? []) as any[]
}

export async function getPacientesCompactos(limit: number = 5000) {
    const supabase = getAdmin()
    const tenantId = await getTenantId()
    if (!tenantId) return []

    const { camposCompactos } = await origenPacientes()

    // PostgREST corta cada respuesta en 1.000 filas, así que paginamos de a 1.000
    // hasta traer todos los pacientes del tenant (tope en `limit`). El orden
    // secundario por id hace la paginación determinística aunque se repitan
    // apellidos: sin él, filas con el mismo apellido podrían duplicarse o
    // perderse entre páginas.
    const PAGE = 1000
    const all: any[] = []
    for (let from = 0; from < limit; from += PAGE) {
        const to = Math.min(from + PAGE, limit) - 1
        const { data, error } = await supabase
            .from('pacientes')
            .select(camposCompactos)
            .eq('tenant_id', tenantId)
            .order('apellido', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to)

        if (error || !data) break
        all.push(...data)
        if (data.length < to - from + 1) break
    }

    return all as any[]
}

/**
 * Todos los pacientes que el usuario puede ver (compactos), para resolver por nombre en memoria cuando la búsqueda
 * por texto no encuentra a nadie (errores de oído de la voz, tildes distintas). Respeta el alcance del profesional.
 */
export async function getPacientesParaResolver(limit: number = 5000) {
    const supabase = getAdmin()
    const tenantId = await getTenantId()
    if (!tenantId) return []
    const scope = await idsPacientesDelProfesional()
    if (scope !== null && scope.length === 0) return []
    const { camposCompactos } = await origenPacientes()

    const PAGE = 1000
    const todos: any[] = []
    for (let desde = 0; desde < limit; desde += PAGE) {
        let q = supabase.from('pacientes').select(camposCompactos).eq('tenant_id', tenantId)
            .order('apellido', { ascending: true }).order('id', { ascending: true }).range(desde, Math.min(desde + PAGE, limit) - 1)
        if (scope !== null) q = q.in('id', scope)
        const { data, error } = await q
        if (error) { console.error('getPacientesParaResolver:', error); break }
        todos.push(...(data ?? []))
        if ((data ?? []).length < PAGE) break
    }
    return todos
}

export async function searchPacientes(searchTerm: string, limit: number = 20, compact: boolean = true) {
    const supabase = getAdmin()
    const tenantId = await getTenantId()
    if (!tenantId || !searchTerm.trim()) return []

    const cleanTerm = searchTerm.trim()
    const isNumeric = /^\d[\d\.]*$/.test(cleanTerm)
    const digitsOnly = cleanTerm.replace(/\D/g, '')
    const effectiveLimit = Math.min(Math.max(1, limit), 25)

    const { esProfesional, campos, camposCompactos } = await origenPacientes()

    // El profesional sólo busca entre sus pacientes (los de su agenda).
    const scope = await idsPacientesDelProfesional()
    if (scope !== null && scope.length === 0) return []

    let query = supabase
        .from('pacientes')
        .select(compact ? camposCompactos : campos)
        .eq('tenant_id', tenantId)
        .order('apellido', { ascending: true })
        .limit(effectiveLimit)
    if (scope !== null) query = query.in('id', scope)

    if (isNumeric && digitsOnly.length >= 2) {
        // Al profesional tampoco se le busca por DNI: no lo ve, y poder
        // preguntar por un DNI es otra forma de leerlo.
        const variants = formatDniVariants(digitsOnly)
        const clauses = variants.flatMap(v => (
            esProfesional
                ? [`nro_historia_clinica.ilike.%${v}%`]
                : [`dni.ilike.%${v}%`, `nro_historia_clinica.ilike.%${v}%`]
        )).concat([`nro_historia_clinica.ilike.%${cleanTerm}%`])
        query = query.or(clauses.join(','))
    } else {
        const tokens = cleanTerm.split(/\s+/).filter(Boolean)
        if (tokens.length === 1) {
            const variants = getSearchTokenVariants(tokens[0])
            const clauses = variants.flatMap(t => (
                esProfesional
                    ? [`nombre.ilike.%${t}%`, `apellido.ilike.%${t}%`, `nro_historia_clinica.ilike.%${t}%`]
                    : [`nombre.ilike.%${t}%`, `apellido.ilike.%${t}%`, `dni.ilike.%${t}%`, `nro_historia_clinica.ilike.%${t}%`]
            ))
            query = query.or(clauses.join(','))
        } else {
            const t0 = tokens[0]
            const t1 = tokens[1]
            const clauses = [
                `and(apellido.ilike.%${t0}%,nombre.ilike.%${t1}%)`,
                `and(nombre.ilike.%${t0}%,apellido.ilike.%${t1}%)`,
                `nombre.ilike.%${cleanTerm}%`,
                `apellido.ilike.%${cleanTerm}%`
            ]
            query = query.or(clauses.join(','))
        }
    }

    const { data, error } = await query
    if (error) {
        console.error('searchPacientes error:', error)
        return []
    }

    return (data ?? []) as any[]
}

export async function getPacienteById(id: string) {
    const supabase = getAdmin()
    const tenantId = await getTenantId()
    if (!tenantId) return null

    const { campos } = await origenPacientes()

    const { data, error } = await supabase
        .from('pacientes')
        .select(campos)
        .eq('id', id)
        .eq('tenant_id', tenantId)
        .single()
    if (error) { console.error('getPacienteById:', error); return null }
    return data as any
}

// ---- TURNOS ----

export async function getTurnosDelDia(fecha: Date) {
    const supabase = getAdmin()
    const tenantId = await getTenantId()
    if (!tenantId) return []

    const diaStr = fecha.toISOString().split('T')[0]
    const agenda = await alcanceAgenda()

    let turnosQuery = supabase
        .from('turnos')
        .select('*')
        .eq('tenant_id', tenantId)
        .gte('fecha_inicio', `${diaStr}T00:00:00`)
        .lt('fecha_inicio', `${diaStr}T23:59:59`)

    if (agenda.esProfesional) {
        turnosQuery = turnosQuery.eq('profesional_id', agenda.profesionalId ?? '')
    }

    const { data: turnos, error } = await turnosQuery.order('fecha_inicio')

    if (error) { console.error('getTurnosDelDia:', error); return [] }
    if (!turnos || turnos.length === 0) return []

    const pacIds = Array.from(new Set(turnos.map((t: any) => t.paciente_id).filter(Boolean)))
    const { camposEnTurno } = await origenPacientes()
    const [pacientesRes, profMap, tipoMap] = await Promise.all([
        pacIds.length > 0
            ? supabase.from('pacientes').select(camposEnTurno).in('id', pacIds)
            : Promise.resolve({ data: [] }),
        getCachedProfesionalesMap(tenantId),
        getCachedTiposTratamientoMap(tenantId)
    ])

    const pacMap = new Map((pacientesRes.data || []).map((p: any) => [p.id, p]))

    return turnos.map((t: any) => ({
        ...t,
        paciente: pacMap.get(t.paciente_id) || null,
        profesional: profMap.get(t.profesional_id) || null,
        tipo_tratamiento: tipoMap.get(t.tipo_tratamiento_id) || null
    }))
}

export async function getTurnosSemana(inicio: Date, fin: Date, profesionalId?: string) {
    const supabase = getAdmin()
    const tenantId = await getTenantId()
    if (!tenantId) return []

    const agenda = await alcanceAgenda()

    let query = supabase
        .from('turnos')
        .select('*')
        .eq('tenant_id', tenantId)
        .gte('fecha_inicio', inicio.toISOString())
        .lte('fecha_inicio', fin.toISOString())

    if (agenda.esProfesional) {
        query = query.eq('profesional_id', agenda.profesionalId ?? '')
    } else if (profesionalId) {
        query = query.eq('profesional_id', profesionalId)
    }

    const { data: turnos, error } = await query.order('fecha_inicio')

    if (error) { console.error('getTurnosSemana:', error); return [] }
    if (!turnos || turnos.length === 0) return []

    const pacIds = Array.from(new Set(turnos.map((t: any) => t.paciente_id).filter(Boolean)))
    const { camposEnTurno } = await origenPacientes()
    const [pacientesRes, profMap, tipoMap] = await Promise.all([
        pacIds.length > 0
            ? supabase.from('pacientes').select(camposEnTurno).in('id', pacIds)
            : Promise.resolve({ data: [] }),
        getCachedProfesionalesMap(tenantId),
        getCachedTiposTratamientoMap(tenantId)
    ])

    const pacMap = new Map((pacientesRes.data || []).map((p: any) => [p.id, p]))

    return turnos.map((t: any) => ({
        ...t,
        paciente: pacMap.get(t.paciente_id) || null,
        profesional: profMap.get(t.profesional_id) || null,
        tipo_tratamiento: tipoMap.get(t.tipo_tratamiento_id) || null
    }))
}

// ---- COBROS ----

export async function getCobrosPendientes() {
    const supabase = getAdmin()
    const tenantId = await getTenantId()
    if (!tenantId) return []

    const { data, error } = await supabase
        .from('cobros')
        .select('*, paciente:pacientes(nombre, apellido)')
        .eq('tenant_id', tenantId)
        .in('estado', ['PENDIENTE', 'PARCIAL'])
        .order('created_at', { ascending: false })

    if (error) { console.error('getCobrosPendientes:', error); return [] }
    return data ?? []
}

// ---- DASHBOARD STATS ----

export async function getDashboardStats() {
    const supabase = getAdmin()
    const tenantId = await getTenantId()
    if (!tenantId) return { pacientes: 0, turnosHoy: 0, turnosConfirmados: 0, turnosPendientes: 0, montoPendiente: 0 }

    const hoy = new Date().toISOString().split('T')[0]

    // El profesional sólo cuenta sus turnos y sus pacientes. (§9)
    const agenda = await alcanceAgenda()
    const scopeIds = await idsPacientesDelProfesional()

    let turnosQuery = supabase
        .from('turnos')
        .select('id, estado', { count: 'exact' })
        .eq('tenant_id', tenantId)
        .gte('fecha_inicio', `${hoy}T00:00:00`)
        .lt('fecha_inicio', `${hoy}T23:59:59`)
    if (agenda.esProfesional) {
        turnosQuery = turnosQuery.eq('profesional_id', agenda.profesionalId ?? '')
    }

    const [pacientes, turnos, cobrosPendientes] = await Promise.all([
        supabase
            .from('pacientes')
            .select('id', { count: 'exact', head: true })
            .eq('tenant_id', tenantId),
        turnosQuery,
        supabase
            .from('cobros')
            .select('monto_total, monto_pagado')
            .eq('tenant_id', tenantId)
            .in('estado', ['PENDIENTE', 'PARCIAL']),
    ])

    const turnosData = turnos.data ?? []
    const montoPendiente = (cobrosPendientes.data ?? [])
        .reduce((sum, c) => sum + (c.monto_total - c.monto_pagado), 0)

    // Para el profesional, "pacientes" es su alcance (asignados ∪ con turno).
    const pacientesCount = scopeIds !== null ? scopeIds.length : (pacientes.count ?? 0)

    return {
        pacientes: pacientesCount,
        turnosHoy: turnosData.length,
        turnosConfirmados: turnosData.filter(t => ['CONFIRMADO', 'EN_SALA', 'ATENDIDO'].includes(t.estado)).length,
        turnosPendientes: turnosData.filter(t => t.estado === 'PENDIENTE').length,
        montoPendiente,
    }
}

export async function getTurnosSinConfirmar() {
    const supabase = getAdmin()
    const tenantId = await getTenantId()
    if (!tenantId) return []

    // Obtener fecha de hoy al inicio del día (12:00 AM) para traer todos desde hoy en adelante
    const hoy = new Date()
    hoy.setHours(0, 0, 0, 0)

    const agenda = await alcanceAgenda()
    const { camposEnTurno } = await origenPacientes()

    let query = supabase
        .from('turnos')
        .select(`
            *,
            paciente:pacientes(${camposEnTurno}),
            profesional:profesionales(id, nombre, apellido, color_agenda),
            tipo_tratamiento:tipos_tratamiento(id, nombre, duracion_minutos, prioridad, color),
            recordatorios(id, created_at, estado_envio, error_detalle, mensaje_enviado)
        `)
        .eq('tenant_id', tenantId)
        .in('estado', ['PENDIENTE', 'CONFIRMADO', 'CANCELADO'])
        .gte('fecha_inicio', hoy.toISOString())

    if (agenda.esProfesional) {
        query = query.eq('profesional_id', agenda.profesionalId ?? '')
    }

    const { data, error } = await query.order('fecha_inicio', { ascending: true })

    if (error) {
        console.error('getTurnosSinConfirmar error:', error)
        return []
    }
    // El embed del paciente cambia según el rol, así que supabase-js no puede
    // tipar la fila.
    return (data ?? []) as any[]
}

export async function getTodayOperationalSummary() {
    const supabase = getAdmin()
    const tenantId = await getTenantId()
    if (!tenantId) return { turnosHoy: 0, turnosConfirmados: 0, turnosPendientes: 0, proximoTurno: null }

    const now = new Date()
    const diaStr = now.toISOString().split('T')[0]

    const agenda = await alcanceAgenda()

    let resumenQuery = supabase
        .from('turnos')
        .select(`
            id,
            fecha_inicio,
            estado,
            paciente:pacientes(nombre, apellido)
        `)
        .eq('tenant_id', tenantId)
        .gte('fecha_inicio', `${diaStr}T00:00:00`)
        .lt('fecha_inicio', `${diaStr}T23:59:59`)

    if (agenda.esProfesional) {
        resumenQuery = resumenQuery.eq('profesional_id', agenda.profesionalId ?? '')
    }

    const { data: turnos, error } = await resumenQuery.order('fecha_inicio', { ascending: true })

    if (error || !turnos) {
        return { turnosHoy: 0, turnosConfirmados: 0, turnosPendientes: 0, proximoTurno: null }
    }

    const turnosHoy = turnos.length
    const turnosConfirmados = turnos.filter(t => ['CONFIRMADO', 'EN_SALA', 'ATENDIDO'].includes(t.estado)).length
    const turnosPendientes = turnos.filter(t => t.estado === 'PENDIENTE').length

    const nowIso = now.toISOString()
    const proximo = turnos.find(t => t.fecha_inicio >= nowIso && !['CANCELADO', 'ATENDIDO'].includes(t.estado))
        || turnos.find(t => !['CANCELADO', 'ATENDIDO'].includes(t.estado))

    let proximoTurno = null
    if (proximo) {
        const fecha = new Date(proximo.fecha_inicio)
        const hora = `${String(fecha.getHours()).padStart(2, '0')}:${String(fecha.getMinutes()).padStart(2, '0')}`
        const pac = proximo.paciente as any
        const pacienteNombre = pac ? `${pac.nombre || ''} ${pac.apellido || ''}`.trim() : 'Paciente'
        proximoTurno = { hora, pacienteNombre }
    }

    return {
        turnosHoy,
        turnosConfirmados,
        turnosPendientes,
        proximoTurno
    }
}

