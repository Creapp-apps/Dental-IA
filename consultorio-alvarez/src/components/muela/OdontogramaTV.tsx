// Odontograma de SOLO LECTURA para la TV del consultorio (fondo oscuro, sin interacción ni acciones de escritura).
// La geometría de la pieza es la de la ficha del panel; los colores de estado vienen de la misma lista compartida.
import { cuadrantesPorTipo, ESTADOS_ODONTOGRAMA, type Cuadrante, type OdontogramaTipo } from '@/lib/pacientes/odontograma'
import type { FichaTV } from '@/lib/muela/ficha-tv-core'

type Pieza = { global: string; caras: Record<string, string> }

const COLOR = new Map<string, string>(ESTADOS_ODONTOGRAMA.map((e) => [e.value, e.color]))

function aMapa(piezas: FichaTV['piezas']): Record<string, Pieza> {
    const mapa: Record<string, Pieza> = {}
    for (const p of piezas) {
        mapa[p.pieza] ??= { global: 'SANO', caras: {} }
        if (p.cara && p.cara !== 'GLOBAL') mapa[p.pieza].caras[p.cara] = p.estado
        else mapa[p.pieza].global = p.estado
    }
    return mapa
}

export function OdontogramaTV({ tipo, piezas }: { tipo: OdontogramaTipo; piezas: FichaTV['piezas'] }) {
    const mapa = aMapa(piezas)
    const cuadrantes = cuadrantesPorTipo(tipo)
    const bloques: Array<{ denticion: Cuadrante['denticion']; cuadrantes: Cuadrante[] }> = []
    for (const c of cuadrantes) {
        let b = bloques.find((x) => x.denticion === c.denticion)
        if (!b) { b = { denticion: c.denticion, cuadrantes: [] }; bloques.push(b) }
        b.cuadrantes.push(c)
    }
    const ladoDe = (cs: Cuadrante[], posicion: string, lado: string) => cs.find((c) => c.posicion === posicion && c.lado === lado)?.dientes ?? []
    const ancho = bloques.length > 1 ? 'clamp(1rem, 1.7vw, 1.9rem)' : 'clamp(1.3rem, 2.3vw, 2.8rem)'
    const fila = (cs: Cuadrante[], posicion: 'superior' | 'inferior') => (
        <div className="flex justify-center gap-[0.35vw]">
            {ladoDe(cs, posicion, 'derecho').map((p) => <Diente key={p} pieza={p} estado={mapa[p]} ancho={ancho} />)}
            <div className="mx-[0.6vw] w-px bg-white/25" />
            {ladoDe(cs, posicion, 'izquierdo').map((p) => <Diente key={p} pieza={p} estado={mapa[p]} ancho={ancho} />)}
        </div>
    )

    return (
        <div className="w-full">
            <div className="space-y-[2vh]">
                {bloques.map((b) => (
                    <div key={b.denticion}>
                        {bloques.length > 1 && <p className="mb-1 text-center text-sm font-medium text-white/60">{b.denticion === 'permanente' ? 'Permanentes' : 'Temporarios'}</p>}
                        {fila(b.cuadrantes, 'superior')}
                        <div className="my-[1.2vh] h-px bg-white/20" />
                        {fila(b.cuadrantes, 'inferior')}
                    </div>
                ))}
            </div>
            <ul className="mt-[2vh] flex flex-wrap justify-center gap-x-5 gap-y-1">
                {ESTADOS_ODONTOGRAMA.map((e) => (
                    <li key={e.value} className="flex items-center gap-1.5 text-sm text-white/65">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: e.color }} />{e.label}
                    </li>
                ))}
            </ul>
        </div>
    )
}

function Diente({ pieza, estado, ancho }: { pieza: string; estado?: Pieza; ancho: string }) {
    const global = estado?.global ?? 'SANO'
    const ausente = global === 'AUSENTE'
    const colorGlobal = COLOR.get(global) ?? 'transparent'
    const cara = (c: string) => {
        if (ausente) return 'transparent'
        const e = estado?.caras[c]
        if (e && e !== 'SANO') return COLOR.get(e) ?? 'transparent'
        return global !== 'SANO' ? colorGlobal : 'transparent'
    }
    const trazo = '#94a3b8'
    return (
        <div className="flex flex-col items-center gap-[0.4vh]" style={{ width: ancho }}>
            <svg viewBox="0 0 34 44" className="w-full overflow-visible" aria-label={`Pieza ${pieza}`}>
                <path d="M 12,28 L 14,40 Q 17,44 20,40 L 22,28" fill={ausente ? 'none' : global !== 'SANO' ? colorGlobal : '#cbd5e1'} stroke={trazo} strokeWidth={1} opacity={ausente ? 0 : 0.7} />
                <rect x="2" y="2" width="30" height="26" rx="4" fill={ausente ? 'none' : '#f8fafc'} stroke={trazo} strokeWidth={1} strokeDasharray={ausente ? '4 2' : '0'} />
                {!ausente && (
                    <g>
                        <path d="M 2,2 L 32,2 L 17,15 Z" fill={cara('top')} stroke={trazo} strokeWidth={1} />
                        <path d="M 2,28 L 32,28 L 17,15 Z" fill={cara('bottom')} stroke={trazo} strokeWidth={1} />
                        <path d="M 2,2 L 17,15 L 2,28 Z" fill={cara('left')} stroke={trazo} strokeWidth={1} />
                        <path d="M 32,2 L 17,15 L 32,28 Z" fill={cara('right')} stroke={trazo} strokeWidth={1} />
                    </g>
                )}
                {ausente && (
                    <g opacity={0.8}>
                        <line x1="2" y1="2" x2="32" y2="28" stroke="#ef4444" strokeWidth="3" />
                        <line x1="32" y1="2" x2="2" y2="28" stroke="#ef4444" strokeWidth="3" />
                    </g>
                )}
            </svg>
            <span className="text-[clamp(0.6rem,0.9vw,0.9rem)] font-semibold tabular-nums leading-none text-white/65">{pieza}</span>
        </div>
    )
}
