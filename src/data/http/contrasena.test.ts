import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { httpProducer } from './producer';
import { ApiError } from './client';
import { validatePasswordChange } from '@/features/producer/views';

// Valores de prueba, no credenciales reales.
const ACTUAL = 'clave-actual-de-prueba';
const NUEVA = 'clave-nueva-de-prueba-2026';
const CUENTA = { username: 'ana.prueba', email: 'ana@example.org' };

describe('validación del cambio de contraseña (PW06)', () => {
  const ok = { current: ACTUAL, next: NUEVA, confirm: NUEVA };
  it('formulario válido', () => { expect(validatePasswordChange(ok, CUENTA)).toEqual({}); });
  it('exige la actual, 10 a 256 caracteres y confirmación igual', () => {
    expect(validatePasswordChange({ current: '', next: 'corta', confirm: 'corta' }, CUENTA)).toEqual({
      current: 'Escribe tu contraseña actual.', next: 'La contraseña nueva debe tener al menos 10 caracteres.',
    });
    expect(validatePasswordChange({ ...ok, next: 'x'.repeat(257), confirm: 'x'.repeat(257) }, CUENTA).next).toMatch(/256/);
    expect(validatePasswordChange({ ...ok, confirm: NUEVA + '!' }, CUENTA).confirm).toMatch(/no coincide/);
  });
  it('no igual a la actual, al usuario ni al correo (sin distinguir mayúsculas)', () => {
    expect(validatePasswordChange({ current: NUEVA, next: NUEVA, confirm: NUEVA }, CUENTA).next).toMatch(/distinta/);
    expect(validatePasswordChange({ ...ok, next: 'Ana.Prueba', confirm: 'Ana.Prueba' }, CUENTA).next).toMatch(/usuario/);
    expect(validatePasswordChange({ ...ok, next: 'ANA@EXAMPLE.ORG', confirm: 'ANA@EXAMPLE.ORG' }, CUENTA).next).toMatch(/correo/);
    expect(validatePasswordChange({ ...ok }, { username: undefined, email: null })).toEqual({});
  });
  it('no recorta espacios: la contraseña se envía tal cual', () => {
    expect(validatePasswordChange({ ...ok, next: ' ' + NUEVA, confirm: NUEVA }, CUENTA).confirm).toBeDefined();
  });
});

const json = (status: number, body: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });

describe('POST /auth/contrasena', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => { fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('envía {actual, nueva} y acepta 204 sin cuerpo', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(httpProducer.changePassword(ACTUAL, NUEVA)).resolves.toBeUndefined();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/auth/contrasena'); expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ actual: ACTUAL, nueva: NUEVA });
  });
  it('contraseña actual incorrecta: 422 con el mensaje del servidor', async () => {
    fetchMock.mockResolvedValueOnce(json(422, { detail: 'La contraseña actual no es correcta.', codigo: 'CONTRASENA_ACTUAL_INCORRECTA' }));
    await expect(httpProducer.changePassword(ACTUAL, NUEVA)).rejects.toMatchObject({ status: 422, code: 'CONTRASENA_ACTUAL_INCORRECTA', message: 'La contraseña actual no es correcta.' });
  });
  it('una nueva demasiado corta no sale del cliente', async () => {
    await expect(httpProducer.changePassword(ACTUAL, 'corta')).rejects.toBeInstanceOf(ApiError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('no escribe las contraseñas en la consola ni en el mensaje de error', async () => {
    const espias = (['log', 'info', 'warn', 'error', 'debug'] as const).map(m => vi.spyOn(console, m));
    fetchMock.mockResolvedValueOnce(json(422, { detail: 'La contraseña actual no es correcta.', codigo: 'CONTRASENA_ACTUAL_INCORRECTA' }));
    const err = (await httpProducer.changePassword(ACTUAL, NUEVA).catch(e => e)) as ApiError;
    expect(String(err.message)).not.toContain(ACTUAL); expect(String(err.message)).not.toContain(NUEVA);
    expect(JSON.stringify(err.data)).not.toContain(NUEVA);
    for (const s of espias) expect(s).not.toHaveBeenCalled();
  });
});
