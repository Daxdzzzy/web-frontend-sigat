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
  ActivityEntry, ActivityFilters, ActivityEntryKind, Application, CropLot, Harvest, HarvestVersionInput, LotOption, LotStatus, MeasureUnit, LotMtdPoint, NewApplicationInput, NewHarvestInput,
  OwnProfile, ProducerCrop, ProducerHomeSummary, ProductOption, RecordLineage,
} from '../models/types';
import type { ProducerRepository } from '../repositories/contracts';
import { http, ApiError } from './client';
import { API } from './endpoints';
import { todas } from './pagination';
import { PANTALLA_A_ESTADO, toPlanning, type ApiPlanificacion } from './planning';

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

/* ------------------------------------------------------------------ historial, perfil y cultivo */
/** `EntradaActividad`. */
export interface ApiEntradaActividad {
  lote_id: number; lote_descripcion: string;
  tipo: ActivityEntryKind; registro_id: string; t_observacion: string;
  usua_id: number; autor: string; rol_autor: string; linaje: ApiLinaje; titulo: string; detalle: string | null;
}
/** `PerfilPropio`. */
export interface ApiPerfilPropio {
  usua_id: number; nombre: string; usuario: string; correo: string | null; telefono: string | null;
  rol: string; rol_descripcion: string; foto_arch_id: string | null; foto_url?: string | null; actualizado_en: string | null;
}
type ApiConcepto = 'apto' | 'no_apto' | 'no_emitido';
type ApiContraste = 'por_debajo_umbral' | 'igual_o_superior_umbral' | 'sin_umbral';
/** `LoteCultivo`. */
export interface ApiLoteCultivo {
  lote_id: number; lote_descripcion: string; mtd: ApiDecimal | null; rango_trampas: string | null;
  ultima_visita: string | null; ultima_aplicacion: string | null; cosecha_esperada: string | null;
  volumen_esperado: ApiDecimal | null; concepto: ApiConcepto | null;
}
/** `CultivoProductor`. */
export interface ApiCultivoProductor {
  cultivo: string | null; vigilancia_activa: boolean; lotes_revisados: number;
  ultima_visita: string | null; ultima_aplicacion: string | null; ultimo_mtd: ApiDecimal | null; lotes: ApiLoteCultivo[];
}
/** Bloque `productor` de `InicioResumen`. */
export interface ApiInicioResumen {
  datos_al: string; rol: string;
  productor?: { lotes: number; planificaciones_por_responder: number; ultima_visita: string | null; ultimo_mtd: number | null } | null;
}
export interface ApiPuntoMtd {
  peri_id: number; peri_inicio: string; peri_fin: string; mtd: ApiDecimal | null; moscas: number; trampas: number;
  dias_exposicion: ApiDecimal; umbral: ApiDecimal | null; contraste: ApiContraste; escenario: string | null;
}
/** `ResumenLote` (campos que usa la pantalla; `mtd_por_especie` y `mtd_es_estimacion` no se muestran). */
export interface ApiResumenLote {
  lote_id: number; lote_descripcion: string; mtd: ApiDecimal | null;
  periodo_actual: { peri_inicio: string; peri_fin: string; peri_estado: string } | null;
  escenario: string | null; umbral: ApiDecimal | null; contraste: ApiContraste | null;
  concepto: ApiConcepto | null; concepto_fecha_efecto: string | null;
  inspecciones: number; inspecciones_mes: number; aplicaciones: number; ultima_aplicacion: string | null;
  lecturas: number; especimenes: number; trampas_vigentes: number; trampas_con_capturas: number; ultima_visita: string | null;
  etapa: { derivada?: string | null; declarada: string | null; declarada_el: string | null; discrepancia: boolean };
  ultima_cosecha: string | null; cosecha_esperada: string | null;
  rendimiento_estimado: ApiDecimal | null; rendimiento_real: ApiDecimal | null;
  hallazgos: number; revision_pendiente: string | null; serie: ApiPuntoMtd[];
}

const CONCEPTOS: readonly ApiConcepto[] = ['apto', 'no_apto', 'no_emitido'];
const CONTRASTES: readonly ApiContraste[] = ['por_debajo_umbral', 'igual_o_superior_umbral', 'sin_umbral'];
/** Valor oficial o null; un valor desconocido es un error (nunca se convierte en apto/no apto). */
const oficial = <T extends string>(validos: readonly T[], v: T | null | undefined, campo: string): T | null => {
  if (v == null) return null;
  if (!validos.includes(v)) throw invalida(campo, v);
  return v;
};

