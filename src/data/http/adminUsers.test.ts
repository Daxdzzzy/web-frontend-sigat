import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { codigoTecnicoValido } from '@/core/utils/validaciones';
import {
  httpAdmin,
  toActualizacionUsuario,
  toAdminFarm,
  toAppUser,
  toFarmAssignment,
  toNuevaAsignacionPredio,
  toNuevoUsuario,
} from './repositories';

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
  });

const usuarioApiBase = {
  usua_id: 42,
  pers_cc: 1094123456,
  nombre: 'Carlos',
  apellido: 'Rojas',
  nombre_completo: 'Carlos Rojas',
  iniciales: 'CR',
  correo: 'carlos.rojas@sigat.gov.co',
  telefono: '3001234567',
  direccion: 'Vereda El Mirador',
  usuario: 'crojas',
  rol: 'TECNICO' as const,
  rol_descripcion: 'Técnico de campo',
  acceso: 'solo_movil' as const,
  activo: true,
  proveedor: 'local' as const,
  ultimo_acceso: null,
  requiere_cambio_contrasena: true,
  cent_id: 3,
  muni_id: null,
  tecn_codigo: '54518001',
  predios: 2,
};

describe('QA-02: adaptadores y validaciones de usuarios del administrador', () => {
  it('valida tecn_codigo con exactamente 8 dígitos numéricos', () => {
    expect(codigoTecnicoValido('54518001')).toBe(true);
    expect(codigoTecnicoValido('5451801')).toBe(false);
    expect(codigoTecnicoValido('545180011')).toBe(false);
    expect(codigoTecnicoValido('54518A01')).toBe(false);
    expect(codigoTecnicoValido('')).toBe(false);
  });

  it('traduce UsuarioAdmin (snake_case) a AppUser (camelCase) incluyendo tecn_codigo y predios', () => {
    const user = toAppUser(usuarioApiBase);
    expect(user).toMatchObject({
      id: '42',
      cedula: '1094123456',
      firstName: 'Carlos',
      lastName: 'Rojas',
      name: 'Carlos Rojas',
      username: 'crojas',
      role: 'Técnico',
      access: 'Solo móvil',
      active: true,
      centerId: '3',
      municipalityId: undefined,
      technicianCode: '54518001',
      farmCount: 2,
    });
  });

  it('construye NuevoUsuario con datos_rol dinámicos según rol', () => {
    const tecnico = toNuevoUsuario({
      cedula: '1094123456',
      firstName: 'Carlos',
      lastName: 'Rojas',
      email: 'carlos@sigat.gov.co',
      username: 'crojas',
      password: 'ClaveTemporal123',
      role: 'Técnico',
      centerId: '3',
      technicianCode: '54518001',
      municipalityId: '99',
    });
    expect(tecnico.rol).toBe('TECNICO');
    expect(tecnico.datos_rol).toEqual({
      cent_id: 3,
      muni_id: null,
      tecn_codigo: '54518001',
    });

    const productor = toNuevoUsuario({
      cedula: '1094000001',
      firstName: 'Ana',
      lastName: 'Gómez',
      email: 'ana@correo.com',
      username: 'agomez',
      password: '',
      role: 'Productor',
      centerId: '3',
      technicianCode: '54518001',
      municipalityId: '54518',
    });
    expect(productor.rol).toBe('PRODUCTOR');
    expect(productor.contrasena_temporal).toBeNull();
    expect(productor.datos_rol).toEqual({
      cent_id: null,
      muni_id: 54518,
      tecn_codigo: null,
    });
  });

  it('construye ActualizacionUsuario enviando tecn_codigo cuando cambian datos del rol', () => {
    const patch = toActualizacionUsuario({
      centerId: '4',
      technicianCode: '54518002',
    });
    expect(patch).toEqual({
      datos_rol: {
        cent_id: 4,
        muni_id: null,
        tecn_codigo: '54518002',
      },
    });
  });

  it('traduce AsignacionPredio y Predio de snake_case a camelCase', () => {
    expect(
      toFarmAssignment({
        usup_id: 10,
        usua_id: 42,
        pred_id: 7,
        pred_nombre: 'Finca El Mirador',
        desde: '2026-11-01',
        hasta: null,
        asignado_por: 1,
      }),
    ).toEqual({
      id: '10',
      userId: '42',
      farmId: '7',
      farmName: 'Finca El Mirador',
      from: '2026-11-01',
      to: null,
      assignedBy: '1',
    });

    expect(
      toNuevaAsignacionPredio({ farmId: '7', from: '2026-11-01', to: '' }),
    ).toEqual({
      pred_id: 7,
      desde: '2026-11-01',
      hasta: null,
    });

    expect(
      toAdminFarm({
        pred_id: 7,
        pred_nombre: 'Finca El Mirador',
        pred_codigo: 'PR-007',
        pred_area: '12.50',
        total_lotes: 4,
        municipio: 'Pamplona',
        departamento: 'Norte de Santander',
        responsable_tecnico: 'Laura Díaz',
      }),
    ).toEqual({
      id: '7',
      name: 'Finca El Mirador',
      extensionHa: 12.5,
      lotCount: 4,
      code: 'PR-007',
      municipality: 'Pamplona',
      department: 'Norte de Santander',
      responsible: 'Laura Díaz',
    });
  });
});

