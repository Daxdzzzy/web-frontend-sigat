import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { todas, MAX_PAGINAS } from './pagination';
import { ApiError } from './client';

const json = (status: number, body: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' },
  });

describe('paginación {items, siguiente}', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => { fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('recorre las páginas con el cursor opaco y conserva el orden', async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, { items: [1, 2], siguiente: 'c1' }))
      .mockResolvedValueOnce(json(200, { items: [3], siguiente: null }));
    expect(await todas<number>('/aplicaciones', { lote_id: 11 })).toEqual([1, 2, 3]);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/aplicaciones?lote_id=11');
    expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/aplicaciones?lote_id=11&cursor=c1');
  });

  it('una página vacía es un estado vacío válido', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { items: [], siguiente: null }));
    expect(await todas('/cosechas')).toEqual([]);
  });

  it('acepta `siguiente` ausente como última página', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { items: ['a'] }));
    expect(await todas('/cosechas')).toEqual(['a']);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('un arreglo plano no se confunde con una página: es un error de contrato', async () => {
    fetchMock.mockResolvedValueOnce(json(200, [{ apli_id: 'x' }]));
    await expect(todas('/aplicaciones')).rejects.toBeInstanceOf(ApiError);
  });

  it('se detiene si el servidor repite un cursor (sin ciclo infinito)', async () => {
    fetchMock.mockImplementation(async () => json(200, { items: [1], siguiente: 'igual' }));
    expect(await todas('/x')).toEqual([1, 1]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('nunca pide más de MAX_PAGINAS páginas', async () => {
    let n = 0;
    fetchMock.mockImplementation(async () => json(200, { items: [n], siguiente: `c${++n}` }));
    const r = await todas('/x');
    expect(fetchMock).toHaveBeenCalledTimes(MAX_PAGINAS);
    expect(r).toHaveLength(MAX_PAGINAS);
  });

  it('propaga los errores HTTP y de red como ApiError', async () => {
    fetchMock.mockResolvedValueOnce(json(403, { detail: 'Sin permiso', codigo: 'PROHIBIDO' }));
    await expect(todas('/aplicaciones')).rejects.toMatchObject({ status: 403, code: 'PROHIBIDO' });
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(todas('/aplicaciones')).rejects.toMatchObject({ status: 0 });
  });
});
