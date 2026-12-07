import type { ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { Notice } from '@/core/ui';
import { Q } from '@/features/shared/Query';
import { sinConexion } from './views';

/**
 * `Q` del productor: igual que el compartido, salvo cuando la consulta está pausada por falta de conexión;
 * en ese caso avisa en lugar de mostrar «Ocurrió un error.». Al reconectar, TanStack Query reanuda la
 * consulta sola. No modifica `features/shared/Query` (lo usan otros roles).
 */
export function PQ<T>({ q, children }: { q: UseQueryResult<T>; children: (d: T) => ReactNode }) {
  if (sinConexion(q)) return <Notice tone="warn" title="Sin conexión">No hay conexión a internet. Los datos se cargarán automáticamente cuando vuelva la conexión.</Notice>;
  return <Q q={q}>{children}</Q>;
}
