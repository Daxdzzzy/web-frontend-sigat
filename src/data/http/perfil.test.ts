import { describe, expect, it } from 'vitest';
import { toOwnProfile } from './repositories';

const api = {
  usua_id: 7, nombre: 'Ana Prueba', usuario: 'ana.prueba', correo: 'ana@ejemplo.test',
  telefono: '3001234567', rol: 'AGRONOMO_SUPERVISOR', rol_descripcion: 'Agrónomo',
  foto_arch_id: null, foto_url: null, actualizado_en: '2026-11-30T10:00:00Z',
};

describe('perfil propio', () => {
  it('traduce los campos de la base al modelo de la pantalla', () => {
    expect(toOwnProfile(api)).toEqual({
      name: 'Ana Prueba',
      username: 'ana.prueba',
      email: 'ana@ejemplo.test',
      phone: '3001234567',
      roleLabel: 'Agrónomo',
      photoUrl: null,
      updatedAt: '2026-11-30T10:00:00Z',
    });
  });

  it('conserva vacíos los datos que la cuenta no tiene registrados', () => {
    expect(toOwnProfile({ ...api, correo: null, telefono: null }).email).toBeNull();
    expect(toOwnProfile({ ...api, correo: null, telefono: null }).phone).toBeNull();
  });
});
