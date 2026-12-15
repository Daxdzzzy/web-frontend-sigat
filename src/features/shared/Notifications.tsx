import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Button, Card } from '@/core/ui';
import { BackLink } from '@/core/ui/PageHeader';
import { usePageMeta } from '@/app/pageMeta';
import { useAuth, HOME } from '@/app/auth';
import { services } from '@/data/services';
import { fNumericTime } from '@/core/utils/format';
import { Q } from '@/features/shared/Query';
import NotificationPreferences from '@/features/shared/NotificationPreferences';

/** Bandeja de avisos: historial completo, con marcado individual y global. */
export default function Notifications() {
  usePageMeta('Notificaciones', 'Avisos de tu cuenta');
  const { user } = useAuth(); const nav = useNavigate(); const qc = useQueryClient();
  const q = useQuery({ queryKey: ['notifications', user?.id], queryFn: () => services.notifications.list(), enabled: !!user });

  async function refrescar() {
    await qc.invalidateQueries({ queryKey: ['notifications'] });
    await qc.invalidateQueries({ queryKey: ['notifications-count'] });
  }

  if (!user) return null;
  return (
    <div className="space-y-4">
      <BackLink to={HOME[user.role]}>Volver</BackLink>
      <Q q={q}>{rows => {
        const sinLeer = rows.filter(n => !n.read).length;
        return (
          <Card>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[13px] font-semibold">
                {rows.length} aviso{rows.length === 1 ? '' : 's'}{sinLeer > 0 ? ` · ${sinLeer} sin leer` : ''}
              </h2>
              {sinLeer > 0 && (
                <Button variant="secondary" onClick={async () => { await services.notifications.markAllRead(); await refrescar(); }}>
                  Marcar todas como leídas
                </Button>
              )}
            </div>
            {!rows.length && <p className="py-8 text-center text-[12px] text-ink-2">No tienes notificaciones.</p>}
            <ul className="divide-y divide-line">
              {rows.map(n => (
                <li key={n.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[12.5px] font-semibold">{n.title}</span>
                      {!n.read && <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-semibold text-brand-strong">Sin leer</span>}
                    </div>
                    <p className="mt-0.5 text-[12px] text-ink-2">{n.body}</p>
                    <div className="mt-1 text-[10px] text-ink-3">{fNumericTime(n.at)}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {!n.read && (
                      <Button variant="secondary" onClick={async () => { await services.notifications.markRead(n.id); await refrescar(); }}>
                        Marcar como leída
                      </Button>
                    )}
                    {n.to && <Button variant="secondary" onClick={() => nav(n.to!)}>Abrir</Button>}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        );
      }}</Q>
      <NotificationPreferences />
    </div>
  );
}
