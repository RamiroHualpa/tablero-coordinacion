/** Ruta a la que volver tras ingresar: solo rutas internas (empiezan con `/` y no con `//`). */
export function rutaSegura(volver: string | null): string {
  if (volver === null || !volver.startsWith('/') || volver.startsWith('//') || volver.startsWith('/acceso')) return '/';
  return volver;
}
