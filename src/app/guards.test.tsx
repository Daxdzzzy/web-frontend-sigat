import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './auth';
import { RoleGuard, RootRedirect } from './guards';
import { UNAUTHORIZED_EVENT } from '@/data/http/client';
import { services } from '@/data/services';
import type { SessionUser } from '@/data/models/types';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const makeUser = (role: SessionUser['role']): SessionUser => ({
  id: '1',
  name: 'Usuario Prueba',
  initials: 'UP',
  role,
  roleLabel: role === 'ADMIN' ? 'Administrador' : role === 'AGRONOMO' ? 'Agrónomo' : 'Productor',
  email: 'test@sigat.co',
});

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => { root.unmount(); });
  container.remove();
  vi.restoreAllMocks();
});

async function renderRoutes(initialPath: string, currentUser: SessionUser | null) {
  vi.spyOn(services.auth, 'current').mockResolvedValue(currentUser);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <MemoryRouter initialEntries={[initialPath]}>
            <Routes>
              <Route path="/" element={<RootRedirect />} />
              <Route path="/login" element={<div data-testid="page">LOGIN</div>} />
              <Route element={<RoleGuard role="ADMIN" />}>
                <Route path="/admin/inicio" element={<div data-testid="page">ADMIN_HOME</div>} />
              </Route>
              <Route element={<RoleGuard role="AGRONOMO" />}>
                <Route path="/agronomo/inicio" element={<div data-testid="page">AGRO_HOME</div>} />
              </Route>
              <Route element={<RoleGuard role="PRODUCTOR" />}>
                <Route path="/productor/inicio" element={<div data-testid="page">PROD_HOME</div>} />
              </Route>
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    );
  });
}

describe('RoleGuard y RootRedirect', () => {
  it('sin sesión redirige a /login desde una ruta protegida', async () => {
    await renderRoutes('/admin/inicio', null);
    expect(container.textContent).toBe('LOGIN');
  });

  it('un PRODUCTOR intentando entrar a /admin/inicio es redirigido a /productor/inicio', async () => {
    await renderRoutes('/admin/inicio', makeUser('PRODUCTOR'));
    expect(container.textContent).toBe('PROD_HOME');
  });

  it('un ADMIN entrando a /admin/inicio renderiza la vista protegida', async () => {
    await renderRoutes('/admin/inicio', makeUser('ADMIN'));
    expect(container.textContent).toBe('ADMIN_HOME');
  });

  it('RootRedirect lleva al AGRONOMO a /agronomo/inicio y sin sesión a /login', async () => {
    await renderRoutes('/', makeUser('AGRONOMO'));
    expect(container.textContent).toBe('AGRO_HOME');

    await renderRoutes('/', null);
    expect(container.textContent).toBe('LOGIN');
  });
});

describe('AuthProvider: sesión expirada', () => {
  it('activa sessionExpired cuando llega sigat:unauthorized y permite limpiarlo', async () => {
    vi.spyOn(services.auth, 'current').mockResolvedValue(makeUser('ADMIN'));
    const qc = new QueryClient();
    let authSnapshot: ReturnType<typeof useAuth> | null = null;

    function Probe() {
      authSnapshot = useAuth();
      return <div>{authSnapshot.sessionExpired ? 'EXPIRED' : 'ACTIVE'}</div>;
    }

    await act(async () => {
      root.render(
        <QueryClientProvider client={qc}>
          <AuthProvider><Probe /></AuthProvider>
        </QueryClientProvider>,
      );
    });

    expect(container.textContent).toBe('ACTIVE');
    expect(authSnapshot!.user?.role).toBe('ADMIN');

    await act(async () => {
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    });

    expect(container.textContent).toBe('EXPIRED');
    expect(authSnapshot!.user).toBeNull();

    await act(async () => {
      authSnapshot!.clearSessionExpired();
    });

    expect(container.textContent).toBe('ACTIVE');
  });
});
