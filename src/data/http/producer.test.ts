import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  aNumero, decimalTexto, httpProducer, toApplication, toHarvest, toLotOption, toNuevaAplicacion, toNuevaCosecha, toNuevaVersionCosecha, toUnit,
  type ApiAplicacion, type ApiCosecha,
} from './producer';
import { ApiError } from './client';
import { UUID_RE, uuidV7 } from '@/core/utils/registro';

/* Ejemplos con la forma exacta de los esquemas `Aplicacion` y `Cosecha` del OpenAPI (decimales como texto). */
const APLI: ApiAplicacion = {
  apli_id: '0193a0b4-0000-7000-8000-000000000001', apli_registro_id: '0193a0b4-0000-7000-8000-0000000000a1', apli_version: 1,
  lote_id: 11, lote_descripcion: 'Lote 1 · Norte', prof_id: null, producto: 'Spinosad',
  apli_dosis: '2.50', dosis_unidad: 'mL/L', apli_area_tratada: '1.2000', area_unidad: 'ha',
  responsable: 'Ana Productora', apli_observaciones: null, linaje: 'autorreporte',
  t_observacion: '2026-12-01T12:00:00-05:00', t_captura: '2026-12-01T17:05:00Z', t_sincronizacion: '2026-12-01T17:05:00Z', anulada: false,
};
const COSE: ApiCosecha = {
  cose_id: '0193a0b4-0000-7000-8000-000000000002', cose_registro_id: '0193a0b4-0000-7000-8000-0000000000c1', cose_version: 2,
  lote_id: 11, lote_descripcion: 'Lote 1 · Norte', cose_fecha_esperada: '2027-01-15', cose_volumen_esperado: '1200.000',
  cose_fecha_real: null, cose_volumen_real: null, unidad: 'kg', cose_metodo_registro: null, cose_observaciones: null,
  linaje: 'autorreporte', t_observacion: '2026-12-02T09:00:00-05:00', anulada: false,
};

describe('adaptador de aplicaciones (Aplicacion → Application)', () => {
  it('traduce los campos oficiales y convierte los decimales', () => {
    const a = toApplication(APLI);
    expect(a).toMatchObject({
      id: APLI.apli_id, registroId: APLI.apli_registro_id, version: 1, lotId: '11', lotLabel: 'Lote 1 · Norte',
      at: APLI.t_observacion, productId: null, product: 'Spinosad', dose: 2.5, doseUnit: 'mL/L', area: 1.2, areaUnit: 'ha',
      responsible: 'Ana Productora', note: null, lineage: 'Autoreporte', voided: false,
    });
  });
  it('conserva null en los opcionales y el id del producto del catálogo como texto', () => {
    const a = toApplication({ ...APLI, prof_id: 7, responsable: null, linaje: 'inspeccion_oficial' });
    expect(a.productId).toBe('7'); expect(a.responsible).toBeNull(); expect(a.lineage).toBe('Inspección oficial');
  });
  it('un decimal ilegible es un error, no un NaN silencioso', () => {
    expect(() => toApplication({ ...APLI, apli_dosis: 'abc' })).toThrow(ApiError);
  });
});

describe('adaptador de cosechas (Cosecha → Harvest)', () => {
  it('traduce la cosecha abierta con real en null', () => {
    expect(toHarvest(COSE)).toMatchObject({
      registroId: COSE.cose_registro_id, version: 2, lotId: '11', expectedDate: '2027-01-15', expectedVolume: 1200,
      actualDate: null, actualVolume: null, unit: 'kg', lineage: 'Autoreporte', voided: false,
    });
  });
  it('convierte el volumen real cuando existe', () => {
    const h = toHarvest({ ...COSE, cose_fecha_real: '2027-01-20', cose_volumen_real: '1150.5' });
    expect(h.actualDate).toBe('2027-01-20'); expect(h.actualVolume).toBe(1150.5);
  });
});

describe('catálogos y lotes', () => {
  it('unidad_medida: símbolo y magnitud vienen en atributos; el id es el oficial', () => {
    expect(toUnit({ id: 3, descripcion: 'mililitro por litro', codigo: null, activo: true, atributos: { unid_simbolo: 'mL/L', unid_magnitud: 'concentracion' } }))
      .toEqual({ id: '3', symbol: 'mL/L', name: 'mililitro por litro', magnitude: 'concentracion' });
  });
  it('sin atributos usa la descripción como símbolo (no inventa unidades)', () => {
    expect(toUnit({ id: 1, descripcion: 'kilogramo' })).toEqual({ id: '1', symbol: 'kilogramo', name: 'kilogramo', magnitude: '' });
  });
  it('lote: id, nombre y área', () => {
    expect(toLotOption({ lote_id: 11, lote_descripcion: 'Lote 1', lote_area: 2 })).toEqual({ id: '11', name: 'Lote 1', areaHa: 2 });
    expect(toLotOption({ lote_id: 12, lote_descripcion: 'Lote 2', lote_area: null }).areaHa).toBeNull();
  });
});

