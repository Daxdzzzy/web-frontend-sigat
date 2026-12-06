/**
 * PRODUCTOR — traducción entre el contrato de `sigat-durazno-api` (nombres en español de la BD) y los
 * modelos de las pantallas (`models/types.ts`). Solo lo usa el portal del productor.
 *
 * Contrato de referencia: `contracts/openapi.json` del backend (esquemas `Aplicacion`, `NuevaAplicacion`,
 * `Cosecha`, `NuevaCosecha`, `NuevaVersionAutorreporte`, `Lote`, `ItemCatalogo`, `Pagina_*`).
 * - Los decimales llegan como texto (`"2.50"`) y se convierten a número; los que se envían viajan como
 *   texto normalizado (el contrato acepta `number | string`) para no perder precisión.
 * - Las fechas-hora se envían siempre con zona horaria (`AwareDatetime`).
 * - Los listados son paginados (`{items, siguiente}`) y traen solo la versión vigente; las anuladas no
 *   salen, pero el adaptador las descarta también por si el servidor cambia ese criterio.
 */
import type {
  Application, Harvest, HarvestVersionInput, LotOption, MeasureUnit, NewApplicationInput, NewHarvestInput,
  ProductOption, RecordLineage, ProducerCropLot, LotStatusSummary, TimelineItem,
} from '../models/types';
import type { ProducerRepository } from '../repositories/contracts';
import { http, ApiError } from './client';
import { API } from './endpoints';
import { todas } from './pagination';

/* ------------------------------------------------------------------ contrato del backend */
type ApiDecimal = string | number;
type ApiLinaje = 'inspeccion_oficial' | 'autorreporte';

export interface ApiAplicacion {
  apli_id: string; apli_registro_id: string; apli_version: number;
  lote_id: number; lote_descripcion: string;
  prof_id: number | null; producto: string;
  apli_dosis: ApiDecimal; dosis_unidad: string;
  apli_area_tratada: ApiDecimal; area_unidad: string;
  responsable: string | null; apli_observaciones: string | null;
  linaje: ApiLinaje; t_observacion: string; t_captura: string; t_sincronizacion: string; anulada: boolean;
}

export interface ApiCosecha {
  cose_id: string; cose_registro_id: string; cose_version: number;
  lote_id: number; lote_descripcion: string;
  cose_fecha_esperada: string; cose_volumen_esperado: ApiDecimal;
  cose_fecha_real: string | null; cose_volumen_real: ApiDecimal | null;
  unidad: string; cose_metodo_registro: string | null; cose_observaciones: string | null;
  linaje: ApiLinaje; t_observacion: string; anulada: boolean;
}

/** `NuevaAplicacion`. */
export interface ApiNuevaAplicacion {
  apli_registro_id: string; lote_id: number;
  prof_id: number | null; apli_producto_texto: string | null;
  apli_dosis: string; apli_dosis_uni_id: number;
  apli_area_tratada: string; apli_area_uni_id: number;
  pers_cc_responsable: null; apli_responsable_nombre: string;
  apli_observaciones: string | null; t_observacion: string;
}

/** `NuevaCosecha`. */
export interface ApiNuevaCosecha {
  cose_registro_id: string; lote_id: number;
  cose_fecha_esperada: string; cose_volumen_esperado: string;
  cose_fecha_real: string | null; cose_volumen_real: string | null;
  cose_volumen_uni_id: number;
  cose_metodo_registro: string | null; cose_observaciones: string | null;
  t_observacion: string;
}

/** `NuevaVersionAutorreporte`. `cambios` usa los nombres de columna de la tabla. */
export interface ApiNuevaVersion {
  accion: 'corregir' | 'anular'; version_esperada: number; motivo: string; cambios: Record<string, string | null>;
}

/** `ItemCatalogo`. */
export interface ApiItemCatalogo { id: number; descripcion: string; codigo?: string | number | null; activo?: boolean; atributos?: Record<string, unknown> }
/** `Lote` (GET /lotes): solo los campos que usan los formularios del productor. */
export interface ApiLote { lote_id: number; lote_descripcion: string; lote_area: ApiDecimal | null }

/* ------------------------------------------------------------------ conversiones */
const invalida = (campo: string, valor: unknown) =>
  new ApiError(`El servidor envió un valor no válido en «${campo}».`, 500, { campo, valor });

/** Decimal obligatorio del backend → número. */
export function aNumero(v: ApiDecimal, campo: string): number {
  const n = typeof v === 'number' ? v : Number(String(v).trim());
  if (v === '' || v == null || !Number.isFinite(n)) throw invalida(campo, v);
  return n;
}
/** Decimal opcional del backend → número o null. */
export const aNumeroONull = (v: ApiDecimal | null | undefined, campo: string): number | null => (v == null ? null : aNumero(v, campo));

/** Id numérico de la BD que la pantalla maneja como texto → entero para el backend. */
export function aEntero(id: string, campo: string): number {
  const n = Number(id);
  if (!/^\d+$/.test(String(id).trim()) || !Number.isSafeInteger(n)) throw new ApiError(`Identificador no válido en «${campo}».`, 0, { campo, valor: id });
  return n;
}

