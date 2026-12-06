import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { httpProducer, toActividadQuery, toActivity, toCropSummary, toOwnProfile, type ApiEntradaActividad, type ApiPerfilPropio } from './producer';
import { ApiError } from './client';
import { PLAN } from './planning.test';

const json = (status: number, body: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });

const ACT: ApiEntradaActividad = {
  lote_id: 11, lote_descripcion: 'Lote 1 · Norte', tipo: 'vigilancia', registro_id: '0193a0b4-0000-7000-8000-0000000000b1',
  t_observacion: '2026-12-03T09:15:00-05:00', usua_id: 1, autor: 'Tomás Técnico', rol_autor: 'TECNICO', linaje: 'inspeccion_oficial',
  titulo: 'Visita de vigilancia', detalle: '3 trampas leídas',
};
const PERFIL: ApiPerfilPropio = {
  usua_id: 2, nombre: 'Ana Productora', usuario: 'ana.prueba', correo: 'ana@example.org', telefono: '3001234567',
  rol: 'PRODUCTOR', rol_descripcion: 'Productor', foto_arch_id: null, foto_url: null, actualizado_en: '2026-11-30T10:00:00-05:00',
};

describe('adaptador de actividad (EntradaActividad → ActivityEntry)', () => {
  it('traduce tipo, título, detalle, autor, rol, lote, fecha y linaje', () => {
    expect(toActivity(ACT)).toEqual({
      key: `vigilancia:${ACT.registro_id}:11:${ACT.t_observacion}`, registroId: ACT.registro_id, kind: 'vigilancia', at: ACT.t_observacion,
      lotId: '11', lotLabel: 'Lote 1 · Norte', title: 'Visita de vigilancia', detail: '3 trampas leídas',
      author: 'Tomás Técnico', authorRole: 'Técnico', authorId: '1', lineage: 'Inspección oficial',
    });
  });
  it('un rol desconocido se muestra tal cual (no se inventa)', () => { expect(toActivity({ ...ACT, rol_autor: 'OTRO' }).authorRole).toBe('OTRO'); });
  it('detalle null y autorreporte', () => {
    const a = toActivity({ ...ACT, tipo: 'aplicacion', detalle: null, linaje: 'autorreporte' });
    expect(a.detail).toBeNull(); expect(a.lineage).toBe('Autoreporte');
  });
  it('la misma visita en dos lotes produce claves de fila distintas', () => {
    expect(toActivity(ACT).key).not.toBe(toActivity({ ...ACT, lote_id: 12 }).key);
  });
  it('un tipo fuera del contrato es un error', () => { expect(() => toActivity({ ...ACT, tipo: 'otro' as never })).toThrow(ApiError); });
  it('filtros de pantalla → parámetros del servidor', () => {
    expect(toActividadQuery({ lotId: '11', kind: 'cosecha', lineage: 'Autoreporte', since: '2026-11-28T00:00:00-05:00' }))
      .toEqual({ lote_id: 11, tipo: 'cosecha', linaje: 'autorreporte', desde: '2026-11-28T00:00:00-05:00', hasta: undefined });
    expect(toActividadQuery()).toEqual({ lote_id: undefined, tipo: undefined, linaje: undefined, desde: undefined, hasta: undefined });
  });
});

describe('perfil y cultivo', () => {
  it('perfil con datos reales', () => {
    expect(toOwnProfile(PERFIL)).toEqual({ id: '2', name: 'Ana Productora', username: 'ana.prueba', email: 'ana@example.org', phone: '3001234567', role: 'PRODUCTOR', roleLabel: 'Productor', photoUrl: null, updatedAt: PERFIL.actualizado_en });
  });
  it('perfil con campos null (sin correo, teléfono, foto ni fecha)', () => {
    const p = toOwnProfile({ ...PERFIL, correo: null, telefono: null, actualizado_en: null, foto_url: undefined });
    expect(p).toMatchObject({ email: null, phone: null, updatedAt: null, photoUrl: null });
  });
  it('resumen del cultivo con vigilancia_activa', () => {
    expect(toCropSummary({ cultivo: 'Durazno', vigilancia_activa: true, lotes_revisados: 5, ultima_visita: null, ultima_aplicacion: null, ultimo_mtd: null, lotes: [{}, {}] }))
      .toEqual({ crop: 'Durazno', surveillanceActive: true, lotCount: 2, trapsReviewed: 5, lastVisit: null, lastApplication: null });
  });
});

