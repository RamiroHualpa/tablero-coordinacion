/**
 * Ayudas para las pruebas de las vistas de lectura contra el cliente demo (no se importan desde la
 * aplicación): montaje con todos los proveedores y valores esperados derivados del seed.
 */

import { render } from '@testing-library/react';
import type { RenderResult } from '@testing-library/react';
import type { ReactElement } from 'react';

import type { ClienteDatos } from '../../datos/cliente';
import type { ClienteDemo, SeedDemo } from '../../datos/cliente-demo';
import type { Comision, IndicadorComision } from '../../datos/tipos';
import { crearClienteDemo } from '../../datos/cliente-demo';
import { crearEnvoltura, entornoDemo, espiarCliente, leerSeed } from '../../pruebas/ayudas';
import type { ClienteEspiado, RegistroConsulta } from '../../pruebas/ayudas';
import type { ErrorDatos } from '../../datos/cliente';

export interface Montaje extends RenderResult {
  seed: SeedDemo;
  cliente: ClienteDemo;
  clienteUsado: ClienteDatos;
  espiado: ClienteEspiado;
}

export interface OpcionesMontaje {
  perfil?: string;
  /** Ruta inicial con búsqueda (por ejemplo `/?materia=PROG1`). */
  ruta?: string;
  /** Hace fallar consultas (por ejemplo `indicador_comision`). */
  fallar?: (info: RegistroConsulta) => ErrorDatos | null;
  /** Modifica el seed (copia propia de la prueba) antes de crear el cliente. */
  alterarSeed?: (seed: SeedDemo) => void;
}

/** Renderiza un elemento dentro de Mantine, TanStack Query, el cliente demo y un enrutador en memoria. */
export function montar(elemento: ReactElement, opciones: OpcionesMontaje = {}): Montaje {
  const seed = leerSeed();
  opciones.alterarSeed?.(seed);
  const cliente = crearClienteDemo(seed, opciones.perfil ?? 'admin');
  const entorno = entornoDemo(seed);
  const espiado = espiarCliente(cliente, opciones.fallar);
  const envoltura = crearEnvoltura({
    cliente: espiado,
    entorno,
    usuarioId: cliente.perfilActual().userId,
    ...(opciones.ruta === undefined ? {} : { ruta: opciones.ruta }),
  });
  const resultado = render(elemento, { wrapper: envoltura });
  return { ...resultado, seed, cliente, clienteUsado: espiado, espiado };
}

/** Último indicador de cada comisión (por fecha). */
export function ultimosDelSeed(seed: SeedDemo): Map<string, IndicadorComision> {
  const ultimos = new Map<string, IndicadorComision>();
  const ordenados = [...seed.tablas.indicador_comision].sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
  for (const f of ordenados) ultimos.set(f.comision_id, f);
  return ultimos;
}

export interface ComisionDelSeed {
  comision: Comision;
  /** `PROG1 · Comisión 1`. */
  nombre: string;
  codigoMateria: string;
  nombreMateria: string;
  dictadoId: string;
}

/** Comisiones del seed con su materia, por nombre de materia y de comisión. */
export function comisionesDelSeed(seed: SeedDemo): ComisionDelSeed[] {
  const t = seed.tablas;
  return t.comision
    .map((comision) => {
      const dictado = t.dictado.find((d) => d.id === comision.dictado_id);
      const materia = t.materia.find((m) => m.id === dictado?.materia_id);
      return {
        comision,
        nombre: `${materia?.codigo ?? '?'} · ${comision.nombre}`,
        codigoMateria: materia?.codigo ?? '?',
        nombreMateria: materia?.nombre ?? '?',
        dictadoId: comision.dictado_id,
      };
    })
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));
}

/** Comisión del seed por código de materia y número (`PROG1`, 1). */
export function comisionDe(seed: SeedDemo, codigo: string, numero: number): ComisionDelSeed {
  const encontrada = comisionesDelSeed(seed).find((c) => c.nombre === `${codigo} · Comisión ${String(numero)}`);
  if (encontrada === undefined) throw new Error(`El seed no tiene ${codigo} Comisión ${String(numero)}`);
  return encontrada;
}
