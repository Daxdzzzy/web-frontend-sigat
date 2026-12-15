/**
 * CONTRATOS DE DATOS. Las pantallas solo conocen estas interfaces.
 * Para conectar el backend: implemente cada una con `fetch` y cámbielas en `src/data/services.ts`.
 */
import type {
  SessionUser, Farm, Lot, LotControl, Trap, FieldRecord, ReviewAction, ActivityItem, HistoryEntry, Planning, NewPlanningInput, Recipient,
  Application, Harvest, NewApplicationInput, NewHarvestInput, HarvestVersionInput, LotOption, MeasureUnit, ProductOption, ActivityEntry, ActivityFilters, OwnProfile, ProducerCrop, ProducerHomeSummary, LotStatus, ProducerPlanning, PlanningFilters, AppNotification, NotificationPrefs, AppUser, NewUserInput, UpdateUserInput, UserFormOptions, UserFarmAssignment, NewFarmAssignmentInput, DeletePreview, DeleteResult, AuditEntry, AdminOverview, InspectionProgram, TrapInput, LotInput, CatalogCard,
} from '../models/types';

export interface AuthRepository {
  login(email: string, password: string, remember?: boolean): Promise<SessionUser>;   // lanza Error con mensaje para mostrar
  logout(): Promise<void>;
  current(): Promise<SessionUser | null>;
  /** Solicitud de restablecimiento: el administrador asigna la nueva clave. Responde igual exista o no la cuenta. */
  requestPasswordReset(identifier: string): Promise<void>;
  /** Datos de la propia cuenta (GET /yo/perfil), más completos que la sesión. */
  profile(): Promise<OwnProfile>;
  /** Cambio de la propia contraseña (POST /auth/contrasena); el backend exige mínimo 10 caracteres. */
  changePassword(currentPassword: string, newPassword: string): Promise<void>;
  dataAsOf(): Promise<string>;                                    // fecha ISO de los datos más recientes recibidos
}

export interface LotRepository {
  farm(): Promise<Farm>;
  list(): Promise<Lot[]>;
  get(id: string): Promise<Lot>;
  control(id: string): Promise<LotControl>;
  traps(lotId?: string): Promise<Trap[]>;
  recentActivity(lotId: string): Promise<ActivityItem[]>;
  history(lotId: string): Promise<HistoryEntry[]>;
  createTrap(input: TrapInput): Promise<Trap>;               // código oficial único, formato Divipola-ruta-número y paridad RN-005
  updateTrap(code: string, input: Omit<TrapInput, 'code' | 'lotId' | 'type'>): Promise<Trap>;
  updateLot(id: string, input: LotInput): Promise<Lot>;
}

export interface ReviewRepository {
  list(): Promise<FieldRecord[]>;
  get(id: string): Promise<FieldRecord>;
  /** confirmar = acepta la VISITA completa (POST /revisiones/{visi_id}/aceptacion);
   *  corregir/rechazar = versión nueva de ESA lectura (POST /lecturas/{registro_id}/correcciones | /anulaciones). */
  resolve(id: string, action: ReviewAction): Promise<FieldRecord>;
}

export interface PlanningRepository {
  list(): Promise<Planning[]>;                                    // las del usuario en sesión (creadas o recibidas)
  get(id: string): Promise<Planning>;
  recipients(kind: 'productor' | 'tecnico'): Promise<Recipient[]>;
  create(input: NewPlanningInput): Promise<Planning>;
  respond(id: string, decision: 'Aceptada' | 'Rechazada', reason?: string): Promise<Planning>;
}

