import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import type { Harvest, LotOption, MeasureUnit } from '@/data/models/types';
import { operacionPara } from '@/core/utils/registro';
import {
  areaUnits, defaultUnit, diasDesde, doseUnits, fingerprint, invalidateAfterSelfReport, producerKeys, toApplicationInput, toHarvestInput, toHarvestRealVersion,
  validateApplication, validateHarvest, validateHarvestReal, volumeUnits, type ApplicationForm, type HarvestForm,
} from './selfReport';

const UNITS: MeasureUnit[] = [
  { id: '1', symbol: 'kg', name: 'kilogramo', magnitude: 'masa' },
  { id: '2', symbol: 'ha', name: 'hectárea', magnitude: 'area' },
  { id: '3', symbol: 'mL/L', name: 'mililitro por litro', magnitude: 'concentracion' },
];
const LOTS: LotOption[] = [{ id: '11', name: 'Lote 1', areaHa: 2 }];
const TODAY = '2026-12-05';

describe('unidades del catálogo por campo', () => {
  it('filtra por magnitud y elige la preferida sin inventar ninguna', () => {
    expect(doseUnits(UNITS).map(u => u.symbol)).toEqual(['kg', 'mL/L']);
    expect(areaUnits(UNITS).map(u => u.symbol)).toEqual(['ha']);
    expect(volumeUnits(UNITS).map(u => u.symbol)).toEqual(['kg']);
    expect(defaultUnit(areaUnits(UNITS), 'ha')).toBe('2');
    expect(defaultUnit(doseUnits(UNITS), 'no-existe')).toBe('1');
    expect(defaultUnit([], 'kg')).toBe('');
  });
});

describe('días desde una aplicación (día local mostrado, no el día UTC)', () => {
  it('un instante de la noche local que en UTC ya es el día siguiente cuenta por su día local', () => {
    const hoy = new Date(2026, 11, 5, 22, 0);
    const nocheDel3 = new Date(2026, 11, 3, 21, 30).toISOString(); // en UTC-5 es 2026-12-04T02:30Z
    expect(diasDesde(nocheDel3, hoy)).toBe(2);
    expect(diasDesde(new Date(2026, 11, 5, 0, 5).toISOString(), hoy)).toBe(0);
    expect(diasDesde(new Date(2026, 11, 6, 9).toISOString(), hoy)).toBe(0); // nunca negativo
  });
});

const appForm = (o: Partial<ApplicationForm> = {}): ApplicationForm => ({
  lotId: '11', at: '2026-12-01', productMode: 'texto', productId: '', productText: 'Spinosad', dose: '2,5', doseUnitId: '3', area: '1.5', areaUnitId: '2', who: 'Ana', note: '', ...o,
});

describe('validación de PW03a', () => {
  const ctx = { today: TODAY, lots: LOTS, units: UNITS };
  it('un formulario completo no tiene errores', () => { expect(validateApplication(appForm(), ctx)).toEqual({}); });
  it('mantiene las reglas: fecha no futura, dosis y área > 0, área ≤ lote, responsable', () => {
    const e = validateApplication(appForm({ at: '2026-12-06', dose: '0', area: '3', who: ' ' }), ctx);
    expect(Object.keys(e).sort()).toEqual(['area', 'at', 'dose', 'who']);
    expect(e.area).toMatch(/2 ha/);
  });
  it('exige el producto según el modo (catálogo o texto, máx. 150)', () => {
    expect(validateApplication(appForm({ productMode: 'catalogo', productId: '' }), ctx).product).toBeDefined();
    expect(validateApplication(appForm({ productText: '' }), ctx).product).toBeDefined();
    expect(validateApplication(appForm({ productText: 'x'.repeat(151) }), ctx).product).toMatch(/150/);
  });
  it('exige unidades del catálogo', () => {
    expect(validateApplication(appForm({ doseUnitId: '' }), ctx).dose).toMatch(/unidad/);
    expect(validateApplication(appForm({ areaUnitId: '' }), ctx).area).toMatch(/unidad/);
  });
  it('no compara con el área del lote si la unidad no es ha', () => {
    expect(validateApplication(appForm({ area: '30', areaUnitId: '1' }), ctx).area).toBeUndefined();
  });
});

describe('entrada de PW03a e idempotencia', () => {
  it('reintentar el mismo contenido reutiliza registro_id; cambiarlo genera otro', () => {
    const f = appForm();
    const o1 = operacionPara(null, fingerprint(f), () => '2026-12-01T12:00:00-05:00');
    const o2 = operacionPara(o1, fingerprint({ ...f }), () => 'otro');
    expect(toApplicationInput(f, o2).registroId).toBe(o1.registroId);
    const o3 = operacionPara(o2, fingerprint(appForm({ dose: '3' })), () => 'otro');
    expect(o3.registroId).not.toBe(o1.registroId);
  });
  it('envía solo el producto del modo elegido', () => {
    const o = operacionPara(null, 'h', () => 't');
    expect(toApplicationInput(appForm({ productMode: 'catalogo', productId: '7' }), o)).toMatchObject({ productId: '7' });
    expect(toApplicationInput(appForm({ productMode: 'catalogo', productId: '7' }), o).productText).toBeUndefined();
    const texto = toApplicationInput(appForm(), o);
    expect(texto.productText).toBe('Spinosad'); expect('productId' in texto).toBe(false);
  });
});

