/**
 * Prefijo de los nombres de almacenamiento del navegador (`localStorage`, IndexedDB): `demo-` en el build
 * demostración y vacío en el real. Se decide al compilar, igual que el modo.
 */
export function prefijoDeAlmacenamiento(): string {
  return import.meta.env.VITE_MODO === 'demo' ? 'demo-' : '';
}
