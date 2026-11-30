/**
 * Registro de vistas por convención: cada vista vive en `app/src/vistas/<vista>/index.ts` y exporta por
 * defecto una `DefinicionDeVista`. Agregar una vista NO exige editar ningún archivo de `nucleo/`.
 */

import type { ComponentType, LazyExoticComponent, ReactNode } from 'react';

import type { Rol } from '../datos/tipos';

export interface DefinicionDeVista {
  /** Identificador único (`panorama`, `materia`…); también nombra la selección cruzada de la vista. */
  id: string;
  /**
   * Ruta del `HashRouter` (`/`, `/materia/:dictadoId?`). Debe empezar con `/` y ser única. Las rutas con
   * parámetros opcionales (`/:x?`) aparecen en el menú sin ellos; las que tienen parámetros obligatorios
   * no aparecen en el menú (se llega por enlace).
   */
  ruta: string;
  titulo: string;
  /** Ícono de la entrada de menú (un elemento React, por ejemplo un SVG pequeño de 18 px). */
  icono: ReactNode;
  /** Orden en el menú. Rangos: 10-19 lectura (change 8), 20-29 gestión (10), 30-39 planificación (11), 40-49 exploración (12), 90-99 administración (9). */
  orden: number;
  /** Si se indica, solo estos roles ven la entrada y acceden a la ruta. */
  roles?: readonly Rol[];
  /** Componente de la vista, con carga diferida (`lazy(() => import('./Vista'))`). */
  componente: LazyExoticComponent<ComponentType>;
  /** Insignia junto a la entrada de menú (y en el encabezado con la barra colapsada). */
  insignia?: ComponentType;
  /** Fuerza (o evita) la entrada en el menú; por omisión sale de la ruta. */
  menu?: boolean;
}

export type ModulosDeVistas = Record<string, { default: DefinicionDeVista }>;

export interface VistaRegistrada extends DefinicionDeVista {
  /** Carpeta de origen (`/src/vistas/panorama/index.ts`), para los mensajes de error. */
  origen: string;
}

export class RegistroInvalido extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'RegistroInvalido';
  }
}

/** Carpeta de una ruta de módulo: `/src/vistas/panorama/index.ts` → `vistas/panorama`. */
function carpetaDe(origen: string): string {
  const coincidencia = /vistas\/([^/]+)\//.exec(origen);
  return coincidencia === null ? origen : `vistas/${coincidencia[1] ?? ''}`;
}

/**
 * Valida y ordena las definiciones. Falla con un mensaje que nombra las dos carpetas si dos vistas
 * repiten `id` o `ruta`, o si una definición está mal formada.
 */
export function descubrirVistas(modulos: ModulosDeVistas): VistaRegistrada[] {
  const vistas: VistaRegistrada[] = [];
  const porId = new Map<string, string>();
  const porRuta = new Map<string, string>();
  for (const [origen, modulo] of Object.entries(modulos).sort(([a], [b]) => a.localeCompare(b))) {
    const definicion = modulo.default;
    const carpeta = carpetaDe(origen);
    // El módulo viene de un import dinámico: se comprueba la forma aunque el tipo la prometa.
    const campos = definicion as Partial<DefinicionDeVista> | undefined;
    if (
      typeof campos?.id !== 'string' ||
      campos.id === '' ||
      typeof campos.ruta !== 'string' ||
      !campos.ruta.startsWith('/') ||
      typeof campos.orden !== 'number' ||
      campos.componente === undefined
    ) {
      throw new RegistroInvalido(`La vista de ${carpeta} no exporta una DefinicionDeVista válida por defecto.`);
    }
    const previoId = porId.get(definicion.id);
    if (previoId !== undefined) {
      throw new RegistroInvalido(`El id de vista «${definicion.id}» está repetido en ${previoId} y ${carpeta}.`);
    }
    const previaRuta = porRuta.get(definicion.ruta);
    if (previaRuta !== undefined) {
      throw new RegistroInvalido(`La ruta «${definicion.ruta}» está repetida en ${previaRuta} y ${carpeta}.`);
    }
    porId.set(definicion.id, carpeta);
    porRuta.set(definicion.ruta, carpeta);
    vistas.push({ ...definicion, origen });
  }
  return vistas.sort((a, b) => a.orden - b.orden || a.titulo.localeCompare(b.titulo, 'es'));
}

/** Ruta de la entrada de menú (sin parámetros opcionales) o `null` si exige parámetros obligatorios. */
export function rutaDeMenu(vista: Pick<DefinicionDeVista, 'ruta' | 'menu'>): string | null {
  if (vista.menu === false) return null;
  const sinOpcionales = vista.ruta.replace(/\/:[A-Za-z0-9_]+\?/g, '');
  const ruta = sinOpcionales === '' ? '/' : sinOpcionales;
  if (ruta.includes(':') || ruta.includes('*')) return null;
  return ruta;
}

/** ¿Puede este rol ver la vista? Sin `roles` la ven todos. */
export function puedeVerVista(vista: Pick<DefinicionDeVista, 'roles'>, rol: Rol): boolean {
  return vista.roles === undefined || vista.roles.includes(rol);
}

/** Vista de inicio: la de ruta `/`, o la de id `panorama`, o la primera del menú. */
export function rutaDeInicio(vistas: readonly VistaRegistrada[], rol: Rol): string {
  const visibles = vistas.filter((v) => puedeVerVista(v, rol));
  const raiz = visibles.find((v) => v.ruta === '/');
  if (raiz !== undefined) return '/';
  const panorama = visibles.find((v) => v.id === 'panorama');
  const candidata = panorama ?? visibles.find((v) => rutaDeMenu(v) !== null);
  return candidata === undefined ? '/' : (rutaDeMenu(candidata) ?? '/');
}

/** Vistas registradas en el build (carga las definiciones; los componentes siguen diferidos). */
export const vistasRegistradas: VistaRegistrada[] = descubrirVistas(
  import.meta.glob<{ default: DefinicionDeVista }>('/src/vistas/*/index.{ts,tsx}', { eager: true }),
);
