/** Íconos de línea mínimos para el menú (sin dependencias). Decorativos: llevan `aria-hidden`. */

export type NombreIcono =
  | 'panorama'
  | 'materia'
  | 'comision'
  | 'alumno'
  | 'cargas'
  | 'alertas'
  | 'planificacion'
  | 'simulador'
  | 'explorador'
  | 'administracion'
  | 'menu'
  | 'cerrar';

const TRAZOS: Record<NombreIcono, string> = {
  panorama: 'M3 13h8V3H3v10Zm0 8h8v-6H3v6Zm10 0h8V11h-8v10Zm0-18v6h8V3h-8Z',
  materia: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5Zm2 14h13M8 7h7',
  comision: 'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM2 20c0-3 3-5 6-5s6 2 6 5m2-5c3 0 6 2 6 5',
  alumno: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 9c0-4 4-6 8-6s8 2 8 6',
  cargas: 'M12 3v12m0-12 4 4m-4-4-4 4M4 17v3h16v-3',
  alertas: 'M12 3 2 20h20L12 3Zm0 7v4m0 3v.01',
  planificacion: 'M5 4h14v16H5V4Zm0 5h14M9 2v4m6-4v4',
  simulador: 'M4 20V10m6 10V4m6 16v-7m4 7H2',
  explorador: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm9 16-4-4',
  administracion: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm0-12v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6 2.1 2.1m0-12.8-2.1 2.1M7.7 16.3l-2.1 2.1',
  menu: 'M4 6h16M4 12h16M4 18h16',
  cerrar: 'M6 6l12 12M18 6 6 18',
};

export function Icono({ nombre, tamano = 18 }: { nombre: NombreIcono; tamano?: number }) {
  return (
    <svg
      width={tamano}
      height={tamano}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={TRAZOS[nombre]} />
    </svg>
  );
}
