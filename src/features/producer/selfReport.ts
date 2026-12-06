/**
 * Autorreportes del productor (PW03 aplicaciones, PW04 cosechas): claves de consulta, invalidación
 * tras guardar, validación de formularios y armado de las entradas para el repositorio.
 * Sin React: se prueba con Vitest (`selfReport.test.ts`).
 */
import type { QueryClient } from '@tanstack/react-query';
import type { Harvest, HarvestVersionInput, LotOption, MeasureUnit, NewApplicationInput, NewHarvestInput } from '@/data/models/types';
import { decimalTexto } from '@/data/http/producer';
import { fechaLocal } from '@/core/utils/registro';
import type { OperacionAlta } from '@/core/utils/registro';

/* ------------------------------------------------------------------ consultas */
export const producerKeys = {
  applications: (lotId?: string) => ['applications', lotId || 'todos'] as const,
  harvests: (lotId?: string) => ['harvests', lotId || 'todos'] as const,
  lotOptions: ['producer', 'lotOptions'] as const,
  units: ['producer', 'units'] as const,
  products: ['producer', 'products'] as const,
};

/**
 * Después de guardar un autorreporte se refrescan los listados del mismo tipo y las vistas que lo
 * resumen (inicio, cultivo, estado y línea de tiempo del lote, historial). Las claves son prefijos: cubren todos los filtros.
 */
export function invalidateAfterSelfReport(qc: QueryClient, kind: 'applications' | 'harvests') {
  return Promise.all([kind, 'cropLots', 'producerHome', 'lotStatus', 'lotHistory', 'pHistory'].map(k => qc.invalidateQueries({ queryKey: [k] })));
}

/* ------------------------------------------------------------------ unidades */
/** Unidades válidas para cada campo según su magnitud (catálogo `unidad_medida`). */
export const doseUnits = (us: MeasureUnit[]) => us.filter(u => ['concentracion', 'volumen', 'masa'].includes(u.magnitude));
export const areaUnits = (us: MeasureUnit[]) => us.filter(u => u.magnitude === 'area');
export const volumeUnits = (us: MeasureUnit[]) => us.filter(u => u.magnitude === 'masa' || u.magnitude === 'volumen');
/** Unidad por omisión: la del símbolo preferido si existe; si no, la primera. Nunca inventa una. */
export const defaultUnit = (us: MeasureUnit[], preferido?: string) => (us.find(u => u.symbol === preferido) ?? us[0])?.id ?? '';

/** Días transcurridos desde un instante, contados sobre el día LOCAL que se muestra (no el día UTC del ISO). */
export function diasDesde(iso: string, hoy: Date = new Date()): number {
  const dia = (x: Date) => new Date(`${fechaLocal(x)}T12:00:00`).getTime();
  return Math.max(0, Math.round((dia(hoy) - dia(new Date(iso))) / 86_400_000));
}

/** Número con coma decimal para mostrar (`2.5` → `2,5`). */
export const fDec = (n: number | null | undefined) => (n == null ? '—' : String(n).replace('.', ','));

type Errors = Record<string, string>;
const positivo = (v: string) => { const d = decimalTexto(v); return d != null && Number(d) > 0; };

/* ------------------------------------------------------------------ PW03a: nueva aplicación */
export interface ApplicationForm {
  lotId: string; at: string; productMode: 'catalogo' | 'texto'; productId: string; productText: string;
  dose: string; doseUnitId: string; area: string; areaUnitId: string; who: string; note: string;
}

export function validateApplication(f: ApplicationForm, ctx: { today: string; lots: LotOption[]; units: MeasureUnit[] }): Errors {
  const e: Errors = {};
  if (!f.lotId) e.lotId = 'Selecciona el lote.';
  if (!f.at) e.at = 'Indica la fecha.'; else if (f.at > ctx.today) e.at = 'La fecha no puede ser futura.';
  if (f.productMode === 'catalogo') { if (!f.productId) e.product = 'Selecciona el producto aplicado.'; }
  else if (!f.productText.trim()) e.product = 'Escribe el producto aplicado.';
  else if (f.productText.trim().length > 150) e.product = 'El nombre del producto admite hasta 150 caracteres.';
  if (!positivo(f.dose)) e.dose = 'La dosis debe ser mayor que 0.';
  else if (!f.doseUnitId) e.dose = 'Selecciona la unidad de la dosis.';
  if (!positivo(f.area)) e.area = 'El área debe ser mayor que 0.';
  else if (!f.areaUnitId) e.area = 'Selecciona la unidad del área.';
  else {
    const lot = ctx.lots.find(l => l.id === f.lotId);
    const enHa = ctx.units.find(u => u.id === f.areaUnitId)?.symbol === 'ha';
    if (enHa && lot?.areaHa != null && Number(decimalTexto(f.area)) > lot.areaHa) e.area = `El área no puede superar la del lote (${fDec(lot.areaHa)} ha).`;
  }
  if (!f.who.trim()) e.who = 'Indica quién aplicó.'; else if (f.who.trim().length > 150) e.who = 'El nombre admite hasta 150 caracteres.';
  if (f.note.trim().length > 1000) e.note = 'Las observaciones admiten hasta 1000 caracteres.';
  return e;
}

