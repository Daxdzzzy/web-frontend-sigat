/**
 * Utilidades para los registros que crea el cliente (autorreportes del productor).
 * - `uuidV7`: el backend pide que el cliente genere el identificador del registro (UUID v7) para que
 *   reintentar el envío no duplique (`apli_registro_id`, `cose_registro_id`).
 * - `isoConZona`: el backend exige fechas-hora con zona horaria (`AwareDatetime`).
 */
const p2 = (n: number) => String(n).padStart(2, '0');

/** UUID versión 7 (RFC 9562): 48 bits de milisegundos Unix + aleatorio criptográfico. */
export function uuidV7(ahoraMs: number = Date.now(), aleatorio: (b: Uint8Array<ArrayBuffer>) => void = b => { crypto.getRandomValues(b); }): string {
  const b = new Uint8Array(16);
  aleatorio(b);
  let t = Math.floor(ahoraMs);
  for (let i = 5; i >= 0; i--) { b[i] = t % 256; t = Math.floor(t / 256); }
  b[6] = (b[6] & 0x0f) | 0x70; // versión 7
  b[8] = (b[8] & 0x3f) | 0x80; // variante RFC 9562
  const h = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Fecha-hora ISO 8601 con la zona horaria local del navegador, p. ej. `2026-12-05T09:30:00-05:00`. */
export function isoConZona(x: Date): string {
  const off = -x.getTimezoneOffset();
  const s = off >= 0 ? '+' : '-';
  const a = Math.abs(off);
  return `${x.getFullYear()}-${p2(x.getMonth() + 1)}-${p2(x.getDate())}T${p2(x.getHours())}:${p2(x.getMinutes())}:${p2(x.getSeconds())}${s}${p2(Math.floor(a / 60))}:${p2(a % 60)}`;
}

/** AAAA-MM-DD local de un instante. */
export const fechaLocal = (x: Date) => `${x.getFullYear()}-${p2(x.getMonth() + 1)}-${p2(x.getDate())}`;

/**
 * Instante de observación de un hecho que el usuario fecha solo con el día (input type=date).
 * Hoy → la hora actual (el backend rechaza instantes futuros); un día pasado → 12:00 hora local de ese
 * día, para que el día no cambie al convertir zonas. Siempre con zona horaria.
 */
export function observacionDeFecha(fecha: string, ahora: Date = new Date()): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw new Error(`Fecha no válida: ${fecha}`);
  if (fecha === fechaLocal(ahora)) return isoConZona(ahora);
  const [y, m, d] = fecha.split('-').map(Number);
  return isoConZona(new Date(y, m - 1, d, 12, 0, 0));
}

/**
 * Operación de alta idempotente: el mismo contenido conserva el mismo identificador (y el mismo
 * instante de observación) entre reintentos; si el usuario cambia el formulario es otra operación y
 * recibe un identificador nuevo. Así un reintento tras un fallo de red no duplica el registro y un
 * contenido distinto no choca con el anterior (409 `REGISTRO_EXISTENTE`).
 */
export interface OperacionAlta { huella: string; registroId: string; observadoEn: string }
export function operacionPara(
  previa: OperacionAlta | null, huella: string, observadoEn: () => string, nuevoId: () => string = uuidV7,
): OperacionAlta {
  if (previa && previa.huella === huella) return previa;
  return { huella, registroId: nuevoId(), observadoEn: observadoEn() };
}
