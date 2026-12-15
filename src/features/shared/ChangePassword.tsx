import { useState } from 'react';
import type { FormEvent } from 'react';
import { Button, Card, Field, Input } from '@/core/ui';
import { services } from '@/data/services';
import { LARGO_MINIMO_CONTRASENA, problemaDeContrasena } from './passwordPolicy';

/** Cambio de la propia contraseña (POST /auth/contrasena). La sesión abierta sigue válida. */
export function ChangePasswordCard() {
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [repetir, setRepetir] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    setListo(null);
    const problema = problemaDeContrasena(actual, nueva, repetir);
    if (problema) return setError(problema);
    setError(null);
    setEnviando(true);
    try {
      await services.auth.changePassword(actual, nueva);
      setActual(''); setNueva(''); setRepetir('');
      setListo('Contraseña actualizada. La próxima vez ingresa con la nueva.');
    } catch (x) {
      setError(x instanceof Error ? x.message : 'No se pudo cambiar la contraseña.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Card>
      <h2 className="mb-1 text-[13px] font-semibold">Cambiar contraseña</h2>
      <p className="mb-3 text-[11px] text-ink-2">
        Mínimo {LARGO_MINIMO_CONTRASENA} caracteres. Se aplica a tu cuenta, no a la de otros usuarios.
      </p>
      <form className="space-y-3" onSubmit={enviar} noValidate>
        <Field label="Contraseña actual" required>
          <Input type="password" autoComplete="current-password" value={actual} onChange={e => setActual(e.target.value)} />
        </Field>
        <Field label="Contraseña nueva" required>
          <Input type="password" autoComplete="new-password" value={nueva} onChange={e => setNueva(e.target.value)} />
        </Field>
        <Field label="Repetir la contraseña nueva" required>
          <Input type="password" autoComplete="new-password" value={repetir} onChange={e => setRepetir(e.target.value)} />
        </Field>
        {error && <p className="text-[11px] text-danger" role="alert">{error}</p>}
        {listo && <p className="text-[11px] text-brand-strong" role="status">{listo}</p>}
        <Button type="submit" disabled={enviando}>{enviando ? 'Guardando…' : 'Cambiar contraseña'}</Button>
      </form>
    </Card>
  );
}