/**
 * Texto que escribe el usuario en un campo numérico → decimal normalizado para el backend
 * (`"2,5"` → `"2.5"`). Devuelve null si no es un número decimal no negativo.
 */
export function decimalTexto(v: string | number | null | undefined): string | null {
  if (v == null) return null;
  const s = String(v).trim().replace(',', '.');
  return /^\d+(\.\d+)?$/.test(s) || /^\.\d+$/.test(s) ? (s.startsWith('.') ? `0${s}` : s) : null;
}

const vacioANull = (s?: string | null) => (s?.trim() ? s.trim() : null);

export const LINAJE: Record<ApiLinaje, RecordLineage> = { inspeccion_oficial: 'Inspección oficial', autorreporte: 'Autoreporte' };
const linaje = (l: ApiLinaje): RecordLineage => LINAJE[l] ?? (() => { throw invalida('linaje', l); })();

/* ------------------------------------------------------------------ backend → pantallas */
export const toApplication = (a: ApiAplicacion): Application => ({
  id: a.apli_id, registroId: a.apli_registro_id, version: a.apli_version,
  lotId: String(a.lote_id), lotLabel: a.lote_descripcion,
  at: a.t_observacion,
  productId: a.prof_id == null ? null : String(a.prof_id), product: a.producto,
  dose: aNumero(a.apli_dosis, 'apli_dosis'), doseUnit: a.dosis_unidad,
  area: aNumero(a.apli_area_tratada, 'apli_area_tratada'), areaUnit: a.area_unidad,
  responsible: a.responsable, note: a.apli_observaciones,
  lineage: linaje(a.linaje), capturedAt: a.t_captura, voided: a.anulada,
});

export const toHarvest = (c: ApiCosecha): Harvest => ({
  id: c.cose_id, registroId: c.cose_registro_id, version: c.cose_version,
  lotId: String(c.lote_id), lotLabel: c.lote_descripcion,
  expectedDate: c.cose_fecha_esperada, expectedVolume: aNumero(c.cose_volumen_esperado, 'cose_volumen_esperado'),
  actualDate: c.cose_fecha_real, actualVolume: aNumeroONull(c.cose_volumen_real, 'cose_volumen_real'),
  unit: c.unidad, method: c.cose_metodo_registro, note: c.cose_observaciones,
  lineage: linaje(c.linaje), observedAt: c.t_observacion, voided: c.anulada,
});

export const toUnit = (u: ApiItemCatalogo): MeasureUnit => {
  const at = u.atributos ?? {};
  const simbolo = typeof at.unid_simbolo === 'string' && at.unid_simbolo.trim() ? at.unid_simbolo : u.descripcion;
  return { id: String(u.id), symbol: simbolo, name: u.descripcion, magnitude: typeof at.unid_magnitud === 'string' ? at.unid_magnitud : '' };
};
export const toProduct = (p: ApiItemCatalogo): ProductOption => ({ id: String(p.id), name: p.descripcion });
export const toLotOption = (l: ApiLote): LotOption => ({
  id: String(l.lote_id), name: l.lote_descripcion, areaHa: aNumeroONull(l.lote_area, 'lote_area'),
});

/** Más reciente primero; a igual instante, por identificador (orden estable). */
const porInstanteDesc = <T>(instante: (x: T) => string, id: (x: T) => string) => (a: T, b: T) =>
  (Date.parse(instante(b)) - Date.parse(instante(a))) || id(a).localeCompare(id(b));

/* ------------------------------------------------------------------ pantallas → backend */
export function toNuevaAplicacion(i: NewApplicationInput): ApiNuevaAplicacion {
  const dosis = decimalTexto(i.dose); const area = decimalTexto(i.area);
  if (!dosis || Number(dosis) <= 0) throw new ApiError('La dosis debe ser un número mayor que 0.', 0);
  if (!area || Number(area) <= 0) throw new ApiError('El área tratada debe ser un número mayor que 0.', 0);
  const productoTexto = vacioANull(i.productText);
  if (!i.productId && !productoTexto) throw new ApiError('Indique el producto del catálogo o escríbalo.', 0);
  const responsable = vacioANull(i.responsibleName);
  if (!responsable) throw new ApiError('Indique el nombre del responsable de la aplicación.', 0);
  return {
    apli_registro_id: i.registroId,
    lote_id: aEntero(i.lotId, 'lote'),
    prof_id: i.productId ? aEntero(i.productId, 'producto') : null,
    apli_producto_texto: i.productId ? null : productoTexto,
    apli_dosis: dosis, apli_dosis_uni_id: aEntero(i.doseUnitId, 'unidad de la dosis'),
    apli_area_tratada: area, apli_area_uni_id: aEntero(i.areaUnitId, 'unidad del área'),
    pers_cc_responsable: null, apli_responsable_nombre: responsable,
    apli_observaciones: vacioANull(i.note),
    t_observacion: i.observedAt,
  };
}

