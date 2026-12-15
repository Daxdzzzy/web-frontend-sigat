/**
 * MODELOS DE DOMINIO (lo que consumen las pantallas).
 * El backend `sigat-durazno-api` responde con estas formas (los repositorios HTTP pueden adaptar
 * diferencias puntuales en `data/http/repositories.ts`); las pantallas no cambian.
 */
export type Role = 'AGRONOMO' | 'ADMIN' | 'PRODUCTOR';

export interface SessionUser {
  id: string;
  name: string;
  initials: string;
  role: Role;
  roleLabel: string;
  email: string;
  farmLabel?: string; // productor: "Productora · <predio> · durazno"
  mustChangePassword?: boolean;
}

/** `PerfilPropio` de GET /yo/perfil: la cuenta completa, no solo lo que trae la sesión. */
export interface OwnProfile {
  name: string;
  username: string;
  email: string | null;
  phone: string | null;
  roleLabel: string;
  photoUrl: string | null;
  updatedAt: string | null;
}

export interface Farm { id: string; name: string; extensionHa: number | null; lotCount: number | null; code?: string | null; municipality?: string | null; department?: string | null; responsible?: string | null }

export type LotCoverage = 'completo' | 'parcial' | 'sin_visitar';
export type TrappingScenario = 'Área infestada' | 'Supresión' | 'Erradicación' | 'Exclusión' | 'Sin revisar';

export interface Lot {
  id: string;
  name: string;            // "Lote 2 · Centro"
  shortName: string;       // "Centro"
  farmId: string;
  owner: string;
  crop: string;
  areaHa: number;
  scenario: TrappingScenario;
  status: string;          // "Vigilancia activa"
  trapCodes: [string, string];  // ["54518-602-001","54518-602-004"]
  trapsTotal: number;
  trapsRead: number;       // trampas leídas en el período
  lastVisit: string | null;
  lastSync: string | null;
  technician: string | null;
  unverified: number;      // registros sin verificar
  needsReview: number;
  coverage: LotCoverage;
  /** polígono esquemático del mapa (porcentajes) */
  shape: { x: number; y: number; w: number; h: number };
}

export interface MtdPoint { label: string; value: number }
export interface LotControl {
  lotId: string;
  mtd: number | null;
  mtdPeriod: string;
  exportThreshold: string | null; // null => "Sin definir"
  aptitudeConcept: string;        // "No emitido"
  scenario: TrappingScenario;
  scenarioLimit: number;
  series: MtdPoint[];
  /** Indicadores del período (opcionales: si el backend no los envía se muestran como «—»). */
  periodReadings?: number | null;
  specimens?: number | null;
  activeFindings?: number | null;
  /** Datos del cultivo para el resumen. */
  phenologicalStage?: string | null;
  expectedHarvest?: string | null;   // fecha ISO
  expectedKg?: number | null;
  actualKg?: number | null;
  bpaStatus?: string | null;         // estado del checklist de buenas prácticas
}

export type TrapStatus = 'Activa' | 'Inactiva' | 'En mantenimiento';
export type TrapConfig = 'Correcta' | 'Revisar';
export interface Trap {
  code: string; lotId: string; status: TrapStatus; lastReadingCaptures: number;
  observedAt: string; config: TrapConfig; sync: 'Sincronizada' | 'Revisar'; read: boolean;
  attractant?: string; type?: 'Jackson' | 'McPhail';
  x: number; y: number; // posición esquemática en el mapa (porcentaje dentro del lote)
}

export type ReviewState = 'Sin verificar' | 'Confirmado' | 'Corregido' | 'Rechazado' | 'Autoreporte';
export type RecordType = 'Inspección' | 'Aplicación' | 'Cosecha' | 'Corrección';
export interface FieldRecord {
  /** Visita (inspección) a la que pertenece la lectura: la BD acepta la revisión sobre la VISITA. */
  visitId?: string;
  id: string; observedAt: string; type: RecordType; detail: string; lotId: string | null; lotLabel: string;
  user: 'Técnico' | 'Productor' | 'Agrónomo'; state: ReviewState;
  trapCode?: string; captures?: number; warning?: string; reviewReason?: string;
  /** Nombre de quien registró la lectura y estado de la trampa al momento de la lectura. */
  userName?: string; trapStatus?: TrapStatus;
  receivedAt?: string; versions: { v: number; label: string; captures?: number; at: string; reason?: string }[];
}
export type ReviewAction = { kind: 'confirmar' } | { kind: 'corregir'; captures: number; reason: string } | { kind: 'rechazar'; reason: string };

