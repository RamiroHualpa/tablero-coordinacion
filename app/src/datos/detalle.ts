/**
 * Carga del detalle de un dictado (`inscripcion`, `alumno`, `actividad`, `resultado` y `estado_alumno`
 * del último corte). Es una máquina de estados reanudable, independiente de React:
 *
 * - páginas de 1000 filas con paginación por clave (`id` mayor que el último recibido);
 * - cada página recibida se publica enseguida (la vista puede dibujar el resumen con la primera);
 * - si una página falla tras los reintentos, lo recibido se conserva (`incompleto`) y `reintentar()`
 *   continúa desde el cursor de cada paso, sin repetir lo ya leído;
 * - cache IndexedDB con clave `(user_id, dictado_id, ultimo_corte)`: una consulta barata del
 *   `max(fecha_corte)` decide si sirve (no se pide `resultado` a la red).
 */

import { ErrorConsulta } from './cliente';
import type { ClienteDatos, Consulta, ErrorDatos } from './cliente';
import type { CacheDetalle } from './cache-idb';
import { paginarPorId } from './paginar';
import type {
  Actividad,
  EstadoAlumno,
  FilasDetalle,
  Inscripcion,
  Resultado,
  Snapshot,
} from './tipos';

export type EstadoCarga = 'inactivo' | 'cargando' | 'completo' | 'incompleto' | 'error';

export interface ProgresoCarga {
  /** Filas de `resultado` recibidas. */
  recibidas: number;
  /** Total de filas de `resultado` (conteo exacto), o `null` si todavía no se conoce. */
  total: number | null;
  /** `recibidas / total` entre 0 y 1, o `null` si no se conoce el total. */
  fraccion: number | null;
}

export interface InstantaneaDetalle {
  estado: EstadoCarga;
  progreso: ProgresoCarga;
  filas: FilasDetalle;
  error: ErrorDatos | null;
  /** `true` si las filas salieron de la caché de IndexedDB. */
  desdeCache: boolean;
  /** Mayor `fecha_corte` aplicada del dictado (`null` si todavía no hay cortes). */
  ultimoCorte: string | null;
}

export interface OpcionesCarga {
  /** Cargar solo estas comisiones (cuando el filtro ya fija una). */
  comisiones?: readonly string[] | undefined;
  reintentos?: number;
  esperaMs?: number;
}

const filasVacias = (): FilasDetalle => ({ alumnos: [], inscripciones: [], actividades: [], resultados: [], estados: [] });
const PROGRESO_VACIO: ProgresoCarga = { recibidas: 0, total: null, fraccion: null };

export const DETALLE_INACTIVO: InstantaneaDetalle = {
  estado: 'inactivo',
  progreso: PROGRESO_VACIO,
  filas: Object.freeze(filasVacias()),
  error: null,
  desdeCache: false,
  ultimoCorte: null,
};

/** Clave de las comisiones pedidas: `todas` o la lista ordenada. */
export function claveComisiones(comisiones: readonly string[] | undefined): string {
  return comisiones === undefined ? 'todas' : [...comisiones].sort().join(',');
}

interface PasoPaginado {
  hecho: boolean;
  cursor: string | null;
}

const TAMANO_LOTE_IDS = 100;

class FallaDeCarga extends Error {
  readonly detalle: ErrorDatos;

  constructor(detalle: ErrorDatos) {
    super(detalle.message);
    this.detalle = detalle;
  }
}

export class CargaDetalle {
  private instantanea: InstantaneaDetalle = { ...DETALLE_INACTIVO, filas: filasVacias(), estado: 'cargando' };
  private readonly oyentes = new Set<() => void>();
  private enCurso: Promise<void> | null = null;
  private iniciada = false;

  // Estado reanudable.
  private corte: string | null | undefined;
  private cacheProbada = false;
  private comisionesIds: string[] | null = null;
  private ultimosSnapshots: string[] | null = null;
  private pasos = this.pasosNuevos();
  private lotesAlumnos = 0;
  private filas: FilasDetalle = filasVacias();

  constructor(
    private readonly cliente: ClienteDatos,
    private readonly cache: CacheDetalle,
    readonly usuarioId: string,
    readonly dictadoId: string,
    private readonly opciones: OpcionesCarga = {},
  ) {}

  private pasosNuevos(): Record<'actividades' | 'inscripciones' | 'estados' | 'resultados', PasoPaginado> {
    return {
      actividades: { hecho: false, cursor: null },
      inscripciones: { hecho: false, cursor: null },
      estados: { hecho: false, cursor: null },
      resultados: { hecho: false, cursor: null },
    };
  }

  readonly suscribir = (cb: () => void): (() => void) => {
    this.oyentes.add(cb);
    return () => {
      this.oyentes.delete(cb);
    };
  };

  readonly obtener = (): InstantaneaDetalle => this.instantanea;

