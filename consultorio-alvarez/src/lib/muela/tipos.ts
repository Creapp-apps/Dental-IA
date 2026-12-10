// Tipos compartidos de Muela (servidor y cliente).
import type { ItemAgenda, Franja } from './lecturas-core'
import type { Faltante } from './conversacion-core'

export type Destino = { tipo: 'agenda'; fecha: string } | { tipo: 'paciente'; id: string }

export type RespuestaMuela =
    | { tipo: 'texto'; texto: string }
    /** `faltante`: qué dato espera Muela; el servidor recuerda el pedido a medias para completarlo con la respuesta corta. */
    | { tipo: 'pregunta'; texto: string; opciones?: string[]; faltante?: Faltante }
    | { tipo: 'agenda'; texto: string; fecha: string; items: ItemAgenda[] }
    | { tipo: 'ocupacion'; texto: string; fecha: string; franjas: Franja[] }
    | { tipo: 'navegar'; texto: string; destino: Destino }
    /** Escritura propuesta: no pasó nada todavía. Se ejecuta recién al confirmar. */
    | { tipo: 'propuesta'; texto: string; accionId: string; venceEn: string }
    /** Escritura ejecutada y verificada. */
    | { tipo: 'ejecutado'; texto: string; destino?: Destino; /** HH:MM del turno recién agendado/movido, para resaltarlo en la pantalla. */ resaltarHora?: string }
    | { tipo: 'error'; texto: string }
