/**
 * Paginación por cursor de `sigat-durazno-api`: los listados devuelven `{items, siguiente}` (cursor
 * opaco; `siguiente` null o ausente en la última página). Lo usan todos los listados paginados.
 */
import { http, ApiError } from './client';

export interface ApiPagina<T> { items: T[]; siguiente?: string | null }

type Query = Record<string, string | number | boolean | null | undefined>;

/** Tope de páginas por consulta (el backend entrega hasta 50 por página). */
export const MAX_PAGINAS = 50;

/**
 * Recorre todas las páginas de un listado y devuelve sus elementos en el orden del servidor.
 * Una respuesta sin cuerpo cuenta como lista vacía; una respuesta que no tiene `items` (p. ej. un
 * arreglo plano o un objeto distinto) es un error: así no se confunde un contrato roto con «sin datos».
 * Si el servidor repite un cursor se detiene para no entrar en un ciclo infinito.
 */
export async function todas<T>(path: string, query: Query = {}, signal?: AbortSignal): Promise<T[]> {
  const out: T[] = [];
  const vistos = new Set<string>();
  let cursor: string | undefined;
  for (let i = 0; i < MAX_PAGINAS; i++) {
    const r = await http.get<ApiPagina<T> | undefined>(path, { ...query, cursor }, signal);
    if (r == null) break;
    if (!Array.isArray((r as ApiPagina<T>).items)) {
      throw new ApiError('El servidor devolvió una respuesta inesperada para este listado.', 500, r);
    }
    out.push(...r.items);
    if (!r.siguiente || vistos.has(r.siguiente)) break;
    vistos.add(r.siguiente);
    cursor = r.siguiente;
  }
  return out;
}