/** Huella del contenido del formulario: decide si un envío es reintento de la misma operación. */
export const fingerprint = (f: object) => JSON.stringify(f);

export function toApplicationInput(f: ApplicationForm, op: OperacionAlta): NewApplicationInput {
  return {
    registroId: op.registroId, observedAt: op.observadoEn, lotId: f.lotId,
    ...(f.productMode === 'catalogo' ? { productId: f.productId } : { productText: f.productText.trim() }),
    dose: f.dose, doseUnitId: f.doseUnitId, area: f.area, areaUnitId: f.areaUnitId,
    responsibleName: f.who.trim(), note: f.note.trim() || undefined,
  };
}

/* ------------------------------------------------------------------ PW04a: nueva cosecha */
export interface HarvestForm { lotId: string; expectedDate: string; expectedVolume: string; unitId: string; actualDate: string; actualVolume: string }

/** Cosecha abierta (sin cosecha real) del lote: la regla P-04 permite solo una por lote. */
export const openHarvestOf = (hs: Harvest[], lotId: string) => hs.find(h => h.lotId === lotId && h.actualDate == null);

export function validateHarvest(f: HarvestForm, ctx: { today: string; harvests: Harvest[] }): Errors {
  const e: Errors = {};
  if (!f.lotId) e.lotId = 'Selecciona el lote.';
  else if (openHarvestOf(ctx.harvests, f.lotId)) e.lotId = 'Este lote ya tiene una cosecha abierta: registra su cosecha real en lugar de crear otra.';
  if (!f.expectedDate) e.expectedDate = 'Indica la fecha esperada de cosecha.';
  if (!f.expectedVolume) e.expectedVolume = 'Indica el volumen esperado.'; else if (!positivo(f.expectedVolume)) e.expectedVolume = 'El volumen debe ser mayor que 0.';
  if (!f.unitId) e.unitId = 'Selecciona la unidad del volumen.';
  if (f.actualDate || f.actualVolume) {
    if (!f.actualDate) e.actualDate = 'Indica la fecha real (va junto con el volumen real).';
    else if (f.actualDate > ctx.today) e.actualDate = 'La cosecha real no puede ser futura.';
    if (!f.actualVolume) e.actualVolume = 'Indica el volumen real (va junto con la fecha real).'; else if (!positivo(f.actualVolume)) e.actualVolume = 'El volumen debe ser mayor que 0.';
  }
  return e;
}

export function toHarvestInput(f: HarvestForm, op: OperacionAlta): NewHarvestInput {
  return {
    registroId: op.registroId, observedAt: op.observadoEn, lotId: f.lotId,
    expectedDate: f.expectedDate, expectedVolume: f.expectedVolume, volumeUnitId: f.unitId,
    ...(f.actualDate ? { actualDate: f.actualDate, actualVolume: f.actualVolume } : {}),
  };
}

/* ------------------------------------------------------------------ PW04a: cosecha real (nueva versión) */
export interface HarvestRealForm { actualDate: string; actualVolume: string; reason: string }

export function validateHarvestReal(f: HarvestRealForm, ctx: { today: string; harvest: Harvest }): Errors {
  const e: Errors = {};
  if (!f.actualDate) e.actualDate = 'Indica la fecha real de cosecha.';
  else if (f.actualDate > ctx.today) e.actualDate = 'La cosecha real no puede ser futura.';
  if (!f.actualVolume) e.actualVolume = 'Indica el volumen real.'; else if (!positivo(f.actualVolume)) e.actualVolume = 'El volumen debe ser mayor que 0.';
  const r = f.reason.trim();
  if (r.length < 5) e.reason = 'Explica el cambio (mínimo 5 caracteres).'; else if (r.length > 500) e.reason = 'El motivo admite hasta 500 caracteres.';
  if (!Object.keys(e).length && ctx.harvest.actualDate === f.actualDate && ctx.harvest.actualVolume === Number(decimalTexto(f.actualVolume))) {
    e.actualVolume = 'No hay cambios respecto a lo registrado.';
  }
  return e;
}

/** Registrar o corregir la cosecha real es una corrección de la versión vigente (control de concurrencia). */
export const toHarvestRealVersion = (h: Harvest, f: HarvestRealForm): HarvestVersionInput => ({
  registroId: h.registroId, expectedVersion: h.version, action: 'corregir', reason: f.reason.trim(),
  changes: { actualDate: f.actualDate, actualVolume: f.actualVolume },
});
