import { useQuery } from '@tanstack/react-query';
import { CheckList, DescriptionList, ProfileHeader, Section } from '@/core/ui/patterns';
import { BackLink } from '@/core/ui/PageHeader';
import { usePageMeta } from '@/app/pageMeta';
import { useAuth, HOME } from '@/app/auth';
import { ROLE_PERMISSIONS } from '@/core/config/roles';
import { useFarm } from '@/data/hooks';
import { services } from '@/data/services';
import { Q } from '@/features/shared/Query';
import { ChangePasswordCard } from '@/features/shared/ChangePassword';

const FUNCTIONS = { ADMIN: ROLE_PERMISSIONS['Administrador'], AGRONOMO: ROLE_PERMISSIONS['Agrónomo'] } as const;

/** Mi perfil para Agrónomo y Administrador (el Productor tiene el suyo con datos de cultivo). */
export default function Profile() {
  usePageMeta('Mi perfil', 'Datos de tu cuenta en SIGAT'); const { user } = useAuth();
  const farm = useFarm(user?.role === 'AGRONOMO');
  // Los datos propios se leen de /yo/perfil: la sesión no trae teléfono, usuario ni foto.
  const perfil = useQuery({ queryKey: ['perfil'], queryFn: () => services.auth.profile() });
  if (!user || user.role === 'PRODUCTOR') return null;
  const fx = FUNCTIONS[user.role];
  const farmName = farm.data?.name ?? '—';
  const ctx = user.role === 'ADMIN' ? 'Administración' : farmName;
  return (
    <div className="space-y-4">
      <BackLink to={HOME[user.role]}>Volver</BackLink>
      <ProfileHeader initials={user.initials} name={user.name} subtitle={`${user.roleLabel} · ${ctx}`} />
      <Q q={perfil}>{p => {
        const rows: [string, string][] = [
          ['Nombre', p.name],
          ['Usuario', p.username],
          ['Rol en SIGAT', p.roleLabel],
          ['Correo electrónico', p.email ?? 'Sin registrar'],
          ['Teléfono', p.phone ?? 'Sin registrar'],
          ...(user.role === 'AGRONOMO' ? [['Predio', farmName] as [string, string]] : []),
        ];
        return (
          <div className="grid gap-4 lg:grid-cols-2">
            <Section title="Datos de la cuenta"><DescriptionList rows={rows} /></Section>
            <Section title="Funciones del rol" subtitle="Gestiona en SIGAT"><CheckList items={fx} /></Section>
          </div>
        );
      }}</Q>
      {user.mustChangePassword && (
        <p className="text-[11px] text-warn-text">
          Tu cuenta tiene una contraseña temporal asignada por el administrador. Cámbiala con el formulario de abajo.
        </p>
      )}
      <ChangePasswordCard />
    </div>
  );
}
