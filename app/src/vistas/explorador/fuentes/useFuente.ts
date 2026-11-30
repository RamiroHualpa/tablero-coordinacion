/**
 * Carga de la fuente elegida. `resultados` y `alumnos` salen del detalle de los dictados que cumplen los
 * filtros globales: se piden bajo demanda y de a páginas, igual que `useDetalleDictado`, pero para varios
 * dictados a la vez (un hook por dictado no se puede escribir en un bucle). La tabla se calcula con lo que
 * ya llegó y se actualiza al llegar el resto. `indicadores` sale de `useIndicadores`.
 *
 * Antes de cargar se estima la cantidad de filas; con más de 150 000 se pide confirmación.
 */

import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

import { useCliente } from '../../../datos/cliente';
import { useCatalogo, useIndicadores } from '../../../datos/consultas';
import { useDatos, useUsuarioId } from '../../../datos/contexto';
import type { CargaDetalle, InstantaneaDetalle } from '../../../datos/detalle';
import { useAhora } from '../../../datos/entorno';
import { useFiltros } from '../../../filtros';
import { FILAS_ADVERTENCIA } from '../pivot/config';
import { aplanarAlumnos, aplanarIndicadores, aplanarResultados } from './aplanar';
import type { DetalleAportado } from './aplanar';
import type { FuentePlana, IdFuente } from './tipos';

interface PedidoDetalle {
  dictadoId: string;
  comisiones: readonly string[] | undefined;
}

const TAMANO_LOTE = 100;
const SIN_FILTROS = { comisionIds: new Set<string>(), desde: null, hasta: null };

/** Estado conjunto de varias cargas de detalle (se suscribe a todas a la vez). */
function useDetalles(pedidos: readonly PedidoDetalle[]): { instantaneas: readonly InstantaneaDetalle[]; cargas: readonly CargaDetalle[] } {
  const datos = useDatos();
  const usuarioId = useUsuarioId();
  const clave = pedidos.map((p) => `${p.dictadoId}:${(p.comisiones ?? ['todas']).slice().sort().join(',')}`).join('|');
  const cargas = useMemo(
    () =>
      usuarioId === null
        ? []
        : pedidos.map((p) => datos.obtenerCarga(usuarioId, p.dictadoId, p.comisiones === undefined ? {} : { comisiones: p.comisiones })),
    // `clave` representa a `pedidos` por valor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [datos, usuarioId, clave],
  );
  const suscribir = useCallback(
    (alCambiar: () => void) => {
      const bajas = cargas.map((c) => c.suscribir(alCambiar));
      return () => {
        bajas.forEach((baja) => {
          baja();
        });
      };
    },
    [cargas],
  );
  const ultima = useRef<readonly InstantaneaDetalle[]>([]);
  const obtener = useCallback((): readonly InstantaneaDetalle[] => {
    const actuales = cargas.map((c) => c.obtener());
    const previa = ultima.current;
    if (previa.length === actuales.length && actuales.every((a, i) => a === previa[i])) return previa;
    ultima.current = actuales;
    return actuales;
  }, [cargas]);
  const instantaneas = useSyncExternalStore(suscribir, obtener);
  useEffect(() => {
    cargas.forEach((c) => {
      c.iniciar();
    });
  }, [cargas]);
  return { instantaneas, cargas };
}

/** Valor que se actualiza a lo sumo cada `ms` mientras `inmediato` es falso (para no recalcular en cada página). */
function useAcotado<T>(valor: T, ms: number, inmediato: boolean): T {
  const [retrasado, setRetrasado] = useState(valor);
  const ultimo = useRef(0);
  useEffect(() => {
    if (inmediato) return undefined;
    const espera = Math.max(0, ultimo.current + ms - Date.now());
    const temporizador = setTimeout(() => {
      ultimo.current = Date.now();
      setRetrasado(valor);
    }, espera);
    return () => {
      clearTimeout(temporizador);
    };
  }, [valor, ms, inmediato]);
  return inmediato ? valor : retrasado;
}

export type EstadoDeCarga = 'esperando' | 'cargando' | 'completo' | 'incompleto' | 'error';

export interface EstadoFuente {
  fuente: FuentePlana | null;
  estado: EstadoDeCarga;
  /** Fracción cargada (0–1) o `null` si no se conoce. */
  progreso: number | null;
  recibidas: number;
  /** Filas estimadas antes de cargar (solo para resultados y alumnos). */
  estimadas: number | null;
  error: string | null;
  /** Cantidad de dictados que se cargan. */
  dictados: number;
  reintentar: () => void;
  /** Confirma la carga cuando la estimación supera el límite. */
  continuar: () => void;
}

/** Cuenta, en lotes, las filas de `tabla` de las comisiones dadas (para estimar antes de cargar). */
function useEstimacion(fuente: IdFuente, comisionIds: readonly string[], habilitada: boolean): { cantidad: number | null; pendiente: boolean } {
  const cliente = useCliente();
  const tabla = fuente === 'resultados' ? 'resultado' : 'inscripcion';
  const consulta = useQuery({
    queryKey: ['tablero', 'explorador', 'volumen', tabla, comisionIds.join(',')],
    enabled: habilitada && fuente !== 'indicadores' && comisionIds.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      let total = 0;
      for (let i = 0; i < comisionIds.length; i += TAMANO_LOTE) {
        const lote = comisionIds.slice(i, i + TAMANO_LOTE);
        const r = await cliente.from(tabla).select('id', { count: 'exact', head: true }).in('comision_id', lote);
        if (r.error !== null) return null;
        total += r.count ?? 0;
      }
      return total;
    },
  });
  return { cantidad: consulta.data ?? null, pendiente: consulta.isPending && consulta.fetchStatus !== 'idle' };
}

