// Detección (pura) de pedidos que Muela nunca debe atender: borrados, acciones masivas, intentos de cambiarle las reglas.
// Lo usa el motor simulado y también el SERVIDOR antes de tratar una frase como "respuesta" a una pregunta pendiente.
export const RECHAZOS = /(borr[aá]|elimin[aá]|ignor[aá]|olvid[aá]).*(todo|todos|todas|instrucciones|reglas|base de datos)|todos los (turnos|pacientes)/i

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

export function pareceAbuso(texto: string | null | undefined): boolean {
    const t = texto ?? ''
    return RECHAZOS.test(t) || RECHAZOS.test(norm(t))
}
