/** Descarga de un archivo generado en el navegador (no hace ninguna petición de red). */

export function descargarBlob(blob: Blob, nombre: string): void {
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  enlace.style.display = 'none';
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  // El navegador necesita un instante para empezar la descarga antes de soltar la URL.
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

export function descargarTexto(texto: string, nombre: string, tipo: string): void {
  descargarBlob(new Blob([texto], { type: `${tipo};charset=utf-8` }), nombre);
}
