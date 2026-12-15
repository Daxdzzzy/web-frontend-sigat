import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminHome from './AdminHome';
import { PageMetaProvider } from '@/app/pageMeta';
import { services } from '@/data/services';
import type { AdminOverview } from '@/data/models/types';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

async function flush() {
  await act(async () => { await new Promise(r => setTimeout(r, 0)); });
}

async function renderAdminHome(waitForData = true) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={qc}>
        <PageMetaProvider>
          <MemoryRouter>
            <AdminHome />
          </MemoryRouter>
        </PageMetaProvider>
      </QueryClientProvider>,
    );
  });
  if (waitForData) await flush();
}

describe('AdminHome', () => {
  it('muestra estado de carga mientras responde la API', async () => {
    vi.spyOn(services.admin, 'overview').mockReturnValue(new Promise(() => {}));
    await renderAdminHome(false);
    expect(container.textContent).toContain('Cargando');
  });

  it('muestra error y permite reintentar la consulta', async () => {
    const spy = vi.spyOn(services.admin, 'overview')
      .mockRejectedValueOnce(new Error('Sin conexión con el servidor'))
      .mockResolvedValueOnce({
        activeUsers: 3, roles: 4, traps: 8, farms: 1,
        system: [{ label: 'Base de datos', value: 'Operativa', tone: 'ok' }],
        recent: [], pending: [],
      });

    await renderAdminHome();
    expect(container.textContent).toContain('Sin conexión con el servidor');

    const btn = container.querySelector('button');
    expect(btn?.textContent).toContain('Reintentar');

    await act(async () => { btn?.click(); });
    await flush();
    expect(spy).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain('Operativa');
  });

  it('renderiza los 4 KPIs y secciones con datos reales', async () => {
    const data: AdminOverview = {
      activeUsers: 15,
      roles: 4,
      traps: 42,
      farms: 3,
      system: [{ label: 'Base de datos', value: 'Operativa', tone: 'ok' }],
      recent: [{ text: 'Usuario creado · #9', meta: 'admin · Usuarios · 2026-12-01' }],
      pending: [{ title: 'Umbral oficial ICA', note: 'Sin umbral configurado', highlight: true }],
    };
    vi.spyOn(services.admin, 'overview').mockResolvedValue(data);

    await renderAdminHome();
    expect(container.textContent).toContain('Usuarios activos');
    expect(container.textContent).toContain('15');
    expect(container.textContent).toContain('Predios configurados');
    expect(container.textContent).toContain('42');
    expect(container.textContent).toContain('Usuario creado · #9');
    expect(container.textContent).toContain('Umbral oficial ICA');
  });

  it('muestra mensajes de estado vacío cuando sistema, recientes y pendientes vienen vacíos', async () => {
    vi.spyOn(services.admin, 'overview').mockResolvedValue({
      activeUsers: 0, roles: 4, traps: 0, farms: 0,
      system: [], recent: [], pending: [],
    });

    await renderAdminHome();
    expect(container.textContent).toContain('Sin indicadores disponibles.');
    expect(container.textContent).toContain('Sin actividad reciente registrada.');
    expect(container.textContent).toContain('No hay configuraciones pendientes en el programa.');
  });
});