describe('decimales', () => {
  it('normaliza la coma decimal y rechaza lo que no es número', () => {
    expect(decimalTexto('2,5')).toBe('2.5'); expect(decimalTexto(' 10 ')).toBe('10'); expect(decimalTexto('.5')).toBe('0.5');
    expect(decimalTexto('-1')).toBeNull(); expect(decimalTexto('1e3')).toBeNull(); expect(decimalTexto('')).toBeNull(); expect(decimalTexto(null)).toBeNull();
  });
  it('aNumero acepta texto y número', () => { expect(aNumero('0.3600', 'x')).toBe(0.36); expect(aNumero(4, 'x')).toBe(4); });
});

describe('NuevaAplicacion (POST /aplicaciones)', () => {
  const base = { registroId: uuidV7(), lotId: '11', observedAt: '2026-12-01T12:00:00-05:00', dose: '2,5', doseUnitId: '3', area: '1.2', areaUnitId: '2', responsibleName: ' Ana ' };

  it('producto en texto libre: todos los obligatorios del contrato con sus tipos', () => {
    const b = toNuevaAplicacion({ ...base, productText: ' Spinosad ' });
    expect(b).toEqual({
      apli_registro_id: base.registroId, lote_id: 11, prof_id: null, apli_producto_texto: 'Spinosad',
      apli_dosis: '2.5', apli_dosis_uni_id: 3, apli_area_tratada: '1.2', apli_area_uni_id: 2,
      pers_cc_responsable: null, apli_responsable_nombre: 'Ana', apli_observaciones: null, t_observacion: '2026-12-01T12:00:00-05:00',
    });
    expect(b.apli_registro_id).toMatch(UUID_RE);
    expect(b.t_observacion).toMatch(/[+-]\d{2}:\d{2}$/);
  });
  it('producto del catálogo: prof_id numérico y sin texto', () => {
    const b = toNuevaAplicacion({ ...base, productId: '7', productText: 'ignorado' });
    expect(b.prof_id).toBe(7); expect(b.apli_producto_texto).toBeNull();
  });
  it('rechaza dosis o área no positivas, producto o responsable ausentes e ids no numéricos', () => {
    expect(() => toNuevaAplicacion({ ...base, productText: 'x', dose: '0' })).toThrow(/dosis/);
    expect(() => toNuevaAplicacion({ ...base, productText: 'x', area: '-1' })).toThrow(/área/);
    expect(() => toNuevaAplicacion({ ...base })).toThrow(/producto/);
    expect(() => toNuevaAplicacion({ ...base, productText: 'x', responsibleName: '  ' })).toThrow(/responsable/);
    expect(() => toNuevaAplicacion({ ...base, productText: 'x', lotId: 'L-11' })).toThrow(ApiError);
  });
});

describe('NuevaCosecha (POST /cosechas)', () => {
  const base = { registroId: uuidV7(), lotId: '11', observedAt: '2026-12-05T10:00:00-05:00', expectedDate: '2027-01-15', expectedVolume: '1200', volumeUnitId: '1' };
  it('solo cosecha esperada: la real viaja en null', () => {
    expect(toNuevaCosecha(base)).toEqual({
      cose_registro_id: base.registroId, lote_id: 11, cose_fecha_esperada: '2027-01-15', cose_volumen_esperado: '1200',
      cose_fecha_real: null, cose_volumen_real: null, cose_volumen_uni_id: 1, cose_metodo_registro: null, cose_observaciones: null,
      t_observacion: base.observedAt,
    });
  });
  it('fecha y volumen reales van juntos', () => {
    expect(toNuevaCosecha({ ...base, actualDate: '2026-12-01', actualVolume: '1100,5' })).toMatchObject({ cose_fecha_real: '2026-12-01', cose_volumen_real: '1100.5' });
    expect(() => toNuevaCosecha({ ...base, actualDate: '2026-12-01' })).toThrow(/juntos/);
    expect(() => toNuevaCosecha({ ...base, actualVolume: '5' })).toThrow(/juntos/);
  });
});

describe('NuevaVersionAutorreporte (POST /cosechas/{registro_id}/versiones)', () => {
  it('registrar la cosecha real es una corrección con version_esperada y columnas oficiales', () => {
    expect(toNuevaVersionCosecha({ registroId: 'r', expectedVersion: 2, action: 'corregir', reason: ' Cosecha terminada ', changes: { actualDate: '2027-01-20', actualVolume: '1150,5' } }))
      .toEqual({ accion: 'corregir', version_esperada: 2, motivo: 'Cosecha terminada', cambios: { cose_fecha_real: '2027-01-20', cose_volumen_real: '1150.5' } });
  });
  it('anular no lleva cambios', () => {
    expect(toNuevaVersionCosecha({ registroId: 'r', expectedVersion: 1, action: 'anular', reason: 'Registro duplicado', changes: { actualDate: 'x' } }).cambios).toEqual({});
  });
  it('valida motivo (5–500), versión y que haya cambios', () => {
    expect(() => toNuevaVersionCosecha({ registroId: 'r', expectedVersion: 1, action: 'corregir', reason: 'ok', changes: { actualDate: '2027-01-20' } })).toThrow(/motivo/);
    expect(() => toNuevaVersionCosecha({ registroId: 'r', expectedVersion: 0, action: 'corregir', reason: 'Motivo válido', changes: { actualDate: '2027-01-20' } })).toThrow(/Versión/);
    expect(() => toNuevaVersionCosecha({ registroId: 'r', expectedVersion: 1, action: 'corregir', reason: 'Motivo válido', changes: {} })).toThrow(/cambio/);
  });
});

