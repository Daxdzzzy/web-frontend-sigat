import { describe, expect, it } from 'vitest';
import { tamano, toPlanning, type ApiPlanificacion } from './planning';
import { ApiError } from './client';

/* Forma de `Planificacion` del OpenAPI. */
export const PLAN: ApiPlanificacion = {
  plan_id: '0193a0b4-0000-7000-8000-0000000000f1', tipo: 'productor', plan_actividad: 'Monitoreo de trampas', plan_estado: 'pendiente',
  plan_fecha_inicio: '2026-12-10', plan_fecha_fin: null, plan_hora_desde: '08:00:00', plan_hora_hasta: '12:00:00',
  plan_observaciones: null, plan_creada_en: '2026-12-01T15:00:00Z', plan_respondida_en: null, plan_motivo_rechazo: null, plan_observacion_respuesta: null,
  usua_id_destinatario: 2, destinatario: 'Ana Productora', rol_destinatario: 'Productor',
  usua_id_creador: 4, creador: 'Gloria Agrónoma', usua_id_respuesta: null, respondio: null,
  lote_ids: [11, 12], lotes: ['L11', 'L12'], lotes_descripcion: ['Lote 1 · Norte', 'Lote 2 · Centro'],
  documento: null, documento_bytes: null, plan_id_origen: null,
};

describe('adaptador de planificación (Planificacion → ProducerPlanning)', () => {
  it('traduce estado, fechas, horario, creador, destinatario y lotes', () => {
    expect(toPlanning(PLAN)).toMatchObject({
      id: PLAN.plan_id, kind: 'productor', activity: 'Monitoreo de trampas', status: 'Pendiente',
      date: '2026-12-10', dateEnd: undefined, schedule: '08:00 – 12:00',
      recipientId: '2', recipientName: 'Ana Productora', recipientRole: 'productor',
      createdById: '4', createdByName: 'Gloria Agrónoma',
      lotIds: ['11', '12'], lotNames: ['Lote 1 · Norte', 'Lote 2 · Centro'],
      rejectionReason: undefined, respondedAt: undefined, document: undefined, observations: undefined,
    });
  });

  it('el destinatario numérico se compara como texto con SessionUser.id', () => {
    expect(toPlanning(PLAN).recipientId).toBe(String(2));
    expect(typeof toPlanning(PLAN).recipientId).toBe('string');
  });

  it('rechazada: motivo, fecha y quién respondió', () => {
    const p = toPlanning({ ...PLAN, plan_estado: 'rechazada', plan_motivo_rechazo: 'No puedo ese día por cosecha', plan_respondida_en: '2026-12-02T10:00:00-05:00', usua_id_respuesta: 2, respondio: 'Ana Productora' });
    expect(p).toMatchObject({ status: 'Rechazada', rejectionReason: 'No puedo ese día por cosecha', respondedAt: '2026-12-02T10:00:00-05:00', respondedBy: 'Ana Productora' });
  });

  it('usa los códigos de lote si no vienen las descripciones y documenta el adjunto', () => {
    const p = toPlanning({ ...PLAN, lotes_descripcion: undefined, documento: 'instrucciones.pdf', documento_bytes: 1_572_864 });
    expect(p.lotNames).toEqual(['L11', 'L12']);
    expect(p.document).toEqual({ name: 'instrucciones.pdf', size: '1,5 MB' });
  });

  it('estado desconocido es un error del contrato', () => {
    expect(() => toPlanning({ ...PLAN, plan_estado: 'archivada' as never })).toThrow(ApiError);
  });

  it('tamaño legible', () => { expect(tamano(500)).toBe('500 B'); expect(tamano(2048)).toBe('2,0 KB'); expect(tamano(null)).toBe(''); });
});