/** `rol_autor` llega como código de rol (`RolCodigo`); en pantalla se muestra su nombre. */
export const ROL_AUTOR: Record<string, string> = { PRODUCTOR: 'Productor', TECNICO: 'Técnico', AGRONOMO_SUPERVISOR: 'Agrónomo', ADMINISTRADOR: 'Administrador' };
const TIPOS: readonly ActivityEntryKind[] = ['vigilancia', 'aplicacion', 'cosecha', 'correccion', 'hallazgo', 'etapa'];
export const toActivity = (a: ApiEntradaActividad): ActivityEntry => {
  if (!TIPOS.includes(a.tipo)) throw invalida('tipo', a.tipo);
  return {
    key: `${a.tipo}:${a.registro_id}:${a.lote_id}:${a.t_observacion}`,
    registroId: a.registro_id, kind: a.tipo, at: a.t_observacion,
    lotId: String(a.lote_id), lotLabel: a.lote_descripcion,
    title: a.titulo, detail: a.detalle,
    author: a.autor, authorRole: ROL_AUTOR[a.rol_autor] ?? a.rol_autor, authorId: String(a.usua_id),
    lineage: linaje(a.linaje),
  };
};
const LINAJE_API: Record<RecordLineage, ApiLinaje> = { 'Inspección oficial': 'inspeccion_oficial', Autoreporte: 'autorreporte' };
/** Filtros de la pantalla → parámetros de GET /actividad. */
export const toActividadQuery = (f: ActivityFilters = {}) => ({
  lote_id: f.lotId ? aEntero(f.lotId, 'lote') : undefined,
  tipo: f.kind, linaje: f.lineage ? LINAJE_API[f.lineage] : undefined,
  desde: f.since, hasta: f.until,
});

export const toOwnProfile = (p: ApiPerfilPropio): OwnProfile => ({
  id: String(p.usua_id), name: p.nombre, username: p.usuario, email: p.correo, phone: p.telefono,
  role: p.rol, roleLabel: p.rol_descripcion, photoUrl: p.foto_url ?? null, updatedAt: p.actualizado_en,
});

export const toCropLot = (l: ApiLoteCultivo): CropLot => ({
  id: String(l.lote_id), name: l.lote_descripcion,
  mtd: aNumeroONull(l.mtd, 'mtd'), trapRange: l.rango_trampas,
  lastVisit: l.ultima_visita, lastApplication: l.ultima_aplicacion,
  expectedHarvest: l.cosecha_esperada, expectedVolume: aNumeroONull(l.volumen_esperado, 'volumen_esperado'),
  concept: oficial(CONCEPTOS, l.concepto, 'concepto'),
});

/** `CultivoProductor` → `ProducerCrop`. Exige `lotes` como arreglo: otra forma es un contrato roto. */
export function toProducerCrop(c: ApiCultivoProductor): ProducerCrop {
  if (!c || !Array.isArray(c.lotes)) throw new ApiError('El servidor devolvió una respuesta inesperada para el cultivo.', 500, c);
  return {
    crop: c.cultivo, surveillanceActive: c.vigilancia_activa, trapsReviewed: c.lotes_revisados,
    lastVisit: c.ultima_visita, lastApplication: c.ultima_aplicacion,
    lots: c.lotes.map(toCropLot),
  };
}

export function toProducerHome(r: ApiInicioResumen): ProducerHomeSummary {
  const p = r.productor;
  if (!p) throw new ApiError('El resumen de inicio no trae los datos del productor.', 500, r);
  return { lots: p.lotes, pendingPlannings: p.planificaciones_por_responder, lastVisit: p.ultima_visita, dataAsOf: r.datos_al };
}

export const toMtdPoint = (p: ApiPuntoMtd): LotMtdPoint => ({
  periodId: String(p.peri_id), start: p.peri_inicio, end: p.peri_fin, mtd: aNumeroONull(p.mtd, 'serie.mtd'),
  flies: p.moscas, traps: p.trampas, exposureDays: aNumero(p.dias_exposicion, 'serie.dias_exposicion'),
  threshold: aNumeroONull(p.umbral, 'serie.umbral'), contrast: oficial(CONTRASTES, p.contraste, 'serie.contraste') ?? 'sin_umbral',
  scenario: p.escenario,
});