/* ------------------------------------------------------------------ repositorio contra fetch simulado */
const json = (status: number, body: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });

describe('httpProducer', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => { fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('aplicaciones: todas las páginas, filtro lote_id en el servidor, sin anuladas y la más reciente primero', async () => {
    const vieja = { ...APLI, apli_registro_id: 'r-vieja', t_observacion: '2026-11-01T12:00:00-05:00' };
    const anulada = { ...APLI, apli_registro_id: 'r-anulada', anulada: true };
    fetchMock
      .mockResolvedValueOnce(json(200, { items: [vieja], siguiente: 'c1' }))
      .mockResolvedValueOnce(json(200, { items: [APLI, anulada], siguiente: null }));
    const r = await httpProducer.applications('11');
    expect(r.map(a => a.registroId)).toEqual([APLI.apli_registro_id, 'r-vieja']);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/aplicaciones?lote_id=11');
  });

  it('cosechas: lista vacía es un estado válido', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { items: [], siguiente: null }));
    expect(await httpProducer.harvests()).toEqual([]);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/cosechas');
  });

  it('registerApplication envía NuevaAplicacion por POST y traduce la respuesta 201', async () => {
    fetchMock.mockResolvedValueOnce(json(201, APLI));
    const a = await httpProducer.registerApplication({ registroId: APLI.apli_registro_id, lotId: '11', observedAt: APLI.t_observacion, productText: 'Spinosad', dose: '2.5', doseUnitId: '3', area: '1.2', areaUnitId: '2', responsibleName: 'Ana' });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/aplicaciones'); expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toMatchObject({ apli_registro_id: APLI.apli_registro_id, lote_id: 11, apli_dosis_uni_id: 3, apli_area_uni_id: 2 });
    expect(a.dose).toBe(2.5);
  });

  it('un 422 del backend llega a la pantalla con su mensaje y código', async () => {
    fetchMock.mockResolvedValueOnce(json(422, { detail: 'El lote no estaba activo en esa fecha.', codigo: 'LOTE_INACTIVO' }));
    await expect(httpProducer.registerApplication({ registroId: uuidV7(), lotId: '11', observedAt: APLI.t_observacion, productText: 'x', dose: '1', doseUnitId: '3', area: '1', areaUnitId: '2', responsibleName: 'Ana' }))
      .rejects.toMatchObject({ status: 422, code: 'LOTE_INACTIVO', message: 'El lote no estaba activo en esa fecha.' });
  });

  it('el 422 de validación de FastAPI muestra el primer mensaje', async () => {
    fetchMock.mockResolvedValueOnce(json(422, { detail: [{ loc: ['body', 'apli_dosis'], msg: 'Input should be greater than 0' }] }));
    await expect(httpProducer.registerApplication({ registroId: uuidV7(), lotId: '11', observedAt: APLI.t_observacion, productText: 'x', dose: '1', doseUnitId: '3', area: '1', areaUnitId: '2', responsibleName: 'Ana' }))
      .rejects.toMatchObject({ status: 422 });
  });

  it('versionHarvest usa /cosechas/{registro_id}/versiones y expone el 412 de concurrencia', async () => {
    fetchMock.mockResolvedValueOnce(json(412, { detail: 'El registro cambió: la versión vigente es la 3.', codigo: 'VERSION_DESACTUALIZADA' }));
    await expect(httpProducer.versionHarvest({ registroId: COSE.cose_registro_id, expectedVersion: 2, action: 'corregir', reason: 'Cosecha terminada', changes: { actualDate: '2027-01-20', actualVolume: '1150' } }))
      .rejects.toMatchObject({ status: 412, code: 'VERSION_DESACTUALIZADA' });
    expect(fetchMock.mock.calls[0][0]).toBe(`/api/v1/cosechas/${COSE.cose_registro_id}/versiones`);
  });

  it('units y products leen los catálogos oficiales (no «productos») y descartan los inactivos', async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, [{ id: 1, descripcion: 'kilogramo', atributos: { unid_simbolo: 'kg', unid_magnitud: 'masa' } }]))
      .mockResolvedValueOnce(json(200, [{ id: 7, descripcion: 'Spinosad', activo: true }, { id: 8, descripcion: 'Retirado', activo: false }]));
    expect(await httpProducer.units()).toEqual([{ id: '1', symbol: 'kg', name: 'kilogramo', magnitude: 'masa' }]);
    expect(await httpProducer.products()).toEqual([{ id: '7', name: 'Spinosad' }]);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/catalogos/unidad_medida');
    expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/catalogos/producto_fitosanitario');
  });
});