export type ActivityKind = 'sync' | 'visit' | 'reading' | 'application';
export interface ActivityItem { kind: ActivityKind; text: string; at: string }

export interface HistoryEntry { id: string; type: RecordType; at: string; user: 'Técnico' | 'Productor' | 'Agrónomo'; lotId: string; detail: string }

export type PlanningStatus = 'Pendiente' | 'Aceptada' | 'Rechazada' | 'Completada';
export type PlanningKind = 'productor' | 'tecnico';
export interface Planning {
  id: string; kind: PlanningKind; activity: string; date: string; dateEnd?: string; schedule?: string;
  recipientId: string; recipientName: string; recipientRole: 'productor' | 'técnico';
  createdById: string; createdByName: string; status: PlanningStatus;
  rejectionReason?: string; respondedAt?: string; lotIds: string[]; document?: { name: string; size: string }; observations?: string;
}
export interface NewPlanningInput { kind: PlanningKind; recipientId: string; date: string; dateEnd?: string; lotIds: string[]; activity?: string; documentName?: string; observations?: string; document?: File }
export interface Recipient { id: string; name: string; subtitle: string }

/* ---------------------------------------------------------- autorreportes del productor (PW03/PW04) */
/** `Linaje` del backend: inspección oficial (técnico) o autorreporte (productor). */
export type RecordLineage = 'Inspección oficial' | 'Autoreporte';

/** Versión vigente de una aplicación (`Aplicacion` del backend). Decimales ya convertidos a número. */
export interface Application {
  id: string;              // apli_id (id de la versión)
  registroId: string;      // apli_registro_id (estable entre versiones)
  version: number;
  lotId: string; lotLabel: string;
  at: string;              // t_observacion (ISO con zona)
  productId: string | null; product: string;
  dose: number; doseUnit: string;
  area: number; areaUnit: string;
  responsible: string | null; note: string | null;
  lineage: RecordLineage; capturedAt: string; voided: boolean;
}

/** Versión vigente de una cosecha (`Cosecha` del backend). */
export interface Harvest {
  id: string;              // cose_id
  registroId: string;      // cose_registro_id
  version: number;
  lotId: string; lotLabel: string;
  expectedDate: string; expectedVolume: number;
  actualDate: string | null; actualVolume: number | null;
  unit: string;            // símbolo de la unidad del volumen (p. ej. «kg»)
  method: string | null; note: string | null;
  lineage: RecordLineage; observedAt: string; voided: boolean;
}

/** Unidad del catálogo institucional `unidad_medida`. */
export interface MeasureUnit { id: string; symbol: string; name: string; magnitude: string }
/** Producto del catálogo `producto_fitosanitario`. */
export interface ProductOption { id: string; name: string }
/** Lote seleccionable en los formularios del productor (GET /lotes). */
export interface LotOption { id: string; name: string; areaHa: number | null }

/** Alta de aplicación. Los decimales viajan como texto normalizado (`"2.5"`) para no perder precisión. */
export interface NewApplicationInput {
  registroId: string; lotId: string; observedAt: string;
  productId?: string; productText?: string;
  dose: string; doseUnitId: string; area: string; areaUnitId: string;
  responsibleName: string; note?: string;
}
export interface NewHarvestInput {
  registroId: string; lotId: string; observedAt: string;
  expectedDate: string; expectedVolume: string; volumeUnitId: string;
  actualDate?: string; actualVolume?: string; method?: string; note?: string;
}
/** Nueva versión de una cosecha: corregir (con cambios) o anular. */
export interface HarvestVersionInput {
  registroId: string; expectedVersion: number; action: 'corregir' | 'anular'; reason: string;
  changes?: { expectedDate?: string; expectedVolume?: string; actualDate?: string | null; actualVolume?: string | null };
}