describe('httpProducer: historial, perfil y planificaciones', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => { fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('historial: filtros en el servidor y todas las páginas', async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, { items: [ACT], siguiente: 'c1' }))
      .mockResolvedValueOnce(json(200, { items: [{ ...ACT, lote_id: 12 }], siguiente: null }));
    const r = await httpProducer.history({ lotId: '11', kind: 'vigilancia', since: '2026-11-28T00:00:00-05:00' });
    expect(r).toHaveLength(2);
    const url = new URL(fetchMock.mock.calls[0][0] as string, 'http://x');
    expect(url.pathname).toBe('/api/v1/actividad');
    expect(Object.fromEntries(url.searchParams)).toEqual({ lote_id: '11', tipo: 'vigilancia', desde: '2026-11-28T00:00:00-05:00' });
    expect(fetchMock.mock.calls[1][0]).toContain('cursor=c1');
  });

  it('historial vacío es un estado válido', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { items: [], siguiente: null }));
    expect(await httpProducer.history()).toEqual([]);
  });

  it('historial de un lote no visible: 404 del backend', async () => {
    fetchMock.mockResolvedValueOnce(json(404, { detail: 'El lote no existe o no es visible para usted.', codigo: 'LOTE_NO_ENCONTRADO' }));
    await expect(httpProducer.history({ lotId: '21' })).rejects.toMatchObject({ status: 404, code: 'LOTE_NO_ENCONTRADO' });
  });

  it('perfil: GET /yo/perfil', async () => {
    fetchMock.mockResolvedValueOnce(json(200, PERFIL));
    expect((await httpProducer.profile()).name).toBe('Ana Productora');
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/yo/perfil');
  });

  it('cultivo: un 501 del servidor llega como ApiError 501 (la pantalla lo muestra como no disponible)', async () => {
    fetchMock.mockResolvedValueOnce(json(501, { detail: 'Funcionalidad pendiente', codigo: 'NO_IMPLEMENTADO' }));
    await expect(httpProducer.cropSummary()).rejects.toMatchObject({ status: 501 });
  });

  it('planificaciones: bandeja «recibidas» y estado en el servidor, con paginación', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { items: [PLAN], siguiente: null }));
    const r = await httpProducer.plannings({ status: 'Pendiente' });
    expect(r[0].status).toBe('Pendiente');
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/planificaciones?bandeja=recibidas&estado=pendiente');
  });

  it('aceptar envía {observacion: null} y devuelve el estado nuevo', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { ...PLAN, plan_estado: 'aceptada' }));
    const p = await httpProducer.respondPlanning(PLAN.plan_id, 'Aceptada');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`/api/v1/planificaciones/${PLAN.plan_id}/aceptacion`);
    expect(JSON.parse(init.body as string)).toEqual({ observacion: null });
    expect(p.status).toBe('Aceptada');
  });

  it('rechazar envía {motivo} recortado; un motivo corto no sale del cliente', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { ...PLAN, plan_estado: 'rechazada', plan_motivo_rechazo: 'No puedo ese día por cosecha' }));
    await httpProducer.respondPlanning(PLAN.plan_id, 'Rechazada', '  No puedo ese día por cosecha  ');
    expect(JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string)).toEqual({ motivo: 'No puedo ese día por cosecha' });
    await expect(httpProducer.respondPlanning(PLAN.plan_id, 'Rechazada', 'corto')).rejects.toThrow(/10 y 500/);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('responder dos veces: 409 PLANIFICACION_YA_RESPONDIDA con su mensaje', async () => {
    fetchMock.mockResolvedValueOnce(json(409, { detail: 'La planificación ya fue respondida.', codigo: 'PLANIFICACION_YA_RESPONDIDA' }));
    await expect(httpProducer.respondPlanning(PLAN.plan_id, 'Aceptada')).rejects.toMatchObject({ status: 409, code: 'PLANIFICACION_YA_RESPONDIDA', message: 'La planificación ya fue respondida.' });
  });
});
