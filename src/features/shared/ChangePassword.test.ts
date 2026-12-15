import { describe, expect, it } from 'vitest';
import { LARGO_MINIMO_CONTRASENA, problemaDeContrasena } from './passwordPolicy';

describe('validación previa al cambio de contraseña', () => {
  it('acepta una contraseña nueva válida y confirmada', () => {
    expect(problemaDeContrasena('ClaveActual1', 'ClaveNueva2026', 'ClaveNueva2026')).toBeNull();
  });

  it('exige la contraseña actual', () => {
    expect(problemaDeContrasena('', 'ClaveNueva2026', 'ClaveNueva2026')).not.toBeNull();
  });

  it('rechaza contraseñas nuevas más cortas que el mínimo del backend', () => {
    const corta = 'a'.repeat(LARGO_MINIMO_CONTRASENA - 1);
    expect(problemaDeContrasena('ClaveActual1', corta, corta)).toContain(String(LARGO_MINIMO_CONTRASENA));
  });

  it('rechaza repetir la misma contraseña', () => {
    expect(problemaDeContrasena('ClaveActual1', 'ClaveActual1', 'ClaveActual1')).toContain('distinta');
  });

  it('rechaza una confirmación que no coincide', () => {
    expect(problemaDeContrasena('ClaveActual1', 'ClaveNueva2026', 'OtraClave2026')).toContain('no coincide');
  });
});