/* ---------------------------------------------------------- historial del productor (PW05) */
/** `EntradaActividad.tipo` del backend. */
export type ActivityEntryKind = 'vigilancia' | 'aplicacion' | 'cosecha' | 'correccion' | 'hallazgo' | 'etapa';
/** Entrada del historial (`EntradaActividad`). */
export interface ActivityEntry {
  key: string;             // estable para la fila (un mismo registro puede aparecer en varios lotes)
  registroId: string;
  kind: ActivityEntryKind;
  at: string;              // t_observacion (ISO con zona)
  lotId: string; lotLabel: string;
  title: string; detail: string | null;
  author: string; authorRole: string; authorId: string;
  lineage: RecordLineage;
}
/** Filtros que aplica el servidor en GET /actividad. `since`/`until` son instantes ISO con zona. */
export interface ActivityFilters { lotId?: string; kind?: ActivityEntryKind; lineage?: RecordLineage; since?: string; until?: string }

/* ---------------------------------------------------------- perfil (PW06) */
/** `PerfilPropio` (GET /yo/perfil). */
/** Parte general de `CultivoProductor` (GET /productor/cultivo). */
/* ---------------------------------------------------------- cultivo y estado del lote (PW01/PW02/PW02b) */
/** `ResultadoConcepto`: concepto de aptitud para exportar. `no_emitido` NO equivale a apto ni a no apto. */
export type ExportConcept = 'apto' | 'no_apto' | 'no_emitido';
/** `ResultadoContraste` (RF-024): MTD frente al umbral del programa. */
export type ThresholdContrast = 'por_debajo_umbral' | 'igual_o_superior_umbral' | 'sin_umbral';

/** `LoteCultivo`. El escenario por lote no viene en este contrato (está en el resumen del lote). */
export interface CropLot {
  id: string; name: string;
  mtd: number | null;                 // MTD más reciente del lote (decimal del servidor, sin redondear)
  trapRange: string | null;
  lastVisit: string | null; lastApplication: string | null;
  expectedHarvest: string | null; expectedVolume: number | null;   // el contrato no trae la unidad del volumen
  concept: ExportConcept | null;
}
/** `CultivoProductor`. `ultimo_mtd` no se usa: el MTD se presenta por lote (decisión del Owner). */
export interface ProducerCrop {
  crop: string | null; surveillanceActive: boolean;
  trapsReviewed: number;              // `lotes_revisados`: trampas revisadas en la última visita de cada lote, sumadas
  lastVisit: string | null; lastApplication: string | null;
  lots: CropLot[];
}
/** Bloque `productor` de GET /yo/inicio. Su `ultimo_mtd` no se muestra (no hay MTD general entre lotes). */
export interface ProducerHomeSummary { lots: number; pendingPlannings: number; lastVisit: string | null; dataAsOf: string }

export interface LotMtdPoint {
  periodId: string; start: string; end: string; mtd: number | null; flies: number; traps: number; exposureDays: number;
  threshold: number | null; contrast: ThresholdContrast; scenario: string | null;
}
/** `ResumenLote`: estado fitosanitario del lote tal como lo calcula el servidor. */
export interface LotStatus {
  lotId: string; lotName: string;
  mtd: number | null; scenario: string | null; threshold: number | null; contrast: ThresholdContrast | null;
  concept: ExportConcept | null; conceptEffectiveDate: string | null;
  period: { start: string; end: string; state: string } | null;
  stage: { derived: string | null; declared: string | null; declaredAt: string | null; discrepancy: boolean };
  findings: number; inspections: number; inspectionsThisMonth: number; applications: number; readings: number; specimens: number;
  trapsActive: number; trapsWithCaptures: number;
  lastVisit: string | null; lastApplication: string | null; lastHarvest: string | null; expectedHarvest: string | null;
  estimatedYield: number | null; actualYield: number | null; pendingReview: string | null;
  series: LotMtdPoint[];
}

