/** El backend rechaza contraseñas de menos de 10 caracteres. */
export const LARGO_MINIMO_CONTRASENA = 10;

/** Reglas que se pueden validar antes de llamar al servidor; null si no hay problema. */
export function problemaDeContrasena(actual: string, nueva: string, repetir: string): string | null {
  if (!actual) return 'Escribe tu contraseña actual.';
  if (nueva.length < LARGO_MINIMO_CONTRASENA) {
    return `La contraseña nueva debe tener al menos ${LARGO_MINIMO_CONTRASENA} caracteres.`;
  }
  if (nueva === actual) return 'La contraseña nueva debe ser distinta de la actual.';
  if (nueva !== repetir) return 'La confirmación no coincide con la contraseña nueva.';
  return null;
}
