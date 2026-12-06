/**
 * Lógica sin React de PW05 (historial) y PW07 (planificaciones) del productor: filtros que se envían al
 * servidor, claves de consulta, permisos de respuesta y validación del rechazo. Pruebas en `views.test.ts`.
 */
import type { QueryClient } from '@tanstack/react-query';
import type { ActivityFilters, ActivityEntryKind, PlanningStatus, ProducerPlanning } from '@/data/models/types';
import { isoConZona } from '@/core/utils/registro';

/* ------------------------------------------------------------------ PW05 historial */
export const KIND_LABEL: Record<ActivityEntryKind, string> = {
  vigilancia: 'Visita del técnico', aplicacion: 'Aplicación', cosecha: 'Cosecha', correccion: 'Corrección', hallazgo: 'Hallazgo', etapa: 'Etapa del cultivo',
};
export type KindTab = 'todo' | ActivityEntryKind;
export const KIND_TABS: { value: KindTab; label: string }[] = [
  { value: 'todo', label: 'Todo' }, { value: 'vigilancia', label: 'Visitas del técnico' }, { value: 'aplicacion', label: 'Aplicaciones' },
  { value: 'cosecha', label: 'Cosecha' }, { value: 'correccion', label: 'Correcciones' }, { value: 'hallazgo', label: 'Hallazgos' }, { value: 'etapa', label: 'Etapa' },
];
export type Period = 'todo' | '7' | '30';

/** Inicio (00:00 local, con zona) del día que está `dias` días antes de `ahora`. */
export function inicioDeDiaHace(dias: number, ahora: Date = new Date()): string {
  return isoConZona(new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() - dias, 0, 0, 0));
}

/** Selección de la pantalla → filtros de GET /actividad (los aplica el servidor). */
export function historyFilters(ui: { lot: string; period: Period; kind: KindTab }, ahora: Date = new Date()): ActivityFilters {
  const f: ActivityFilters = {};
  if (ui.lot) f.lotId = ui.lot;
  if (ui.kind !== 'todo') f.kind = ui.kind;
  if (ui.period !== 'todo') f.since = inicioDeDiaHace(Number(ui.period), ahora);
  return f;
}
export const historyKey = (f: ActivityFilters) => ['pHistory', f] as const;

/* ------------------------------------------------------------------ PW07 planificaciones */
export const STATUS_TABS: { value: '' | PlanningStatus; label: string }[] = [
  { value: '', label: 'Todas' }, { value: 'Pendiente', label: 'Pendientes' }, { value: 'Aceptada', label: 'Aceptadas' },
  { value: 'Rechazada', label: 'Rechazadas' }, { value: 'Completada', label: 'Completadas' },
];
export const planningKeys = {
  list: (status?: PlanningStatus) => ['producerPlannings', status ?? 'todas'] as const,
  detail: (id: string) => ['producerPlanning', id] as const,
};

/**
 * Solo el destinatario responde una planificación pendiente dirigida a un productor. Los dos ids son
 * texto: `SessionUser.id` = String(usua_id) y `recipientId` = String(usua_id_destinatario).
 */
export const canRespond = (p: Pick<ProducerPlanning, 'status' | 'kind' | 'recipientId'>, userId: string | undefined) =>
  p.status === 'Pendiente' && p.kind === 'productor' && !!userId && p.recipientId === String(userId);

/** Esquema `Rechazo.motivo`: 10 a 500 caracteres. Devuelve el error o null. */
export function validateRejection(reason: string): string | null {
  const t = reason.trim();
  if (t.length < 10) return 'El motivo debe tener al menos 10 caracteres.';
  if (t.length > 500) return 'El motivo admite hasta 500 caracteres.';
  return null;
}

/** Tras responder: lista y detalle del productor, la vista compartida de planificaciones e inicio. */
export function invalidateAfterResponse(qc: QueryClient, id: string) {
  return Promise.all([['producerPlannings'], planningKeys.detail(id), ['plannings'], ['planning', id]].map(k => qc.invalidateQueries({ queryKey: [...k] })));
}