export function toNuevaCosecha(i: NewHarvestInput): ApiNuevaCosecha {
  const esperado = decimalTexto(i.expectedVolume);
  if (!esperado) throw new ApiError('El volumen esperado debe ser un número mayor o igual que 0.', 0);
  const real = i.actualVolume != null && i.actualVolume !== '' ? decimalTexto(i.actualVolume) : null;
  if (i.actualVolume && !real) throw new ApiError('El volumen real debe ser un número mayor o igual que 0.', 0);
  const fechaReal = vacioANull(i.actualDate);
  if ((fechaReal == null) !== (real == null)) throw new ApiError('La fecha y el volumen reales se registran juntos.', 0);
  return {
    cose_registro_id: i.registroId,
    lote_id: aEntero(i.lotId, 'lote'),
    cose_fecha_esperada: i.expectedDate,
    cose_volumen_esperado: esperado,
    cose_fecha_real: fechaReal, cose_volumen_real: real,
    cose_volumen_uni_id: aEntero(i.volumeUnitId, 'unidad del volumen'),
    cose_metodo_registro: vacioANull(i.method), cose_observaciones: vacioANull(i.note),
    t_observacion: i.observedAt,
  };
}

const CAMBIOS_COSECHA = {
  expectedDate: 'cose_fecha_esperada', expectedVolume: 'cose_volumen_esperado',
  actualDate: 'cose_fecha_real', actualVolume: 'cose_volumen_real',
} as const;
const DECIMALES_COSECHA = new Set(['expectedVolume', 'actualVolume']);

export function toNuevaVersionCosecha(v: HarvestVersionInput): ApiNuevaVersion {
  const motivo = v.reason.trim();
  if (motivo.length < 5 || motivo.length > 500) throw new ApiError('El motivo debe tener entre 5 y 500 caracteres.', 0);
  if (!Number.isInteger(v.expectedVersion) || v.expectedVersion < 1) throw new ApiError('Versión del registro no válida.', 0);
  const cambios: Record<string, string | null> = {};
  if (v.action === 'corregir') {
    for (const [k, col] of Object.entries(CAMBIOS_COSECHA) as [keyof typeof CAMBIOS_COSECHA, string][]) {
      const valor = v.changes?.[k];
      if (valor === undefined) continue;
      if (valor === null || valor === '') { cambios[col] = null; continue; }
      if (DECIMALES_COSECHA.has(k)) {
        const d = decimalTexto(valor);
        if (!d) throw new ApiError('Los volúmenes deben ser números mayores o iguales que 0.', 0);
        cambios[col] = d;
      } else cambios[col] = valor;
    }
    if (!Object.keys(cambios).length) throw new ApiError('Indique al menos un cambio.', 0);
  }
  return { accion: v.action, version_esperada: v.expectedVersion, motivo, cambios };
}

/* ------------------------------------------------------------------ repositorio HTTP */
export const httpProducer: ProducerRepository = {
  // PENDIENTES (siguientes etapas: PW01/PW02/PW02b/PW05): aún sin traducción del contrato.
  cropLots: () => http.get<ProducerCropLot[]>(API.producer.lots),
  lotStatus: lotId => http.get<LotStatusSummary>(API.producer.lotStatus(lotId)),
  history: () => http.get<Awaited<ReturnType<ProducerRepository['history']>>>(API.producer.history),
  timeline: () => http.get<TimelineItem[]>(API.producer.history),

  async applications(lotId) {
    const filas = await todas<ApiAplicacion>(API.producer.applications, { lote_id: lotId ? aEntero(lotId, 'lote') : undefined });
    return filas.map(toApplication).filter(a => !a.voided).sort(porInstanteDesc(a => a.at, a => a.registroId));
  },
  registerApplication: async a => toApplication(await http.post<ApiAplicacion>(API.producer.applications, toNuevaAplicacion(a))),

  async harvests(lotId) {
    const filas = await todas<ApiCosecha>(API.producer.harvests, { lote_id: lotId ? aEntero(lotId, 'lote') : undefined });
    return filas.map(toHarvest).filter(h => !h.voided).sort(porInstanteDesc(h => h.observedAt, h => h.registroId));
  },
  registerHarvest: async h => toHarvest(await http.post<ApiCosecha>(API.producer.harvests, toNuevaCosecha(h))),
  versionHarvest: async v => toHarvest(await http.post<ApiCosecha>(API.producer.harvestVersions(v.registroId), toNuevaVersionCosecha(v))),

  lotOptions: async () => (await http.get<ApiLote[]>(API.lots)).map(toLotOption),
  units: async () => (await http.get<ApiItemCatalogo[]>(API.catalogItems('unidad_medida'))).filter(u => u.activo !== false).map(toUnit),
  products: async () => (await http.get<ApiItemCatalogo[]>(API.catalogItems('producto_fitosanitario'))).filter(p => p.activo !== false).map(toProduct),
};
