import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  httpProducer, toCropLot, toLotStatus, toProducerCrop, toProducerHome,
  type ApiCultivoProductor, type ApiLoteCultivo, type ApiResumenLote,
} from './producer';
import { ApiError } from './client';

/* Formas exactas de `LoteCultivo`, `CultivoProductor`, `InicioResumen` y `ResumenLote` (decimales como texto). */
const LOTE: ApiLoteCultivo = {
  lote_id: 11, lote_descripcion: 'Lote 1 · Norte', mtd: '0.3600', rango_trampas: '54518-602-001 a 54518-602-004',
  ultima_visita: '2026-12-03T14:00:00Z', ultima_aplicacion: '2026-12-04T17:00:00Z', cosecha_esperada: '2027-01-15',
  volumen_esperado: '1200.000', concepto: 'no_apto',
};
const CULTIVO: ApiCultivoProductor = {
  cultivo: 'Durazno', vigilancia_activa: true, lotes_revisados: 6, ultima_visita: '2026-12-03T14:00:00Z',
  ultima_aplicacion: '2026-12-04T17:00:00Z', ultimo_mtd: null,
  lotes: [LOTE, { ...LOTE, lote_id: 12, lote_descripcion: 'Lote 2 · Centro', mtd: null, rango_trampas: null, ultima_visita: null, ultima_aplicacion: null, cosecha_esperada: null, volumen_esperado: null, concepto: null }],
};
export const RESUMEN: ApiResumenLote = {
  lote_id: 11, lote_descripcion: 'Lote 1 · Norte', mtd: '0.1960',
  periodo_actual: { peri_inicio: '2026-12-01', peri_fin: '2026-12-07', peri_estado: 'abierto' },
  escenario: 'Erradicación', umbral: '0.2000', contraste: 'por_debajo_umbral', concepto: 'apto', concepto_fecha_efecto: '2026-12-08',
  inspecciones: 4, inspecciones_mes: 1, aplicaciones: 2, ultima_aplicacion: null, lecturas: 12, especimenes: 3,
  trampas_vigentes: 4, trampas_con_capturas: 1, ultima_visita: '2026-12-03T14:00:00Z',
  etapa: { derivada: 'Floración', declarada: null, declarada_el: null, discrepancia: false },
  ultima_cosecha: null, cosecha_esperada: '2027-01-15', rendimiento_estimado: null, rendimiento_real: null,
  hallazgos: 0, revision_pendiente: null,
  serie: [{ peri_id: 7, peri_inicio: '2026-12-01', peri_fin: '2026-12-07', mtd: '0.1960', moscas: 5, trampas: 4, dias_exposicion: '6', umbral: '0.2000', contraste: 'por_debajo_umbral', escenario: 'Erradicación' }],
};

describe('CultivoProductor → ProducerCrop (PW01/PW02)', () => {
  it('productor con varios lotes: campos reales y MTD de texto a número', () => {
    const c = toProducerCrop(CULTIVO);
    expect(c).toMatchObject({ crop: 'Durazno', surveillanceActive: true, trapsReviewed: 6, lastVisit: '2026-12-03T14:00:00Z' });
    expect(c.lots).toHaveLength(2);
    expect(c.lots[0]).toEqual({
      id: '11', name: 'Lote 1 · Norte', mtd: 0.36, trapRange: '54518-602-001 a 54518-602-004',
      lastVisit: '2026-12-03T14:00:00Z', lastApplication: '2026-12-04T17:00:00Z', expectedHarvest: '2027-01-15', expectedVolume: 1200, concept: 'no_apto',
    });
  });
  it('lote sin lecturas, sin concepto y sin fechas: todo null, nada inventado', () => {
    expect(toProducerCrop(CULTIVO).lots[1]).toEqual({ id: '12', name: 'Lote 2 · Centro', mtd: null, trapRange: null, lastVisit: null, lastApplication: null, expectedHarvest: null, expectedVolume: null, concept: null });
  });
  it('productor sin lotes: lista vacía válida', () => {
    expect(toProducerCrop({ ...CULTIVO, cultivo: null, vigilancia_activa: false, lotes_revisados: 0, lotes: [] })).toMatchObject({ crop: null, surveillanceActive: false, lots: [] });
  });
  it('no usa ultimo_mtd (no hay MTD general entre lotes)', () => {
    expect(toProducerCrop({ ...CULTIVO, ultimo_mtd: '0.5' })).not.toHaveProperty('lastMtd');
  });
  it('un arreglo en lugar del objeto (el fallo original de PW01) es un error de contrato, no un .map roto', () => {
    expect(() => toProducerCrop([LOTE] as never)).toThrow(ApiError);
    expect(() => toProducerCrop({ ...CULTIVO, lotes: undefined } as never)).toThrow(ApiError);
  });
  it('concepto no_emitido se conserva; un valor desconocido es error', () => {
    expect(toCropLot({ ...LOTE, concepto: 'no_emitido' }).concept).toBe('no_emitido');
    expect(() => toCropLot({ ...LOTE, concepto: 'quizas' as never })).toThrow(ApiError);
  });
});