export interface ProducerRepository {
  /** GET /productor/cultivo. */
  crop(): Promise<ProducerCrop>;
  /** Bloque `productor` de GET /yo/inicio. */
  home(): Promise<ProducerHomeSummary>;
  /** GET /lotes/{id}/resumen. */
  lotStatus(lotId: string): Promise<LotStatus>;
  /** GET /lotes/{id}/historial (todas las páginas). */
  lotHistory(lotId: string): Promise<ActivityEntry[]>;
  /** GET /aplicaciones (todas las páginas). `lotId` filtra en el servidor (`lote_id`). */
  applications(lotId?: string): Promise<Application[]>;
  /** POST /aplicaciones. Idempotente por `registroId`. */
  registerApplication(a: NewApplicationInput): Promise<Application>;
  /** GET /cosechas (todas las páginas). */
  harvests(lotId?: string): Promise<Harvest[]>;
  /** POST /cosechas: alta de una cosecha nueva. */
  registerHarvest(h: NewHarvestInput): Promise<Harvest>;
  /** POST /cosechas/{registro_id}/versiones: corrige (p. ej. registra la cosecha real) o anula. */
  versionHarvest(v: HarvestVersionInput): Promise<Harvest>;
  /** Lotes que el productor puede elegir en sus formularios (GET /lotes). */
  lotOptions(): Promise<LotOption[]>;
  /** Catálogo institucional `unidad_medida`. */
  units(): Promise<MeasureUnit[]>;
  /** Catálogo `producto_fitosanitario` (puede estar vacío hasta que el ICA lo cargue). */
  products(): Promise<ProductOption[]>;
  /** GET /actividad (todas las páginas), con los filtros aplicados en el servidor. */
  history(filters?: ActivityFilters): Promise<ActivityEntry[]>;
  /** GET /planificaciones del productor (bandeja «recibidas» por omisión). */
  plannings(filters?: PlanningFilters): Promise<ProducerPlanning[]>;
  /** GET /planificaciones/{id}. */
  planning(id: string): Promise<ProducerPlanning>;
  /** POST …/aceptacion `{observacion}` o …/rechazo `{motivo}` (10–500). */
  respondPlanning(id: string, decision: 'Aceptada' | 'Rechazada', text?: string): Promise<ProducerPlanning>;
}

export interface AuditFilters {
  desde?: string;
  hasta?: string;
  categoria?: AuditEntry['type'];
  usua_id?: number;
}

export interface AdminRepository {
  overview(): Promise<AdminOverview>;
  users(): Promise<AppUser[]>;
  user(id: string): Promise<AppUser>;                              // GET /usuarios/{id}
  userFormOptions(): Promise<UserFormOptions>;                    // GET /catalogos/centro_acopio + /geografia/municipios
  createUser(i: NewUserInput): Promise<AppUser>;                   // POST /usuarios
  updateUser(id: string, i: UpdateUserInput): Promise<AppUser>;    // PATCH /usuarios/{id}
  deletePreview(id: string): Promise<DeletePreview>;               // GET /usuarios/{id}/eliminacion
  deleteUser(id: string, reason: string): Promise<DeleteResult>;   // POST /usuarios/{id}/eliminacion
  setUserActive(id: string, active: boolean): Promise<AppUser>;
  /** El administrador asigna una contraseña nueva y se la entrega él mismo a la persona (POST /usuarios/{id}/restablecimiento-contrasena). */
  assignPassword(id: string, newPassword: string): Promise<void>;
  /** Predios asignados al usuario (`GET /usuarios/{id}/predios`). */
  userFarms(id: string): Promise<UserFarmAssignment[]>;
  /** Asigna un predio al usuario (`POST /usuarios/{id}/predios`). */
  assignUserFarm(id: string, input: NewFarmAssignmentInput): Promise<UserFarmAssignment>;
  /** Revoca una asignación de predio (`DELETE /usuarios/{id}/predios/{usup_id}`). */
  revokeUserFarm(id: string, assignmentId: string): Promise<void>;
  audit(filters?: AuditFilters): Promise<AuditEntry[]>;
  farms(): Promise<Farm[]>;
  updateFarm(f: Farm): Promise<Farm>;
}

export interface ProgramRepository {
  get(): Promise<InspectionProgram>;
  saveNewVersion(p: InspectionProgram, since: string): Promise<InspectionProgram>;
  catalogs(): Promise<CatalogCard[]>;
  catalogItems(id: string): Promise<string[]>;
  saveCatalogItems(id: string, items: string[]): Promise<CatalogCard>;
}

export interface NotificationRepository {
  list(): Promise<AppNotification[]>;
  /** No leídas según el servidor (GET /yo/notificaciones/conteo), no un recuento local. */
  count(): Promise<number>;
  markRead(id: string): Promise<void>;
  markAllRead(): Promise<void>;
  prefs(): Promise<NotificationPrefs>;                       // GET /yo/preferencias-notificacion
  savePrefs(p: NotificationPrefs): Promise<NotificationPrefs>; // PUT /yo/preferencias-notificacion
}