describe('QA-02: endpoints HTTP de httpAdmin para usuarios y asignación de predios', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('consume GET/POST/DELETE de /usuarios/{id}/predios y GET /predios', async () => {
    const asignacionApi = {
      usup_id: 15,
      usua_id: 42,
      pred_id: 7,
      pred_nombre: 'Finca El Mirador',
      desde: '2026-12-01',
      hasta: null,
      asignado_por: 1,
    };
    fetchMock
      .mockResolvedValueOnce(json(200, [asignacionApi]))
      .mockResolvedValueOnce(json(201, asignacionApi))
      .mockResolvedValueOnce(json(204))
      .mockResolvedValueOnce(
        json(200, [
          {
            pred_id: 7,
            pred_nombre: 'Finca El Mirador',
            pred_codigo: 'PR-007',
            pred_area: '10.0',
            total_lotes: 3,
            municipio: 'Pamplona',
            departamento: 'Norte de Santander',
            responsable_tecnico: null,
          },
        ]),
      );

    const list = await httpAdmin.userFarms('42');
    expect(list).toHaveLength(1);
    expect(list[0].farmName).toBe('Finca El Mirador');
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/usuarios/42/predios');

    const created = await httpAdmin.assignUserFarm('42', {
      farmId: '7',
      from: '2026-12-01',
      to: null,
    });
    expect(created.id).toBe('15');
    expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/usuarios/42/predios');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body as string)).toEqual({
      pred_id: 7,
      desde: '2026-12-01',
      hasta: null,
    });

    await httpAdmin.revokeUserFarm('42', '15');
    expect(fetchMock.mock.calls[2][0]).toBe('/api/v1/usuarios/42/predios/15');
    expect(fetchMock.mock.calls[2][1].method).toBe('DELETE');

    const farms = await httpAdmin.farms();
    expect(farms).toHaveLength(1);
    expect(farms[0]).toMatchObject({ id: '7', name: 'Finca El Mirador', extensionHa: 10, lotCount: 3 });
  });

  it('consume activación, restablecimiento de contraseña y listado de usuarios', async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, { items: [usuarioApiBase], siguiente: null }))
      .mockResolvedValueOnce(json(200, { ...usuarioApiBase, activo: false }))
      .mockResolvedValueOnce(json(204));

    const users = await httpAdmin.users();
    expect(users).toHaveLength(1);
    expect(users[0].technicianCode).toBe('54518001');

    const toggled = await httpAdmin.setUserActive('42', false);
    expect(toggled.active).toBe(false);
    expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/usuarios/42/activacion');

    await httpAdmin.assignPassword('42', 'NuevaClaveTemporal1');
    expect(fetchMock.mock.calls[2][0]).toBe('/api/v1/usuarios/42/restablecimiento-contrasena');
    expect(JSON.parse(fetchMock.mock.calls[2][1].body as string)).toEqual({
      nueva_contrasena: 'NuevaClaveTemporal1',
      exigir_cambio: true,
    });
  });
});
