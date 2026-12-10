// UTILIDAD DE TESTS (no se importa desde código de producción): una base en memoria que imita lo mínimo de
// supabase-js (select / insert / update / delete + eq, neq, lt, lte, gt, gte, is, order, limit, single, maybeSingle,
// count) para probar la lógica del modo TV sin mockear cada cadena a mano. Las operaciones se ejecutan de forma
// síncrona al hacer `await`, así que dos llamadas "simultáneas" se serializan igual que lo haría un UPDATE atómico.
import { randomUUID } from 'node:crypto'

type Fila = Record<string, any>
type Filtro = { col: string; op: 'eq' | 'neq' | 'lt' | 'lte' | 'gt' | 'gte' | 'is'; val: unknown }
type Resultado = { data: any; error: { code?: string; message: string } | null; count?: number | null }

export interface ConfigTabla {
    /** Columnas únicas (violar una da el error 23505 como Postgres). */
    unicos?: string[]
    /** Valores por defecto al insertar (una función se evalúa por fila). */
    defecto?: Record<string, unknown | (() => unknown)>
    /** Columna autoincremental (empieza en 1). */
    serial?: string
}

export function crearBaseFalsa(config: Record<string, ConfigTabla> = {}) {
    const tablas: Record<string, Fila[]> = {}
    const contadores: Record<string, number> = {}
    const consultas: Array<{ tabla: string; op: string; filtros: Filtro[] }> = []
    let reloj = () => new Date()
    const fallas = new Set<string>()

    const tabla = (n: string) => (tablas[n] ??= [])
    const valor = (fila: Fila, col: string): unknown => {
        if (!col.includes('->>')) return fila[col]
        const [base, ...ruta] = col.split('->>')
        let v: any = fila[base]
        for (const k of ruta) v = v == null ? undefined : v[k]
        return v == null ? v : String(v)
    }
    const cumple = (fila: Fila, f: Filtro): boolean => {
        const v = valor(fila, f.col)
        switch (f.op) {
            case 'eq': return v === f.val
            case 'neq': return v !== f.val
            case 'is': return (v ?? null) === f.val
            case 'lt': return v != null && (v as any) < (f.val as any)
            case 'lte': return v != null && (v as any) <= (f.val as any)
            case 'gt': return v != null && (v as any) > (f.val as any)
            case 'gte': return v != null && (v as any) >= (f.val as any)
        }
    }

    function constructor(nombre: string) {
        let op: 'select' | 'insert' | 'update' | 'delete' = 'select'
        let filas: Fila[] = []
        let patch: Fila = {}
        let devolver = false
        let opcionesSelect: { count?: string; head?: boolean } = {}
        let orden: { col: string; asc: boolean } | null = null
        let tope: number | null = null
        let uno: 'single' | 'maybe' | null = null
        const filtros: Filtro[] = []

        const ejecutar = (): Resultado => {
            consultas.push({ tabla: nombre, op, filtros: [...filtros] })
            if (fallas.has(nombre)) return { data: null, error: { message: `falla simulada en ${nombre}` } }
            const cfg = config[nombre] ?? {}
            const t = tabla(nombre)
            let seleccion = t.filter((f) => filtros.every((x) => cumple(f, x)))

            if (op === 'insert') {
                const insertadas: Fila[] = []
                for (const nueva of filas) {
                    const fila: Fila = { ...nueva }
                    for (const [k, d] of Object.entries(cfg.defecto ?? {})) if (fila[k] === undefined) fila[k] = typeof d === 'function' ? (d as () => unknown)() : d
                    if (fila.created_at === undefined && !('created_at' in nueva)) fila.created_at = reloj().toISOString()
                    if (cfg.serial) fila[cfg.serial] = contadores[nombre + cfg.serial] = (contadores[nombre + cfg.serial] ?? 0) + 1
                    if (fila.id === undefined && !cfg.serial) fila.id = randomUUID()
                    for (const u of cfg.unicos ?? []) {
                        if (t.some((e) => e[u] === fila[u])) return { data: null, error: { code: '23505', message: `duplicate key value violates unique constraint "${nombre}_${u}_key"` } }
                    }
                    t.push(fila)
                    insertadas.push(fila)
                }
                seleccion = insertadas
            } else if (op === 'update') {
                for (const f of seleccion) Object.assign(f, patch)
            } else if (op === 'delete') {
                tablas[nombre] = t.filter((f) => !seleccion.includes(f))
            }

            if (op === 'select' && orden) {
                const { col, asc } = orden
                seleccion = [...seleccion].sort((a, b) => (valor(a, col)! < valor(b, col)! ? -1 : valor(a, col)! > valor(b, col)! ? 1 : 0) * (asc ? 1 : -1))
            }
            if (tope !== null) seleccion = seleccion.slice(0, tope)

            const devuelve = op === 'select' || devolver
            const count = opcionesSelect.count ? seleccion.length : null
            if (uno) {
                const primera = devuelve ? seleccion[0] ?? null : null
                if (!primera && uno === 'single') return { data: null, error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' } }
                return { data: primera ? { ...primera } : null, error: null, count }
            }
            if (opcionesSelect.head) return { data: null, error: null, count }
            return { data: devuelve ? seleccion.map((f) => ({ ...f })) : null, error: null, count }
        }

        const q: any = {
            select(_cols?: string, opciones?: { count?: string; head?: boolean }) { if (op !== 'select') devolver = true; opcionesSelect = opciones ?? {}; return q },
            insert(v: Fila | Fila[]) { op = 'insert'; filas = Array.isArray(v) ? v : [v]; return q },
            update(p: Fila) { op = 'update'; patch = p; return q },
            delete() { op = 'delete'; return q },
            order(col: string, o?: { ascending?: boolean }) { orden = { col, asc: o?.ascending !== false }; return q },
            limit(n: number) { tope = n; return q },
            single() { uno = 'single'; return q },
            maybeSingle() { uno = 'maybe'; return q },
            then(res: (r: Resultado) => unknown, rej?: (e: unknown) => unknown) { return Promise.resolve().then(ejecutar).then(res, rej) },
        }
        for (const op2 of ['eq', 'neq', 'lt', 'lte', 'gt', 'gte', 'is'] as const) q[op2] = (col: string, val: unknown) => { filtros.push({ col, op: op2, val }); return q }
        return q
    }

    return {
        /** Cliente que reemplaza a `createAdminClient()` en los tests. */
        admin: { from: (nombre: string) => constructor(nombre) },
        tablas,
        consultas,
        /** Carga filas ya existentes (con los defaults de la tabla). */
        sembrar(nombre: string, filas: Fila[]) { for (const f of filas) tabla(nombre).push({ ...f }) },
        ponerReloj(fn: () => Date) { reloj = fn },
        /** Hace que toda operación sobre esa tabla devuelva un error (para probar el manejo de fallas). */
        fallarTabla(nombre: string) { fallas.add(nombre) },
    }
}

export type BaseFalsa = ReturnType<typeof crearBaseFalsa>