describe('precisión institucional del MTD (6 decimales) en los adaptadores', () => {
  // Valores como los serializa el backend desde indice_mtd.indi_valor numeric(14,6).
  const cerca = ['0.199999', '0.200000', '0.200001', '0.000001', '0.666667'];
  it('toCropLot y toLotStatus conservan el valor exacto del servidor (sin truncar a 4 ni redondear)', () => {
    for (const v of cerca) {
      expect(toCropLot({ ...LOTE, mtd: v }).mtd).toBe(Number(v));
      expect(toLotStatus({ ...RESUMEN, mtd: v }).mtd).toBe(Number(v));
    }
    expect(toCropLot({ ...LOTE, mtd: '0.199999' }).mtd).toBeLessThan(0.2);
    expect(toCropLot({ ...LOTE, mtd: '0.200001' }).mtd).toBeGreaterThan(0.2);
  });
  it('la serie conserva valor, umbral y contraste tal como los calculó el servidor', () => {
    const p = toLotStatus({ ...RESUMEN, serie: [{ ...RESUMEN.serie[0], mtd: '0.199999', umbral: '0.2000', contraste: 'por_debajo_umbral' }] }).series[0];
    expect([p.mtd, p.threshold, p.contrast]).toEqual([0.199999, 0.2, 'por_debajo_umbral']);
  });
  it('el concepto y el contraste vienen del servidor: el adaptador no compara MTD con umbral', () => {
    // Un dato incoherente a propósito: el cliente NO lo «corrige» con su propia comparación.
    const s = toLotStatus({ ...RESUMEN, mtd: '0.250000', umbral: '0.2000', contraste: 'por_debajo_umbral', concepto: 'apto' });
    expect([s.contrast, s.concept]).toEqual(['por_debajo_umbral', 'apto']);
    expect(toCropLot({ ...LOTE, mtd: '0.250000', concepto: 'apto' }).concept).toBe('apto');
  });
});

describe('InicioResumen → ProducerHomeSummary', () => {
  it('usa el bloque productor y no expone ultimo_mtd', () => {
    const h = toProducerHome({ datos_al: '2026-12-05T22:00:00Z', rol: 'PRODUCTOR', productor: { lotes: 2, planificaciones_por_responder: 3, ultima_visita: null, ultimo_mtd: 0.4 } });
    expect(h).toEqual({ lots: 2, pendingPlannings: 3, lastVisit: null, dataAsOf: '2026-12-05T22:00:00Z' });
  });
  it('sin bloque productor es un error', () => { expect(() => toProducerHome({ datos_al: 'x', rol: 'PRODUCTOR', productor: null })).toThrow(ApiError); });
});

