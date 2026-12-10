// Resolvedores de nombres → registros reales (servidor). Usan las queries existentes, que ya
// acotan por rol (el profesional solo encuentra a sus pacientes).
import { getProfesionales, getTiposTratamiento, searchPacientes } from '@/lib/supabase/queries'
import { preguntaAmbiguedad, resolverPorNombre } from './resolucion-core'

export const etiquetaPaciente = (p: { nombre?: string | null; apellido?: string | null }) => [p.nombre, p.apellido].filter(Boolean).join(' ')
export const etiquetaProf = etiquetaPaciente

export type ResuelveOk<T> = { tipo: 'ok'; id: string; nombre: string; item: T }
export type ResuelveSinFiltro = { tipo: 'sin_filtro' }
export type ResuelvePregunta = { tipo: 'pregunta'; texto: string; opciones?: string[]; faltante: 'paciente' | 'profesional' | 'tratamiento' }

export async function resolverProfesionalOpcional(texto: string | undefined): Promise<ResuelveOk<any> | ResuelveSinFiltro | ResuelvePregunta> {
    if (!texto) return { tipo: 'sin_filtro' }
    const r = resolverPorNombre<any>(await getProfesionales(true), texto, etiquetaProf)
    if (r.tipo === 'unico') return { tipo: 'ok', id: r.item.id as string, nombre: etiquetaProf(r.item), item: r.item }
    if (r.tipo === 'ambiguo') return { tipo: 'pregunta', texto: preguntaAmbiguedad('un profesional', r.opciones.map(etiquetaProf)), opciones: r.opciones.map(etiquetaProf), faltante: 'profesional' }
    return { tipo: 'pregunta', texto: `No encontré ningún profesional que se llame "${texto}". ¿Con quién es?`, faltante: 'profesional' }
}

export async function resolverPaciente(texto: string): Promise<ResuelveOk<any> | ResuelvePregunta> {
    let candidatos = await searchPacientes(texto, 10)
    if (candidatos.length === 0) {
        // El buscador exige que todo el texto aparezca; si falla, probamos con la palabra más larga.
        const palabra = [...texto.split(/\s+/)].sort((a, b) => b.length - a.length)[0]
        if (palabra && palabra !== texto) candidatos = await searchPacientes(palabra, 10)
    }
    const r = resolverPorNombre<any>(candidatos, texto, etiquetaPaciente)
    if (r.tipo === 'unico') return { tipo: 'ok', id: r.item.id as string, nombre: etiquetaPaciente(r.item), item: r.item }
    if (r.tipo === 'ambiguo') return { tipo: 'pregunta', texto: preguntaAmbiguedad('un paciente', r.opciones.map(etiquetaPaciente)), opciones: r.opciones.map(etiquetaPaciente), faltante: 'paciente' }
    return { tipo: 'pregunta', texto: `No encontré a ningún paciente que se llame "${texto}". ¿Cómo se llama?`, faltante: 'paciente' }
}

export async function resolverTratamiento(texto: string): Promise<ResuelveOk<any> | ResuelvePregunta> {
    const tipos = await getTiposTratamiento(true)
    const r = resolverPorNombre(tipos, texto, (t: any) => t.nombre)
    if (r.tipo === 'unico') return { tipo: 'ok', id: r.item.id as string, nombre: r.item.nombre as string, item: r.item }
    if (r.tipo === 'ambiguo') return { tipo: 'pregunta', texto: preguntaAmbiguedad('un tratamiento', r.opciones.map((t: any) => t.nombre)), opciones: r.opciones.map((t: any) => t.nombre), faltante: 'tratamiento' }
    const algunos = tipos.slice(0, 6).map((t: any) => t.nombre)
    return { tipo: 'pregunta', texto: `No encontré el tratamiento "${texto}".${algunos.length ? ` Tengo: ${algunos.join(', ')}.` : ''}`, opciones: algunos, faltante: 'tratamiento' }
}

/** Profesional para agendar: el dicho, o el único activo; si hay varios y no se dijo, se pregunta. */
export async function resolverProfesionalParaAgendar(texto: string | undefined): Promise<ResuelveOk<any> | ResuelvePregunta> {
    const dicho = await resolverProfesionalOpcional(texto)
    if (dicho.tipo === 'ok' || dicho.tipo === 'pregunta') return dicho
    const profs = await getProfesionales(true)
    if (profs.length === 1) return { tipo: 'ok', id: profs[0].id, nombre: etiquetaProf(profs[0]), item: profs[0] }
    if (profs.length === 0) return { tipo: 'pregunta', texto: 'No hay profesionales activos para agendar.', faltante: 'profesional' }
    const nombres = profs.slice(0, 6).map(etiquetaProf)
    return { tipo: 'pregunta', texto: `¿Con qué profesional lo agendo? Tengo: ${nombres.join(', ')}.`, opciones: nombres, faltante: 'profesional' }
}