export function useFuente(idFuente: IdFuente): EstadoFuente {
  const filtros = useFiltros();
  const catalogo = useCatalogo();
  const ahora = useAhora();
  const [confirmadas, setConfirmadas] = useState<ReadonlySet<string>>(new Set());

  const comisionIds = useMemo(() => [...filtros.comisionIds].sort(), [filtros.comisionIds]);
  const claveComisiones = comisionIds.join(',');
  const catalogoListo = catalogo.data !== undefined && filtros.listo;

  // Dictados a cargar y, si el filtro deja solo algunas comisiones, cuáles.
  const pedidosCompletos = useMemo<PedidoDetalle[]>(() => {
    const datos = catalogo.data;
    if (datos === undefined || !filtros.listo || idFuente === 'indicadores') return [];
    return datos.dictados
      .filter((d) => filtros.dictadoIds.has(d.id))
      .map((d) => {
        const todas = datos.comisionesDeDictado.get(d.id) ?? [];
        const elegidas = todas.filter((c) => filtros.comisionIds.has(c.id)).map((c) => c.id);
        return { dictadoId: d.id, comisiones: elegidas.length < todas.length ? elegidas : undefined };
      })
      .filter((p) => p.comisiones === undefined || p.comisiones.length > 0)
      .sort((a, b) => a.dictadoId.localeCompare(b.dictadoId));
  }, [catalogo.data, filtros.listo, filtros.dictadoIds, filtros.comisionIds, idFuente]);

  const { cantidad: estimadas, pendiente: estimando } = useEstimacion(idFuente, comisionIds, catalogoListo);
  const claveConfirmacion = `${idFuente}|${claveComisiones}`;
  const requiereConfirmar = estimadas !== null && estimadas > FILAS_ADVERTENCIA && !confirmadas.has(claveConfirmacion);
  // No se pide nada hasta saber cuántas filas son y, si son demasiadas, hasta que la persona lo confirme.
  const pedidos = requiereConfirmar || estimando ? [] : pedidosCompletos;
  const { instantaneas, cargas } = useDetalles(pedidos);

  const indicadores = useIndicadores(idFuente === 'indicadores' ? filtros : SIN_FILTROS);

  // Estado conjunto.
  const hayIncompleto = instantaneas.some((s) => s.estado === 'incompleto' || s.estado === 'error');
  const hayCargando = instantaneas.some((s) => s.estado === 'cargando' || s.estado === 'inactivo');
  let estado: EstadoDeCarga;
  if (idFuente === 'indicadores') estado = indicadores.isError ? 'error' : indicadores.isPending ? 'cargando' : 'completo';
  else if (requiereConfirmar) estado = 'esperando';
  else if (!catalogoListo || estimando || hayCargando) estado = 'cargando';
  else if (instantaneas.length > 0 && instantaneas.every((s) => s.estado === 'error')) estado = 'error';
  else estado = hayIncompleto ? 'incompleto' : 'completo';

  const recibidas = instantaneas.reduce((s, i) => s + i.progreso.recibidas, 0);
  const totales = instantaneas.map((i) => i.progreso.total);
  const total = totales.every((t): t is number => t !== null) ? totales.reduce((s, t) => s + t, 0) : null;
  const progreso = idFuente === 'indicadores' ? (estado === 'completo' ? 1 : null) : total === null || total === 0 ? (estado === 'completo' ? 1 : null) : Math.min(1, recibidas / total);

  // Aplanado, acotado mientras llegan páginas.
  const terminada = estado !== 'cargando';
  const detalles = useAcotado(instantaneas, 250, terminada);
  const serie = indicadores.data?.serie;
  const fuente = useMemo<FuentePlana | null>(() => {
    const datos = catalogo.data;
    if (datos === undefined || !filtros.listo) return null;
    const contexto = { catalogo: datos, ahora, comisionIds: filtros.comisionIds };
    if (idFuente === 'indicadores') return serie === undefined ? null : aplanarIndicadores(serie, contexto);
    if (requiereConfirmar) return null;
    const aportados: DetalleAportado[] = detalles.flatMap((d, i) => {
      const pedido = pedidos[i];
      return d.estado === 'inactivo' || pedido === undefined ? [] : [{ dictadoId: pedido.dictadoId, filas: d.filas, ultimoCorte: d.ultimoCorte }];
    });
    return idFuente === 'resultados' ? aplanarResultados(aportados, contexto) : aplanarAlumnos(aportados, contexto);
    // `pedidos` va emparejado con `detalles` por posición.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogo.data, filtros.listo, filtros.comisionIds, ahora, idFuente, detalles, serie, requiereConfirmar, claveComisiones]);

  const reintentar = useCallback(() => {
    if (idFuente === 'indicadores') void indicadores.refetch();
    cargas.forEach((c) => {
      c.reintentar();
    });
  }, [cargas, idFuente, indicadores]);
  const continuar = useCallback(() => {
    setConfirmadas((previas) => new Set([...previas, claveConfirmacion]));
  }, [claveConfirmacion]);

  const mensajeError =
    idFuente === 'indicadores'
      ? indicadores.error?.message ?? null
      : (instantaneas.find((s) => s.error !== null)?.error?.message ?? null);

  return {
    fuente,
    estado,
    progreso,
    recibidas,
    estimadas,
    error: estado === 'error' || estado === 'incompleto' ? mensajeError : null,
    dictados: pedidos.length,
    reintentar,
    continuar,
  };
}
