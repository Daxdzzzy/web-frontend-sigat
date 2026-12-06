import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { canRespond, historyFilters, historyKey, inicioDeDiaHace, invalidateAfterResponse, planningKeys, validateRejection } from './views';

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