const harvest = (o: Partial<Harvest> = {}): Harvest => ({
  id: 'v1', registroId: 'r1', version: 1, lotId: '11', lotLabel: 'Lote 1', expectedDate: '2027-01-15', expectedVolume: 1200,
  actualDate: null, actualVolume: null, unit: 'kg', method: null, note: null, lineage: 'Autoreporte', observedAt: '2026-12-01T09:00:00-05:00', voided: false, ...o,
});
const hvForm = (o: Partial<HarvestForm> = {}): HarvestForm => ({ lotId: '11', expectedDate: '2027-01-15', expectedVolume: '1200', unitId: '1', actualDate: '', actualVolume: '', ...o });

describe('validación de PW04a', () => {
  it('la cosecha esperada es obligatoria (contrato)', () => {
    const e = validateHarvest(hvForm({ expectedDate: '', expectedVolume: '' }), { today: TODAY, harvests: [] });
    expect(Object.keys(e).sort()).toEqual(['expectedDate', 'expectedVolume']);
  });
  it('fecha y volumen reales juntos y la real no futura', () => {
    expect(validateHarvest(hvForm({ actualDate: '2026-12-01' }), { today: TODAY, harvests: [] }).actualVolume).toBeDefined();
    expect(validateHarvest(hvForm({ actualVolume: '5' }), { today: TODAY, harvests: [] }).actualDate).toBeDefined();
    expect(validateHarvest(hvForm({ actualDate: '2026-12-09', actualVolume: '5' }), { today: TODAY, harvests: [] }).actualDate).toMatch(/futura/);
  });
  it('P-04: no permite otra cosecha abierta en el mismo lote', () => {
    expect(validateHarvest(hvForm(), { today: TODAY, harvests: [harvest()] }).lotId).toMatch(/abierta/);
    expect(validateHarvest(hvForm(), { today: TODAY, harvests: [harvest({ actualDate: '2026-11-01', actualVolume: 900 })] })).toEqual({});
  });
  it('arma la entrada con unidad del catálogo y sin real si no se indicó', () => {
    const i = toHarvestInput(hvForm(), operacionPara(null, 'h', () => '2026-12-05T10:00:00-05:00'));
    expect(i).toMatchObject({ lotId: '11', volumeUnitId: '1', observedAt: '2026-12-05T10:00:00-05:00' });
    expect(i.actualDate).toBeUndefined();
  });
});

describe('versionamiento de la cosecha (cosecha real)', () => {
  it('usa la versión vigente como version_esperada', () => {
    expect(toHarvestRealVersion(harvest({ version: 3 }), { actualDate: '2027-01-20', actualVolume: '1150', reason: ' Cosecha terminada ' }))
      .toEqual({ registroId: 'r1', expectedVersion: 3, action: 'corregir', reason: 'Cosecha terminada', changes: { actualDate: '2027-01-20', actualVolume: '1150' } });
  });
  it('exige fecha, volumen y motivo (5–500), y que haya cambios', () => {
    expect(Object.keys(validateHarvestReal({ actualDate: '', actualVolume: '', reason: 'no' }, { today: TODAY, harvest: harvest() })).sort())
      .toEqual(['actualDate', 'actualVolume', 'reason']);
    const igual = harvest({ actualDate: '2026-12-01', actualVolume: 1150 });
    expect(validateHarvestReal({ actualDate: '2026-12-01', actualVolume: '1150,0', reason: 'Sin cambios reales' }, { today: TODAY, harvest: igual }).actualVolume).toMatch(/cambios/);
  });
});

describe('actualización de listados después de guardar', () => {
  it('invalida el listado (todos los filtros) y las vistas que lo resumen', async () => {
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, 'invalidateQueries');
    await invalidateAfterSelfReport(qc, 'applications');
    expect(spy.mock.calls.map(c => c[0]?.queryKey)).toEqual([['applications'], ['cropLots'], ['producerHome'], ['lotStatus'], ['lotHistory'], ['pHistory']]);
  });
  it('la clave del listado es un prefijo de las consultas filtradas por lote', async () => {
    const qc = new QueryClient();
    qc.setQueryData(producerKeys.harvests('11'), []); qc.setQueryData(producerKeys.harvests(), []);
    await invalidateAfterSelfReport(qc, 'harvests');
    expect(qc.getQueryState(producerKeys.harvests('11'))?.isInvalidated).toBe(true);
    expect(qc.getQueryState(producerKeys.harvests())?.isInvalidated).toBe(true);
  });
});