/** `ResumenLote` → `LotStatus`. Escenario, contraste y concepto se copian del servidor: aquí no se calculan. */
export const toLotStatus = (r: ApiResumenLote): LotStatus => ({
  lotId: String(r.lote_id), lotName: r.lote_descripcion,
  mtd: aNumeroONull(r.mtd, 'mtd'), scenario: r.escenario, threshold: aNumeroONull(r.umbral, 'umbral'),
  contrast: oficial(CONTRASTES, r.contraste, 'contraste'),
  concept: oficial(CONCEPTOS, r.concepto, 'concepto'), conceptEffectiveDate: r.concepto_fecha_efecto,
  period: r.periodo_actual ? { start: r.periodo_actual.peri_inicio, end: r.periodo_actual.peri_fin, state: r.periodo_actual.peri_estado } : null,
  stage: { derived: r.etapa?.derivada ?? null, declared: r.etapa?.declarada ?? null, declaredAt: r.etapa?.declarada_el ?? null, discrepancy: !!r.etapa?.discrepancia },
  findings: r.hallazgos, inspections: r.inspecciones, inspectionsThisMonth: r.inspecciones_mes, applications: r.aplicaciones,
  readings: r.lecturas, specimens: r.especimenes, trapsActive: r.trampas_vigentes, trapsWithCaptures: r.trampas_con_capturas,
  lastVisit: r.ultima_visita, lastApplication: r.ultima_aplicacion, lastHarvest: r.ultima_cosecha, expectedHarvest: r.cosecha_esperada,
  estimatedYield: aNumeroONull(r.rendimiento_estimado, 'rendimiento_estimado'), actualYield: aNumeroONull(r.rendimiento_real, 'rendimiento_real'),
  pendingReview: r.revision_pendiente,
  series: (r.serie ?? []).map(toMtdPoint),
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
  // PW01/PW02: GET /productor/cultivo (501 en `develop` hasta publicar el backend del Sprint 5) y /yo/inicio.
  crop: async () => toProducerCrop(await http.get<ApiCultivoProductor>(API.producer.lots)),
  home: async () => toProducerHome(await http.get<ApiInicioResumen>(API.auth.home)),
  // PW02b: un lote ajeno o inexistente responde 404 (no se revela si existe).
  lotStatus: async lotId => toLotStatus(await http.get<ApiResumenLote>(API.producer.lotStatus(String(aEntero(lotId, 'lote'))))),
  lotHistory: async lotId => (await todas<ApiEntradaActividad>(API.lotHistory(String(aEntero(lotId, 'lote'))))).map(toActivity),

  // PW05: el servidor filtra (lote, tipo, linaje, rango) y solo devuelve lo visible para el usuario.
  history: async f => (await todas<ApiEntradaActividad>(API.producer.history, toActividadQuery(f))).map(toActivity),
  // PW06
  profile: async () => toOwnProfile(await http.get<ApiPerfilPropio>(API.profile)),
  // `CambioContrasena`: los valores solo viajan en el cuerpo; nunca se registran ni se guardan.
  async changePassword(current, next) {
    if (!current || next.length < 10 || next.length > 256) throw new ApiError('La contraseña nueva debe tener entre 10 y 256 caracteres.', 0);
    await http.post<void>(API.auth.changePassword, { actual: current, nueva: next });
  },
  // PW07: bandeja «recibidas» (el productor es el destinatario) y estado en el servidor.
  async plannings(f = {}) {
    const filas = await todas<ApiPlanificacion>(API.plannings, { bandeja: f.inbox ?? 'recibidas', estado: f.status ? PANTALLA_A_ESTADO[f.status] : undefined });
    return filas.map(toPlanning);
  },
  planning: async id => toPlanning(await http.get<ApiPlanificacion>(API.planning(id))),
  async respondPlanning(id, decision, text) {
    const t = text?.trim() ?? '';
    if (decision === 'Rechazada') {
      if (t.length < 10 || t.length > 500) throw new ApiError('El motivo del rechazo debe tener entre 10 y 500 caracteres.', 0);
      return toPlanning(await http.post<ApiPlanificacion>(API.planningReject(id), { motivo: t }));
    }
    return toPlanning(await http.post<ApiPlanificacion>(API.planningAccept(id), { observacion: t || null }));
  },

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
