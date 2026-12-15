import { describe, expect, it } from 'vitest';
import { toSessionUser } from './repositories';
import { ApiError } from './client';

const base = {
  id: 7, nombre: 'Ana Prueba', iniciales: 'AP', usuario: 'ana.prueba', correo: null,
  rol_descripcion: '', predio_etiqueta: null, requiere_cambio_contrasena: false,
};

describe('roles con acceso a la web', () => {
  it('traduce los tres roles web', () => {
    expect(toSessionUser({ ...base, rol: 'ADMINISTRADOR' }).role).toBe('ADMIN');
    expect(toSessionUser({ ...base, rol: 'AGRONOMO_SUPERVISOR' }).role).toBe('AGRONOMO');
    expect(toSessionUser({ ...base, rol: 'PRODUCTOR' }).role).toBe('PRODUCTOR');
  });

  it('el técnico no abre la web (solo móvil)', () => {
    expect(() => toSessionUser({ ...base, rol: 'TECNICO' })).toThrow(ApiError);
    try {
      toSessionUser({ ...base, rol: 'TECNICO' });
    } catch (e) {
      expect(e).toBeInstanceOf(ApiError);
      expect((e as ApiError).status).toBe(403);
    }
  });

  it('expone mustChangePassword desde requiere_cambio_contrasena', () => {
    expect(toSessionUser({ ...base, rol: 'ADMINISTRADOR', requiere_cambio_contrasena: true }).mustChangePassword).toBe(true);
    expect(toSessionUser({ ...base, rol: 'ADMINISTRADOR', requiere_cambio_contrasena: false }).mustChangePassword).toBe(false);
  });
});
