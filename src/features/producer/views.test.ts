import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { canRespond, conceptLabel, conceptTone, fMtdExacto, historyFilters, historyKey, inicioDeDiaHace, invalidateAfterResponse, isNotImplemented, planningKeys, stageText, validateRejection } from './views';
import { ApiError } from '@/data/http/client';

describe('PW01/PW02/PW02b: presentación sin cálculos propios', () => {
  it('concepto: no_emitido y ausente se distinguen y ninguno parece apto/no apto', () => {
    expect(conceptLabel('apto')).toBe('Apto'); expect(conceptLabel('no_apto')).toBe('No apto');
    expect(conceptLabel('no_emitido')).toBe('No emitido'); expect(conceptLabel(null)).toBe('Sin concepto');
    expect(conceptTone('no_emitido')).toBe('neutral'); expect(conceptTone(null)).toBe('neutral');
  });
  it('MTD oficial de 6 decimales (indi_valor): se muestra completo, sin truncar ni redondear', () => {
    expect(fMtdExacto(0.199999)).toBe('0,199999');   // por debajo del umbral 0,2: nunca «0,2» ni «0,20»
    expect(fMtdExacto(0.200001)).toBe('0,200001');   // por encima: nunca «0,2»
    expect(fMtdExacto(0.2)).toBe('0,2');             // «0.200000» del servidor: el mismo valor, sin ceros finales
    expect(fMtdExacto(0.000001)).toBe('0,000001');   // menor valor positivo: sin notación científica
    expect(fMtdExacto(0.666667)).toBe('0,666667');
    expect(fMtdExacto(123.456789)).toBe('123,456789');
  });
  it('MTD sin redondear: 0,196 no se muestra como 0,20 (el umbral)', () => {
    expect(fMtdExacto(0.196)).toBe('0,196'); expect(fMtdExacto(0)).toBe('0'); expect(fMtdExacto(null)).toBeNull();
  });
  it('etapa: la derivada manda y la declarada se informa si difiere', () => {
    expect(stageText({ derived: 'Floración', declared: null, declaredAt: null, discrepancy: false }).value).toBe('Floración');
    expect(stageText({ derived: 'Floración', declared: 'Cuajado', declaredAt: null, discrepancy: true }).note).toMatch(/Cuajado/);
    expect(stageText({ derived: null, declared: null, declaredAt: null, discrepancy: false })).toEqual({ value: 'Sin determinar' });
  });
  it('reconoce el 501 de un recurso aún no implementado', () => {
    expect(isNotImplemented(new ApiError('x', 501))).toBe(true); expect(isNotImplemented(new ApiError('x', 404))).toBe(false); expect(isNotImplemented(new Error('x'))).toBe(false);
  });
});

describe('PW05: filtros del historial para el servidor', () => {
  const ahora = new Date(2026, 11, 5, 15, 30);
  it('sin selección no envía filtros', () => { expect(historyFilters({ lot: '', period: 'todo', kind: 'todo' }, ahora)).toEqual({}); });
  it('lote, tipo y período (desde el inicio del día, con zona)', () => {
    const f = historyFilters({ lot: '11', period: '7', kind: 'aplicacion' }, ahora);
    expect(f.lotId).toBe('11'); expect(f.kind).toBe('aplicacion');
    expect(f.since).toBe(inicioDeDiaHace(7, ahora));
    expect(f.since!.startsWith('2026-11-28T00:00:00')).toBe(true);
    expect(f.since).toMatch(/[+-]\d{2}:\d{2}$/);
  });
  it('la clave de consulta cambia con los filtros (no se mezcla caché)', () => {
    expect(historyKey({ lotId: '11' })).not.toEqual(historyKey({ lotId: '12' }));
    expect(historyKey({})[0]).toBe('pHistory');
  });
});

describe('PW07: quién puede responder', () => {
  const p = { status: 'Pendiente' as const, kind: 'productor' as const, recipientId: '2' };
  it('el destinatario (ids como texto) responde una pendiente', () => { expect(canRespond(p, '2')).toBe(true); });
  it('otro usuario, otra etapa, una actividad de técnico o sin sesión no responden', () => {
    expect(canRespond(p, '3')).toBe(false);
    expect(canRespond({ ...p, status: 'Aceptada' }, '2')).toBe(false);
    expect(canRespond({ ...p, kind: 'tecnico' }, '2')).toBe(false);
    expect(canRespond(p, undefined)).toBe(false);
  });
});

describe('PW07: motivo del rechazo (Rechazo.motivo 10–500)', () => {
  it('valida los límites sobre el texto recortado', () => {
    expect(validateRejection('   corto   ')).toMatch(/10/);
    expect(validateRejection('x'.repeat(10))).toBeNull();
    expect(validateRejection('x'.repeat(500))).toBeNull();
    expect(validateRejection('x'.repeat(501))).toMatch(/500/);
  });
});

describe('PW07: actualización de consultas tras responder', () => {
  it('invalida la lista del productor (todas las bandejas), el detalle y las vistas compartidas', async () => {
    const qc = new QueryClient();
    qc.setQueryData(planningKeys.list('Pendiente'), []); qc.setQueryData(planningKeys.list(), []); qc.setQueryData(planningKeys.detail('p1'), {});
    const spy = vi.spyOn(qc, 'invalidateQueries');
    await invalidateAfterResponse(qc, 'p1');
    expect(qc.getQueryState(planningKeys.list('Pendiente'))?.isInvalidated).toBe(true);
    expect(qc.getQueryState(planningKeys.list())?.isInvalidated).toBe(true);
    expect(qc.getQueryState(planningKeys.detail('p1'))?.isInvalidated).toBe(true);
    expect(spy.mock.calls.map(c => c[0]?.queryKey)).toContainEqual(['plannings']);
  });
});

describe('consultas sin conexión (PQ del productor)', () => {
  it('pausada sin datos = sin conexión; con datos previos o en curso, no', async () => {
    const { sinConexion } = await import('./views');
    expect(sinConexion({ fetchStatus: 'paused', data: undefined })).toBe(true);
    expect(sinConexion({ fetchStatus: 'paused', data: [] })).toBe(false);      // se siguen mostrando los datos
    expect(sinConexion({ fetchStatus: 'fetching', data: undefined })).toBe(false);
    expect(sinConexion({ fetchStatus: 'idle', data: undefined })).toBe(false);  // error real: lo muestra Q
  });
});
