import { useQuery } from '@tanstack/react-query';
import type { UseQueryResult } from '@tanstack/react-query';

import { useCliente } from '../cliente';
import { desenvolver } from '../cliente';
import type { Alumno, Inscripcion } from '../tipos';
import { clavesConsulta } from './claves';

/** Mínimo de caracteres para buscar: con menos no se envía ninguna consulta. */
export const MINIMO_BUSQUEDA = 3;
export const MAXIMO_RESULTADOS_BUSQUEDA = 50;

export interface AlumnoEncontrado {
  alumno: Alumno;
  /** Inscripciones del alumno dentro del alcance del usuario (una por comisión). */
  inscripciones: Inscripcion[];
}

/** Escapa los comodines de `ilike` para que el texto se busque literalmente. */
export function escaparComodines(texto: string): string {
  return texto.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Texto normalizado para decidir si alcanza el mínimo (sin espacios sobrantes). */
export function textoDeBusqueda(texto: string): string {
  return texto.trim().replace(/\s+/g, ' ');
}

/**
 * Busca alumnos por apellido o nombres en el servidor (el alcance lo aplica RLS). Exige al menos 3
 * caracteres: con menos no se hace ninguna consulta (`data` queda `undefined` y `fetchStatus` es
 * `idle`). No registra nombres en consola ni en la URL.
 */
export function useBuscarAlumnos(texto: string): UseQueryResult<AlumnoEncontrado[]> {
  const cliente = useCliente();
  const limpio = textoDeBusqueda(texto);
  const habilitada = limpio.length >= MINIMO_BUSQUEDA;
  return useQuery({
    queryKey: clavesConsulta.alumnos(limpio.toLowerCase()),
    enabled: habilitada,
    staleTime: 60_000,
    queryFn: async () => {
      const patron = `%${escaparComodines(limpio)}%`;
      const [porApellido, porNombre] = await Promise.all([
        cliente.from('alumno').select('*').ilike('apellido', patron).order('apellido').limit(MAXIMO_RESULTADOS_BUSQUEDA),
        cliente.from('alumno').select('*').ilike('nombres', patron).order('apellido').limit(MAXIMO_RESULTADOS_BUSQUEDA),
      ]);
      const unicos = new Map<string, Alumno>();
      for (const a of [...desenvolver(porApellido), ...desenvolver(porNombre)]) unicos.set(a.id, a);
      const alumnos = [...unicos.values()]
        .sort(
          (a, b) =>
            a.apellido.localeCompare(b.apellido, 'es') || a.nombres.localeCompare(b.nombres, 'es') || a.id.localeCompare(b.id),
        )
        .slice(0, MAXIMO_RESULTADOS_BUSQUEDA);
      if (alumnos.length === 0) return [];
      const inscripciones = desenvolver(
        await cliente
          .from('inscripcion')
          .select('*')
          .in(
            'alumno_id',
            alumnos.map((a) => a.id),
          ),
      );
      return alumnos.map((alumno) => ({
        alumno,
        inscripciones: inscripciones.filter((i) => i.alumno_id === alumno.id),
      }));
    },
  });
}
