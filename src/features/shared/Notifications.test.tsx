import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Notifications from './Notifications';
import { PageMetaProvider } from '@/app/pageMeta';
import { services } from '@/data/services';
import type { AppNotification } from '@/data/models/types';

vi.mock('@/app/auth', () => ({
  useAuth: () => ({ user: { id: '1', name: 'Admin SIGAT', initials: 'AS', role: 'ADMIN', roleLabel: 'Administrador', email: 'admin@ejemplo.test' } }),
  HOME: { ADMIN: '/admin/inicio', AGRONOMO: '/agronomo/inicio', PRODUCTOR: '/productor/inicio' },
}));
vi.mock('@/data/services', () => ({
  services: { notifications: { list: vi.fn(), count: vi.fn(), markRead: vi.fn(), markAllRead: vi.fn() } },
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const avisos: AppNotification[] = [
  { id: '1', title: 'Lote asignado', body: 'Se te asignó el lote L-01', at: '2026-12-08T10:00:00Z', read: false },
  { id: '2', title: 'Planificación aceptada', body: 'El productor aceptó la actividad', at: '2026-12-07T09:00:00Z', read: true },
];

let container: HTMLDivElement;
let root: Root;
const api = vi.mocked(services.notifications);

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  api.list.mockResolvedValue(avisos);
  api.markRead.mockResolvedValue();
  api.markAllRead.mockResolvedValue();
});

afterEach(async () => {
  await act(async () => { root.unmount(); });
  container.remove();
  vi.clearAllMocks();
});

async function flush() {
  await act(async () => { await new Promise(r => setTimeout(r, 0)); });
}

async function renderInbox() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={qc}>
        <PageMetaProvider>
          <MemoryRouter>
            <Notifications />
          </MemoryRouter>
        </PageMetaProvider>
      </QueryClientProvider>,
    );
  });
  await flush();
}

const boton = (texto: string) => [...container.querySelectorAll('button')].find(b => b.textContent?.trim() === texto);

describe('bandeja de notificaciones', () => {
  it('lista los avisos e indica cuántos siguen sin leer', async () => {
    await renderInbox();
    expect(container.textContent).toContain('Lote asignado');
    expect(container.textContent).toContain('1 sin leer');
  });

  it('marca como leída solo la notificación elegida y recarga la lista', async () => {
    await renderInbox();
    const antes = api.list.mock.calls.length;
    await act(async () => { boton('Marcar como leída')?.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    await flush();
    expect(api.markRead).toHaveBeenCalledWith('1');
    expect(api.markAllRead).not.toHaveBeenCalled();
    expect(api.list.mock.calls.length).toBeGreaterThan(antes);
  });

  it('la acción de marcar todas solo aparece cuando hay pendientes', async () => {
    await renderInbox();
    expect(boton('Marcar todas como leídas')).toBeDefined();
    api.list.mockResolvedValue(avisos.map(a => ({ ...a, read: true })));
    await act(async () => { boton('Marcar todas como leídas')?.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    await flush();
    expect(boton('Marcar todas como leídas')).toBeUndefined();
  });

  it('un error de carga no se muestra como bandeja vacía', async () => {
    api.list.mockRejectedValue(new Error('La conexión falló'));
    await renderInbox();
    expect(container.textContent).not.toContain('No tienes notificaciones.');
  });

  it('sin avisos muestra el estado vacío', async () => {
    api.list.mockResolvedValue([]);
    await renderInbox();
    expect(container.textContent).toContain('No tienes notificaciones.');
  });
});
