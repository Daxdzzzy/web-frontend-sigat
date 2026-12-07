/**
 * Lógica sin React de PW05 (historial) y PW07 (planificaciones) del productor: filtros que se envían al
 * servidor, claves de consulta, permisos de respuesta y validación del rechazo. Pruebas en `views.test.ts`.
 */
import type { QueryClient } from '@tanstack/react-query';
import type { ActivityFilters, ActivityEntryKind, ExportConcept, LotStatus, PlanningStatus, ProducerPlanning, ThresholdContrast } from '@/data/models/types';
import { ApiError } from '@/data/http/client';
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

/* ------------------------------------------------------------------ PW01/PW02/PW02b cultivo y estado del lote */
export const cropKeys = {
  crop: ['cropLots'] as const,                       // misma clave que invalidan los autorreportes
  home: ['producerHome'] as const,
  lotStatus: (id: string) => ['lotStatus', id] as const,
  lotHistory: (id: string) => ['lotHistory', id] as const,
};

/** Etiquetas de los valores oficiales. `no_emitido` y la ausencia de concepto se distinguen; ninguno es apto/no apto. */
export const CONCEPT_LABEL: Record<ExportConcept, string> = { apto: 'Apto', no_apto: 'No apto', no_emitido: 'No emitido' };
export const conceptLabel = (c: ExportConcept | null) => (c ? CONCEPT_LABEL[c] : 'Sin concepto');
export const conceptTone = (c: ExportConcept | null): 'ok' | 'danger' | 'neutral' => (c === 'apto' ? 'ok' : c === 'no_apto' ? 'danger' : 'neutral');
export const CONTRAST_LABEL: Record<ThresholdContrast, string> = {
  por_debajo_umbral: 'Por debajo del umbral', igual_o_superior_umbral: 'Igual o superior al umbral', sin_umbral: 'Sin umbral definido',
};

/**
 * MTD tal como lo entrega el servidor, con coma decimal y SIN redondear: redondear a 2 decimales
 * podría mostrar 0,196 como «0,20», justo el umbral de exportación.
 */
export const fMtdExacto = (n: number | null | undefined) => (n == null ? null : String(n).replace('.', ','));

/** Etapa: la derivada por el sistema manda; la declarada se informa si difiere. */
export function stageText(s: LotStatus['stage']): { value: string; note?: string } {
  const value = s.derived ?? s.declared ?? 'Sin determinar';
  if (s.discrepancy && s.declared) return { value, note: `Declarada: ${s.declared} (no coincide con la calculada)` };
  if (s.derived) return { value, note: 'Calculada por el sistema con la fecha de siembra' };
  return { value };
}

/** El servidor aún no implementa el recurso (p. ej. /productor/cultivo en `develop`). Los reintentos los decide
 * el QueryClient global (main.tsx): no reintenta 4xx ni 501. */
export const isNotImplemented = (e: unknown) => e instanceof ApiError && e.status === 501;

/* ------------------------------------------------------------------ consultas sin conexión */
/**
 * Sin conexión, TanStack Query PAUSA la consulta (fetchStatus «paused»): no hay datos ni error y el
 * componente compartido `Q` lo muestra como «Ocurrió un error.». Para el productor se distingue ese caso.
 */
export const sinConexion = (q: { fetchStatus: string; data: unknown }) => q.fetchStatus === 'paused' && q.data === undefined;

/* ------------------------------------------------------------------ PW06: cambio de contraseña */
export interface PasswordForm { current: string; next: string; confirm: string }
/**
 * Reglas de `CambioContrasena` y del servicio: nueva de 10 a 256 caracteres, distinta del usuario y del
 * correo. Además, en el cliente: confirmación igual y distinta de la actual. No se recortan espacios:
 * la contraseña se envía tal cual la escribió la persona.
 */
export function validatePasswordChange(f: PasswordForm, cuenta: { username?: string; email?: string | null }): Record<string, string> {
  const e: Record<string, string> = {};
  if (!f.current) e.current = 'Escribe tu contraseña actual.';
  if (f.next.length < 10) e.next = 'La contraseña nueva debe tener al menos 10 caracteres.';
  else if (f.next.length > 256) e.next = 'La contraseña nueva admite hasta 256 caracteres.';
  else if (f.current && f.next === f.current) e.next = 'La contraseña nueva debe ser distinta de la actual.';
  else if ([cuenta.username, cuenta.email].some(x => x && x.trim().toLowerCase() === f.next.trim().toLowerCase())) e.next = 'La contraseña no puede ser igual a tu usuario ni a tu correo.';
  if (!e.next && f.confirm !== f.next) e.confirm = 'La confirmación no coincide con la contraseña nueva.';
  return e;
}
