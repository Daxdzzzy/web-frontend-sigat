import { describe, expect, it } from 'vitest';
import type { RouteObject } from 'react-router-dom';
import { MENU } from './AppShell';
import { HOME } from './auth';
import { router } from './router';
import type { Role } from '@/data/models/types';

function collectPaths(routes: RouteObject[]): string[] {
  const paths: string[] = [];
  for (const r of routes) {
    if (r.path) paths.push(r.path);
    if (r.children) paths.push(...collectPaths(r.children));
  }
  return paths;
}

describe('integridad del panel único (rutas y menú por rol)', () => {
  const allPaths = collectPaths(router.routes);
  const pathSet = new Set(allPaths);
  const roles: Role[] = ['ADMIN', 'AGRONOMO', 'PRODUCTOR'];

  it('cada rol tiene una ruta HOME registrada en el router', () => {
    for (const role of roles) {
      expect(pathSet.has(HOME[role])).toBe(true);
    }
  });

  it('todas las entradas de MENU por rol existen en router.routes y no se repiten', () => {
    for (const role of roles) {
      const items = MENU[role];
      expect(items.length).toBeGreaterThan(0);
      const seen = new Set<string>();
      for (const item of items) {
        expect(pathSet.has(item.to), `Ruta faltante en router: ${item.to}`).toBe(true);
        expect(seen.has(item.to), `Ruta duplicada en MENU[${role}]: ${item.to}`).toBe(false);
        seen.add(item.to);
      }
    }
  });

  it('cada rol tiene su ruta de perfil y su prefijo aislado', () => {
    expect(pathSet.has('/admin/perfil')).toBe(true);
    expect(pathSet.has('/agronomo/perfil')).toBe(true);
    expect(pathSet.has('/productor/perfil')).toBe(true);
    for (const item of MENU.ADMIN) expect(item.to.startsWith('/admin/')).toBe(true);
    for (const item of MENU.AGRONOMO) expect(item.to.startsWith('/agronomo/')).toBe(true);
    for (const item of MENU.PRODUCTOR) expect(item.to.startsWith('/productor/')).toBe(true);
  });
});