  private publicar(cambios: Partial<InstantaneaDetalle>): void {
    this.instantanea = { ...this.instantanea, ...cambios };
    this.oyentes.forEach((cb) => {
      cb();
    });
  }

  private publicarFilas(): void {
    // Copia superficial: cada publicación entrega arreglos nuevos para que React detecte el cambio.
    this.publicar({
      filas: {
        alumnos: [...this.filas.alumnos],
        inscripciones: [...this.filas.inscripciones],
        actividades: [...this.filas.actividades],
        resultados: [...this.filas.resultados],
        estados: [...this.filas.estados],
      },
    });
  }

  /** Arranca la carga la primera vez; las siguientes llamadas no hacen nada. */
  iniciar(): void {
    if (this.iniciada) return;
    this.iniciada = true;
    this.lanzar();
  }

  /** Continúa desde el último cursor de cada paso (solo lo que falta). */
  reintentar(): void {
    if (this.enCurso !== null) return;
    this.lanzar();
  }

  /** Descarta lo cargado y vuelve a empezar (por ejemplo, tras una escritura que cambia el dictado). */
  invalidar(): void {
    this.corte = undefined;
    this.cacheProbada = false;
    this.comisionesIds = null;
    this.ultimosSnapshots = null;
    this.pasos = this.pasosNuevos();
    this.lotesAlumnos = 0;
    this.filas = filasVacias();
    this.publicar({ ...DETALLE_INACTIVO, filas: filasVacias(), estado: 'cargando' });
    this.iniciada = true;
    if (this.enCurso === null) this.lanzar();
  }

  /** Promesa de la carga en curso (para las pruebas). */
  esperar(): Promise<void> {
    return this.enCurso ?? Promise.resolve();
  }

  private lanzar(): void {
    this.publicar({ estado: 'cargando', error: null });
    this.enCurso = this.ejecutar()
      .catch((e: unknown) => {
        const detalle =
          e instanceof FallaDeCarga
            ? e.detalle
            : e instanceof ErrorConsulta
              ? e.detalle
              : ({ message: 'Error inesperado al cargar el dictado', code: null, esRed: false } satisfies ErrorDatos);
        const hayDatos = this.filas.inscripciones.length > 0 || this.filas.resultados.length > 0;
        this.publicar({ estado: hayDatos ? 'incompleto' : 'error', error: detalle });
      })
      .finally(() => {
        this.enCurso = null;
      });
  }

  private opcionesPagina(paso: PasoPaginado, alPagina: (filas: unknown[]) => void, total: number | null = null) {
    return {
      total,
      ...(this.opciones.reintentos === undefined ? {} : { reintentos: this.opciones.reintentos }),
      ...(this.opciones.esperaMs === undefined ? {} : { esperaMs: this.opciones.esperaMs }),
      desde: paso.cursor,
      alPagina,
    };
  }

  private async leerPaso<T extends { id: string }>(
    paso: PasoPaginado,
    base: () => Consulta<T>,
    alPagina: (filas: T[]) => void,
    total: number | null = null,
  ): Promise<void> {
    if (paso.hecho) return;
    const resultado = await paginarPorId<T>(base, {
      ...this.opcionesPagina(
        paso,
        (filas) => {
          alPagina(filas as T[]);
        },
        total,
      ),
    });
    paso.cursor = resultado.cursor;
    if (resultado.error !== null) throw new FallaDeCarga(resultado.error);
    paso.hecho = true;
  }