describe('ResumenLote → LotStatus (PW02b)', () => {
  it('copia escenario, contraste, concepto y umbral del servidor; MTD sin redondear', () => {
    const s = toLotStatus(RESUMEN);
    expect(s).toMatchObject({
      lotId: '11', lotName: 'Lote 1 · Norte', mtd: 0.196, scenario: 'Erradicación', threshold: 0.2, contrast: 'por_debajo_umbral',
      concept: 'apto', conceptEffectiveDate: '2026-12-08', period: { start: '2026-12-01', end: '2026-12-07', state: 'abierto' },
      stage: { derived: 'Floración', declared: null, declaredAt: null, discrepancy: false }, findings: 0, trapsActive: 4,
    });
    expect(s.series[0]).toEqual({ periodId: '7', start: '2026-12-01', end: '2026-12-07', mtd: 0.196, flies: 5, traps: 4, exposureDays: 6, threshold: 0.2, contrast: 'por_debajo_umbral', scenario: 'Erradicación' });
  });
  it('lote sin MTD, sin escenario, sin umbral y concepto no emitido', () => {
    const s = toLotStatus({ ...RESUMEN, mtd: null, escenario: null, umbral: null, contraste: null, concepto: 'no_emitido', concepto_fecha_efecto: null, periodo_actual: null, serie: [] });
    expect(s).toMatchObject({ mtd: null, scenario: null, threshold: null, contrast: null, concept: 'no_emitido', period: null, series: [] });
  });
  it('sin concepto en absoluto queda null (no se convierte en no_emitido)', () => {
    expect(toLotStatus({ ...RESUMEN, concepto: null }).concept).toBeNull();
  });
  it('etapa sin derivada (campo opcional del contrato)', () => {
    expect(toLotStatus({ ...RESUMEN, etapa: { declarada: 'Cuajado', declarada_el: '2026-11-01T00:00:00Z', discrepancia: true } }).stage)
      .toEqual({ derived: null, declared: 'Cuajado', declaredAt: '2026-11-01T00:00:00Z', discrepancy: true });
  });
});

/* ------------------------------------------------------------------ repositorio contra fetch simulado */
const json = (status: number, body: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });

describe('httpProducer: cultivo, inicio y estado del lote', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => { fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('crop: GET /productor/cultivo', async () => {
    fetchMock.mockResolvedValueOnce(json(200, CULTIVO));
    expect((await httpProducer.crop()).lots).toHaveLength(2);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/productor/cultivo');
  });
  it('crop: 501 (develop) llega como ApiError 501', async () => {
    fetchMock.mockResolvedValueOnce(json(501, { detail: 'Funcionalidad pendiente de implementar', codigo: 'NO_IMPLEMENTADO' }));
    await expect(httpProducer.crop()).rejects.toMatchObject({ status: 501 });
  });
  it('home: GET /yo/inicio', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { datos_al: 'x', rol: 'PRODUCTOR', productor: { lotes: 0, planificaciones_por_responder: 0, ultima_visita: null, ultimo_mtd: null } }));
    expect((await httpProducer.home()).lots).toBe(0);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/yo/inicio');
  });
  it('lotStatus: 404 de un lote ajeno con el mensaje del servidor', async () => {
    fetchMock.mockResolvedValueOnce(json(404, { detail: 'El lote no existe o no es visible para usted.', codigo: 'LOTE_NO_ENCONTRADO' }));
    await expect(httpProducer.lotStatus('21')).rejects.toMatchObject({ status: 404, code: 'LOTE_NO_ENCONTRADO', message: 'El lote no existe o no es visible para usted.' });
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/lotes/21/resumen');
  });
  it('lotStatus: 403 conserva su estado', async () => {
    fetchMock.mockResolvedValueOnce(json(403, { detail: 'No tiene permiso.', codigo: 'PROHIBIDO' }));
    await expect(httpProducer.lotStatus('11')).rejects.toMatchObject({ status: 403 });
  });
  it('lotStatus: un id no numérico no sale del cliente', async () => {
    await expect(httpProducer.lotStatus('../admin')).rejects.toBeInstanceOf(ApiError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('lotHistory: historial paginado del lote', async () => {
    const act = { lote_id: 11, lote_descripcion: 'Lote 1 · Norte', tipo: 'vigilancia', registro_id: 'r1', t_observacion: '2026-12-03T14:00:00Z', usua_id: 1, autor: 'Tomás', rol_autor: 'TECNICO', linaje: 'inspeccion_oficial', titulo: 'Visita', detalle: null };
    fetchMock
      .mockResolvedValueOnce(json(200, { items: [act], siguiente: 'c1' }))
      .mockResolvedValueOnce(json(200, { items: [{ ...act, registro_id: 'r2' }], siguiente: null }));
    const r = await httpProducer.lotHistory('11');
    expect(r.map(x => x.registroId)).toEqual(['r1', 'r2']);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/lotes/11/historial');
    expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/lotes/11/historial?cursor=c1');
  });
});
