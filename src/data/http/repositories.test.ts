import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { httpAdmin, httpNotifications, toAdminOverview, toAuditEntry, toNotificationPrefs } from './repositories';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

describe('adaptadores HTTP de administración', () => {
  it('toAuditEntry traduce EntradaAuditoria del backend al tipo AuditEntry de la web', () => {
    const entrada = toAuditEntry({
      bita_id: 42,
      bita_t_registro: '2026-12-01T14:30:00Z',
      usua_id: 7,
      usuario: 'admin.local',
      bita_tabla: 'usuario',
      bita_registro: '12',
      bita_accion: 'UPDATE',
      categoria: 'Usuarios',
      resumen: 'Usuario actualizado · #12',
      detalle: null,
    });

    expect(entrada).toEqual({
      at: '2026-12-01T14:30:00Z',
      user: 'admin.local',
      action: 'Usuario actualizado · #12',
      entity: 'usuario #12',
      type: 'Usuarios',
    });
  });

  it('toAuditEntry usa "Sistema" cuando usuario es null', () => {
    const entrada = toAuditEntry({
      bita_id: 9,
      bita_t_registro: '2026-12-01T08:00:00Z',
      usua_id: null,
      usuario: null,
      bita_tabla: 'paquete_campo',
      bita_registro: '3',
      bita_accion: 'SYNC',
      categoria: 'Sistema',
      resumen: 'Paquete generado · #3',
      detalle: null,
    });

    expect(entrada.user).toBe('Sistema');
    expect(entrada.type).toBe('Sistema');
  });

  it('toAdminOverview traduce ResumenAdministracion al tipo AdminOverview', () => {
    const resumen = toAdminOverview({
      usuarios_activos: 14,
      roles: 4,
      trampas: 36,
      predios: 3,
      sistema: [
        { etiqueta: 'Base de datos', valor: 'Operativa', tono: 'ok' },
        { etiqueta: 'Programa de inspección', valor: 'Sin umbral ICA', tono: 'warn' },
      ],
      recientes: [
        {
          bita_id: 101,
          bita_t_registro: '2026-12-01T15:00:00Z',
          usua_id: 1,
          usuario: 'jhayder',
          bita_tabla: 'usuario',
          bita_registro: '5',
          bita_accion: 'INSERT',
          categoria: 'Usuarios',
          resumen: 'Usuario creado · #5',
          detalle: null,
        },
      ],
      pendientes: [
        { titulo: 'Umbral de exportación', nota: 'Pendiente de definición oficial del ICA', destacado: true },
      ],
    });

    expect(resumen).toEqual({
      activeUsers: 14,
      roles: 4,
      traps: 36,
      farms: 3,
      system: [
        { label: 'Base de datos', value: 'Operativa', tone: 'ok' },
        { label: 'Programa de inspección', value: 'Sin umbral ICA', tone: 'warn' },
      ],
      recent: [
        { text: 'Usuario creado · #5', meta: 'jhayder · Usuarios · 2026-12-01T15:00:00Z' },
      ],
      pending: [
        { title: 'Umbral de exportación', note: 'Pendiente de definición oficial del ICA', highlight: true },
      ],
    });
  });

  it('toAdminOverview soporta listas vacías sin fallar', () => {
    const resumen = toAdminOverview({
      usuarios_activos: 0,
      roles: 4,
      trampas: 0,
      predios: 0,
      sistema: [],
      recientes: [],
      pendientes: [],
    });

    expect(resumen.activeUsers).toBe(0);
    expect(resumen.system).toEqual([]);
    expect(resumen.recent).toEqual([]);
    expect(resumen.pending).toEqual([]);
  });
});

describe('httpAdmin.overview y httpAdmin.audit', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => { fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('overview consulta /admin/resumen y devuelve AdminOverview traducido', async () => {
    fetchMock.mockResolvedValueOnce(json(200, {
      usuarios_activos: 5,
      roles: 4,
      trampas: 12,
      predios: 2,
      sistema: [{ etiqueta: 'BD', valor: 'OK', tono: 'ok' }],
      recientes: [],
      pendientes: [],
    }));

    const out = await httpAdmin.overview();
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/admin/resumen');
    expect(out.activeUsers).toBe(5);
    expect(out.farms).toBe(2);
    expect(out.system[0]).toEqual({ label: 'BD', value: 'OK', tone: 'ok' });
  });

  it('audit envía filtros en query y recorre páginas de /auditoria', async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, {
        items: [{
          bita_id: 2,
          bita_t_registro: '2026-12-01T10:00:00Z',
          usua_id: 3,
          usuario: 'ana',
          bita_tabla: 'usuario',
          bita_registro: '3',
          bita_accion: 'UPDATE',
          categoria: 'Usuarios',
          resumen: 'Actualizado',
          detalle: null,
        }],
        siguiente: 'cur-2',
      }))
      .mockResolvedValueOnce(json(200, {
        items: [{
          bita_id: 1,
          bita_t_registro: '2026-12-01T09:00:00Z',
          usua_id: null,
          usuario: null,
          bita_tabla: 'usuario',
          bita_registro: '1',
          bita_accion: 'INSERT',
          categoria: 'Usuarios',
          resumen: 'Creado',
          detalle: null,
        }],
        siguiente: null,
      }));

    const rows = await httpAdmin.audit({
      categoria: 'Usuarios',
      desde: '2026-12-01T00:00:00Z',
      usua_id: 3,
    });

    const firstUrl = String(fetchMock.mock.calls[0][0]);
    expect(firstUrl).toContain('/api/v1/auditoria?');
    expect(firstUrl).toContain('categoria=Usuarios');
    expect(firstUrl).toContain('desde=2026-12-01T00%3A00%3A00Z');
    expect(firstUrl).toContain('usua_id=3');
    expect(String(fetchMock.mock.calls[1][0])).toContain('cursor=cur-2');
    expect(rows).toHaveLength(2);
    expect(rows[0].user).toBe('ana');
    expect(rows[1].user).toBe('Sistema');
  });
});

describe('preferencias de notificación', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('lee y guarda con los nombres del contrato', async () => {
    const api = { activas: true, categorias: { asignacion: true, sincronizacion: false } };
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(api), { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await httpNotifications.prefs()).toEqual({ active: true, categories: { asignacion: true, sincronizacion: false } });
    await httpNotifications.savePrefs({ active: false, categories: { asignacion: true, sincronizacion: false } });
    const [url, init] = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/yo\/preferencias-notificacion$/);
    expect(init.method).toBe('PUT');
    expect(JSON.parse(String(init.body))).toEqual({ activas: false, categorias: { asignacion: true, sincronizacion: false } });
  });
  it('tolera categorías ausentes', () => expect(toNotificationPrefs({ activas: false } as never)).toEqual({ active: false, categories: {} }));
});
