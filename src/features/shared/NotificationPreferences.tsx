import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, useAlerts } from '@/core/ui';
import { services } from '@/data/services';
import type { NotificationPrefs } from '@/data/models/types';
import { Q } from '@/features/shared/Query';

/** Nombres de `categoria_notificacion.cate_codigo`; una categoría nueva del servidor se muestra con su código. */
const CATEGORIAS: Record<string, string> = {
  asignacion: 'Asignaciones', alertas_fitosanitarias: 'Alertas fitosanitarias', recordatorios_inspeccion: 'Recordatorios de inspección',
  avisos_predio: 'Avisos del predio', sincronizacion: 'Sincronización', solicitudes_cuenta: 'Solicitudes de cuenta',
};

/** Qué avisos quiere recibir la persona (GET/PUT /yo/preferencias-notificacion). Sirve a todos los roles. */
export default function NotificationPreferences() {
  const q = useQuery({ queryKey: ['notification-prefs'], queryFn: () => services.notifications.prefs() });
  return (
    <Card>
      <h2 className="mb-1 text-[13px] font-semibold">Preferencias de avisos</h2>
      <p className="mb-3 text-[11px] text-ink-2">Elige qué notificaciones quieres recibir en la web y en el móvil.</p>
      <Q q={q}>{p => <Form key={JSON.stringify(p)} saved={p} />}</Q>
    </Card>
  );
}

/** Copia editable de lo guardado; `key` la reinicia cuando el servidor devuelve otra versión. */
function Form({ saved }: { saved: NotificationPrefs }) {
  const qc = useQueryClient(); const alerts = useAlerts();
  const [f, setF] = useState(saved);
  const m = useMutation({
    mutationFn: (p: NotificationPrefs) => services.notifications.savePrefs(p),
    onSuccess: p => { qc.setQueryData(['notification-prefs'], p); alerts.success('Preferencias guardadas', p.active ? 'Recibirás los avisos que marcaste.' : 'No recibirás avisos hasta que los actives.'); },
    onError: e => alerts.error('No se pudieron guardar las preferencias', e instanceof Error ? e.message : String(e)),
  });
  const sinCambios = JSON.stringify(f) === JSON.stringify(saved);
  return (
    <div className="space-y-3">
      <label className="sg-check text-[12.5px] font-medium">
        <input type="checkbox" checked={f.active} onChange={e => setF({ ...f, active: e.target.checked })} /> Recibir notificaciones
      </label>
      <fieldset disabled={!f.active} className="grid gap-2 pl-6 sm:grid-cols-2 disabled:opacity-50">
        <legend className="sr-only">Categorías de avisos</legend>
        {Object.keys(f.categories).map(c => (
          <label key={c} className="sg-check text-[12px]">
            <input type="checkbox" checked={f.categories[c]} onChange={e => setF({ ...f, categories: { ...f.categories, [c]: e.target.checked } })} /> {CATEGORIAS[c] ?? c}
          </label>
        ))}
      </fieldset>
      <div className="flex gap-2">
        <Button disabled={sinCambios || m.isPending} onClick={() => m.mutate(f)}>{m.isPending ? 'Guardando…' : 'Guardar preferencias'}</Button>
        {!sinCambios && <Button variant="secondary" onClick={() => setF(saved)}>Descartar cambios</Button>}
      </div>
    </div>
  );
}
