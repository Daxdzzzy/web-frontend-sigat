import { describe, expect, it } from 'vitest';
import { UUID_RE, isoConZona, observacionDeFecha, operacionPara, uuidV7 } from './registro';

describe('uuidV7', () => {
  it('genera UUID v7 válidos y distintos', () => {
    const a = uuidV7(); const b = uuidV7();
    expect(a).toMatch(UUID_RE); expect(b).toMatch(UUID_RE);
    expect(a[14]).toBe('7');
    expect('89ab').toContain(a[19]);
    expect(a).not.toBe(b);
  });

  it('codifica los milisegundos Unix en los primeros 48 bits (ordenable por tiempo)', () => {
    const ceros = (b: Uint8Array) => { b.fill(0); };
    expect(uuidV7(0x0123456789ab, ceros)).toBe('01234567-89ab-7000-8000-000000000000');
    expect(uuidV7(1000, ceros) < uuidV7(2000, ceros)).toBe(true);
  });
});

describe('fechas con zona horaria', () => {
  const ZONA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/;

  it('isoConZona produce ISO 8601 con desplazamiento y conserva el instante', () => {
    const x = new Date(2026, 11, 5, 9, 30, 15);
    const s = isoConZona(x);
    expect(s).toMatch(ZONA);
    expect(s.startsWith('2026-12-05T09:30:15')).toBe(true);
    expect(Date.parse(s)).toBe(x.getTime());
  });

  it('hoy usa la hora actual (nunca un instante futuro)', () => {
    const ahora = new Date(2026, 11, 5, 8, 0, 0);
    expect(Date.parse(observacionDeFecha('2026-12-05', ahora))).toBe(ahora.getTime());
  });

  it('un día pasado usa las 12:00 locales de ese día', () => {
    const s = observacionDeFecha('2026-11-30', new Date(2026, 11, 5, 8));
    expect(s).toMatch(ZONA);
    expect(s.startsWith('2026-11-30T12:00:00')).toBe(true);
  });

  it('rechaza fechas mal formadas', () => {
    expect(() => observacionDeFecha('30/11/2026')).toThrow();
  });
});

describe('idempotencia de la operación de alta', () => {
  let n = 0; const id = () => `id-${++n}`;

  it('el mismo contenido conserva registro_id e instante entre reintentos', () => {
    const a = operacionPara(null, 'h1', () => 't1', id);
    const b = operacionPara(a, 'h1', () => 't2', id);
    expect(b).toBe(a);
    expect(b.observadoEn).toBe('t1');
  });

  it('un contenido distinto es otra operación con un registro_id nuevo', () => {
    const a = operacionPara(null, 'h1', () => 't1', id);
    const b = operacionPara(a, 'h2', () => 't2', id);
    expect(b.registroId).not.toBe(a.registroId);
    expect(b.observadoEn).toBe('t2');
  });
});