/* ---------------------------------------------------------- planificaciones del productor (PW07) */
/** `Planning` con lo que el productor ve además en el detalle. */
export interface ProducerPlanning extends Planning {
  lotNames: string[];       // lotes_descripcion (o códigos si no vienen), mismo orden que lotIds
  responseNote?: string;    // plan_observacion_respuesta
  respondedBy?: string;     // respondio
  createdAt: string;
}
export type PlanningInbox = 'recibidas' | 'creadas' | 'todas';
export interface PlanningFilters { inbox?: PlanningInbox; status?: PlanningStatus }
export type UserRole = 'Agrónomo' | 'Productor' | 'Técnico' | 'Administrador';
/** Fila de `v_usuario_admin` (BD v9) traducida a la pantalla. */
export interface AppUser {
  id: string; cedula: string; firstName: string; lastName: string; name: string; initials: string; email: string; phone?: string; address?: string;
  username: string; role: UserRole; access: string; active: boolean; note?: string;
  /** La persona debe cambiar su contraseña al entrar (contraseña temporal o asignada por el administrador). */
  mustChangePassword?: boolean; lastAccess?: string | null;
  /** Centro de acopio (técnico y administrador), código de técnico (8 dígitos) y municipio (productor): filas que exige la BD por rol. */
  centerId?: string; municipalityId?: string; technicianCode?: string; farmCount?: number;
}
export interface NewUserInput {
  cedula: string; firstName: string; lastName: string; email: string; phone?: string; address?: string;
  /** Contraseña temporal. Vacía = la cuenta queda sin contraseña hasta que el administrador le asigne una. */
  username: string; password: string; role: UserRole; centerId?: string; municipalityId?: string; technicianCode?: string;
}
/** Edición (PATCH): solo viajan los campos que cambian. */
export type UpdateUserInput = Partial<Omit<NewUserInput, 'password'>>;
/** Asignación de predio a usuario (`AsignacionPredio` del backend). */
export interface UserFarmAssignment {
  id: string;
  userId: string;
  farmId: string;
  farmName: string;
  from: string;
  to: string | null;
  assignedBy: string | null;
}
export interface NewFarmAssignmentInput {
  farmId: string;
  from: string;
  to?: string | null;
}
export interface Option { id: string; label: string }
export interface UserFormOptions { centers: Option[]; municipalities: Option[] }
/** Antes de eliminar: la BD decide si borra (sin actividad) o da de baja (con actividad). */
export interface DeletePreview { hasActivity: boolean; outcome: 'eliminado' | 'dado_de_baja'; explanation: string }
export interface DeleteResult { outcome: 'eliminado' | 'dado_de_baja'; message: string }
export interface AuditEntry { at: string; user: string; action: string; entity: string; type: 'Usuarios' | 'Predio' | 'Sistema' | 'Registros' | 'Trampas' | 'Configuración' }
export interface AdminOverview {
  activeUsers: number; roles: number; traps: number; farms: number;
  system: { label: string; value: string; tone: 'ok' | 'warn' }[];
  recent: { text: string; meta: string }[];
  pending: { title: string; note: string; highlight?: boolean }[];
}

export interface InspectionProgram {
  farm: string; version: number; since: string; readingPeriodDays: number; inspectionCycle: string; verification: string;
  resolution: string; imageProvider: string; scenarios: { name: string; from: string; to: string }[]; exportThreshold: string;
  history: string;
}
export interface TrapInput { code: string; type: 'Jackson' | 'McPhail'; lotId: string; status: TrapStatus; attractant: string; config: TrapConfig }
export interface LotInput { owner: string; crop: string; areaHa: number; status: string }
export interface CatalogCard { id: string; title: string; summary: string; detail?: string; mode: 'Editable' | 'Solo lectura'; action: string }
export interface SummaryData { lot: Lot; control: LotControl; kpis: { label: string; value: string; note?: string }[]; stats: { label: string; value: string }[] }

/** `PreferenciasNotificacion`: interruptor general y uno por categoría (`cate_codigo`). */
export interface NotificationPrefs { active: boolean; categories: Record<string, boolean> }
export interface AppNotification { id: string; title: string; body: string; at: string; read: boolean; to?: string }
