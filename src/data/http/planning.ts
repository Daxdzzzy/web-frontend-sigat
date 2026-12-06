/**
 * Traducción de `Planificacion` / `PlanificacionDetalle` (backend) al modelo `Planning` de las pantallas.
 *
 * Archivo NUEVO y neutral: por ahora lo usa solo el portal del productor (`producer.ts`).
 * `httpPlanning` (repositories.ts), que comparten agrónomo y productor, todavía no lo usa: conectarlo
 * cambia lo que reciben las pantallas del agrónomo y debe coordinarse con ese equipo.
 */
import type { PlanningStatus, ProducerPlanning } from '../models/types';
import { ApiError } from './client';

export type ApiEstadoPlanificacion = 'pendiente' | 'aceptada' | 'rechazada' | 'completada';

/** Campos de `Planificacion` (los de `PlanificacionDetalle` que no se usan aquí se omiten). */
export interface ApiPlanificacion {
  plan_id: string; tipo: 'productor' | 'tecnico';
  plan_actividad: string; plan_estado: ApiEstadoPlanificacion;
  plan_fecha_inicio: string; plan_fecha_fin: string | null;
  plan_hora_desde: string | null; plan_hora_hasta: string | null;
  plan_observaciones: string | null; plan_creada_en: string;
  plan_respondida_en: string | null; plan_motivo_rechazo?: string | null; plan_observacion_respuesta?: string | null;
  usua_id_destinatario: number; destinatario: string; rol_destinatario: string;
  usua_id_creador: number; creador: string;
  usua_id_respuesta: number | null; respondio: string | null;
  lote_ids: number[]; lotes: string[]; lotes_descripcion?: string[];
  documento?: string | null; documento_bytes?: number | null;
  plan_id_origen: string | null;
}

export const ESTADO_A_PANTALLA: Record<ApiEstadoPlanificacion, PlanningStatus> = {
  pendiente: 'Pendiente', aceptada: 'Aceptada', rechazada: 'Rechazada', completada: 'Completada',
};
export const PANTALLA_A_ESTADO = Object.fromEntries(Object.entries(ESTADO_A_PANTALLA).map(([k, v]) => [v, k])) as Record<PlanningStatus, ApiEstadoPlanificacion>;

const hora = (t: string | null) => (t ? t.slice(0, 5) : null);
/** Tamaño legible del documento (1 decimal, coma decimal). */
export function tamano(bytes: number | null | undefined): string {
  if (bytes == null) return '';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  return kb < 1024 ? `${kb.toFixed(1).replace('.', ',')} KB` : `${(kb / 1024).toFixed(1).replace('.', ',')} MB`;
}

export function toPlanning(p: ApiPlanificacion): ProducerPlanning {
  const status = ESTADO_A_PANTALLA[p.plan_estado];
  if (!status) throw new ApiError('El servidor envió un estado de planificación desconocido.', 500, p.plan_estado);
  const desde = hora(p.plan_hora_desde); const hasta = hora(p.plan_hora_hasta);
  const nombres = p.lotes_descripcion?.length === p.lote_ids.length ? p.lotes_descripcion : p.lotes;
  return {
    id: p.plan_id, kind: p.tipo, activity: p.plan_actividad,
    date: p.plan_fecha_inicio, dateEnd: p.plan_fecha_fin ?? undefined,
    schedule: desde && hasta ? `${desde} – ${hasta}` : desde ?? hasta ?? undefined,
    // Ids numéricos de la BD como texto: así se comparan con `SessionUser.id` (= String(usua_id)).
    recipientId: String(p.usua_id_destinatario), recipientName: p.destinatario,
    recipientRole: p.tipo === 'tecnico' ? 'técnico' : 'productor',
    createdById: String(p.usua_id_creador), createdByName: p.creador,
    status,
    rejectionReason: p.plan_motivo_rechazo ?? undefined,
    respondedAt: p.plan_respondida_en ?? undefined,
    lotIds: p.lote_ids.map(String), lotNames: nombres,
    document: p.documento ? { name: p.documento, size: tamano(p.documento_bytes) } : undefined,
    observations: p.plan_observaciones ?? undefined,
    responseNote: p.plan_observacion_respuesta ?? undefined,
    respondedBy: p.respondio ?? undefined,
    createdAt: p.plan_creada_en,
  };
}