  private async ejecutar(): Promise<void> {
    const { dictadoId, cliente } = this;
    const claveCom = claveComisiones(this.opciones.comisiones);

    // 1. Corte vigente (consulta barata): decide si sirve la caché.
    if (this.corte === undefined) {
      const respuesta = await cliente
        .from('snapshot')
        .select('fecha_corte')
        .eq('dictado_id', dictadoId)
        .eq('estado', 'aplicado')
        .order('fecha_corte', { ascending: false })
        .limit(1);
      if (respuesta.error !== null) throw new FallaDeCarga(respuesta.error);
      this.corte = (respuesta.data?.[0] as Pick<Snapshot, 'fecha_corte'> | undefined)?.fecha_corte ?? null;
      this.publicar({ ultimoCorte: this.corte });
    }
    const claveCorte = this.corte ?? 'sin-corte';

    // 2. Caché.
    if (!this.cacheProbada) {
      this.cacheProbada = true;
      const guardado = await this.cache.leer(this.usuarioId, dictadoId, claveCorte, claveCom);
      if (guardado !== null) {
        this.filas = guardado;
        this.publicar({
          estado: 'completo',
          desdeCache: true,
          progreso: { recibidas: guardado.resultados.length, total: guardado.resultados.length, fraccion: 1 },
        });
        this.publicarFilas();
        return;
      }
    }

    // 3. Comisiones a cargar.
    if (this.comisionesIds === null) {
      if (this.opciones.comisiones !== undefined) {
        this.comisionesIds = [...this.opciones.comisiones];
      } else {
        const respuesta = await cliente.from('comision').select('id').eq('dictado_id', dictadoId);
        if (respuesta.error !== null) throw new FallaDeCarga(respuesta.error);
        this.comisionesIds = (respuesta.data ?? []).map((c) => c.id);
      }
    }
    const comisiones = this.comisionesIds;

    // 4. Actividades del dictado.
    await this.leerPaso<Actividad>(
      this.pasos.actividades,
      () => cliente.from('actividad').select('*').eq('dictado_id', dictadoId),
      (filas) => {
        this.filas.actividades.push(...filas);
        this.publicarFilas();
      },
    );

    if (comisiones.length > 0) {
      // 5. Inscripciones.
      await this.leerPaso<Inscripcion>(
        this.pasos.inscripciones,
        () => cliente.from('inscripcion').select('*').in('comision_id', comisiones),
        (filas) => {
          this.filas.inscripciones.push(...filas);
          this.publicarFilas();
        },
      );

      // 6. Alumnos, por lotes de ids (la URL de PostgREST tiene largo máximo).
      const idsAlumnos = [...new Set(this.filas.inscripciones.map((i) => i.alumno_id))];
      while (this.lotesAlumnos * TAMANO_LOTE_IDS < idsAlumnos.length) {
        const lote = idsAlumnos.slice(this.lotesAlumnos * TAMANO_LOTE_IDS, (this.lotesAlumnos + 1) * TAMANO_LOTE_IDS);
        const respuesta = await cliente.from('alumno').select('*').in('id', lote);
        if (respuesta.error !== null) throw new FallaDeCarga(respuesta.error);
        this.filas.alumnos.push(...(respuesta.data ?? []));
        this.lotesAlumnos += 1;
        this.publicarFilas();
      }

      // 7. Estado de cada alumno en el último corte de su comisión.
      if (this.ultimosSnapshots === null && this.corte !== null) {
        const resultado = await paginarPorId<Pick<Snapshot, 'id' | 'comision_id' | 'fecha_corte'>>(
          () =>
            cliente
              .from('snapshot')
              .select('id,comision_id,fecha_corte')
              .eq('dictado_id', dictadoId)
              .eq('estado', 'aplicado')
              .in('comision_id', comisiones),
        );
        if (resultado.error !== null) throw new FallaDeCarga(resultado.error);
        const ultimoPorComision = new Map<string, { id: string; fecha: number }>();
        for (const s of resultado.filas) {
          const fecha = new Date(s.fecha_corte).getTime();
          const previo = ultimoPorComision.get(s.comision_id);
          if (previo === undefined || fecha > previo.fecha) ultimoPorComision.set(s.comision_id, { id: s.id, fecha });
        }
        this.ultimosSnapshots = [...ultimoPorComision.values()].map((u) => u.id);
      }
      const snapshotsUltimos = this.ultimosSnapshots ?? [];
      if (snapshotsUltimos.length > 0) {
        await this.leerPaso<EstadoAlumno>(
          this.pasos.estados,
          () => cliente.from('estado_alumno').select('*').in('snapshot_id', snapshotsUltimos),
          (filas) => {
            this.filas.estados.push(...filas);
            this.publicarFilas();
          },
        );
      } else {
        this.pasos.estados.hecho = true;
      }

      // 8. Resultados (lo más pesado), con conteo exacto para la barra de progreso.
      if (this.instantanea.progreso.total === null) {
        const conteo = await cliente
          .from('resultado')
          .select('id', { count: 'exact', head: true })
          .in('comision_id', comisiones);
        if (conteo.error !== null) throw new FallaDeCarga(conteo.error);
        this.publicar({ progreso: { recibidas: 0, total: conteo.count ?? 0, fraccion: conteo.count === 0 ? 1 : 0 } });
      }
      await this.leerPaso<Resultado>(
        this.pasos.resultados,
        () => cliente.from('resultado').select('*').in('comision_id', comisiones),
        (filas) => {
          this.filas.resultados.push(...filas);
          const total = this.instantanea.progreso.total;
          const recibidas = this.filas.resultados.length;
          this.publicar({
            progreso: {
              recibidas,
              total,
              fraccion: total === null || total === 0 ? null : Math.min(1, recibidas / total),
            },
          });
          this.publicarFilas();
        },
        this.instantanea.progreso.total === null ? null : this.instantanea.progreso.total - this.filas.resultados.length,
      );
    } else {
      this.pasos.inscripciones.hecho = true;
      this.pasos.estados.hecho = true;
      this.pasos.resultados.hecho = true;
    }

    const recibidas = this.filas.resultados.length;
    this.publicar({ estado: 'completo', error: null, progreso: { recibidas, total: recibidas, fraccion: 1 } });
    this.publicarFilas();
    await this.cache.guardar(this.usuarioId, dictadoId, claveCorte, claveCom, this.filas);
  }
}

