/**
 * Operaciones puras sobre la configuración: mover campos entre zonas, respetar los límites y cambiar de
 * fuente conservando lo que existe en ambas. Todas devuelven una configuración nueva y, si algo no se pudo
 * hacer, el motivo en palabras (nunca fallan en silencio).
 */

import { campoDe } from '../fuentes/campos';
import type { IdFuente } from '../fuentes/tipos';
import {
  LIMITE_COLUMNAS,
  LIMITE_FILAS,
  LIMITE_FILTROS,
  LIMITE_MEDIDAS,
  configVacia,
  medidaAplicable,
  medidaPorOmision,
} from './config';
import type { ConfigPivot, FiltroConfig, MedidaConfig, TipoMedida } from './config';

export type ZonaDeCampo = 'filas' | 'columnas' | 'filtros' | 'medidas';

export interface ResultadoOperacion {
  config: ConfigPivot;
  /** Motivo por el que no se hizo (o se hizo a medias); `null` si salió bien. */
  aviso: string | null;
}

export const ETIQUETA_ZONA: Record<ZonaDeCampo, string> = {
  filas: 'Filas',
  columnas: 'Columnas',
  filtros: 'Filtros',
  medidas: 'Medidas',
};

function sinCampo(lista: readonly string[], id: string): string[] {
  return lista.filter((c) => c !== id);
}

/** Cambiar filas o columnas invalida lo que dependía de ellas: grupos contraídos y columna de orden. */
function reiniciarDependientes(config: ConfigPivot): ConfigPivot {
  return { ...config, colapsados: [], orden: { ...config.orden, columna: null }, grafico: { ...config.grafico, series: [] } };
}

function filtroNuevo(config: ConfigPivot, id: string): FiltroConfig | null {
  const campo = campoDe(config.fuente, id);
  if (campo === undefined) return null;
  return campo.rol === 'dimension' && campo.tipo !== 'fecha'
    ? { campo: id, tipo: 'valores', valores: [] }
    : { campo: id, tipo: 'rango', desde: null, hasta: null };
}

/** Zonas a las que se puede llevar un campo según su rol. */
export function zonasPermitidas(fuente: IdFuente, campoId: string): ZonaDeCampo[] {
  const campo = campoDe(fuente, campoId);
  if (campo === undefined) return [];
  return campo.rol === 'dimension' ? ['filas', 'columnas', 'filtros'] : ['medidas', 'filtros'];
}

/**
 * Coloca un campo en una zona. Una dimensión está en filas o en columnas, nunca en las dos; un filtro
 * puede coexistir con filas o columnas. Una medida numérica va a «Medidas» (promedio) o a «Filtros» (rango).
 */
export function colocarCampo(config: ConfigPivot, campoId: string, zona: ZonaDeCampo): ResultadoOperacion {
  const campo = campoDe(config.fuente, campoId);
  if (campo === undefined) return { config, aviso: `El campo «${campoId}» no existe en esta fuente.` };
  if (!zonasPermitidas(config.fuente, campoId).includes(zona)) {
    return {
      config,
      aviso:
        zona === 'medidas'
          ? `«${campo.etiqueta}» es una dimensión: no se puede medir, solo contar. Agregá «Conteo» como medida.`
          : `«${campo.etiqueta}» es una medida numérica: va en Medidas o en Filtros, no en ${ETIQUETA_ZONA[zona].toLowerCase()}.`,
    };
  }

  if (zona === 'filas') {
    if (config.filas.includes(campoId)) return { config, aviso: null };
    if (config.filas.length >= LIMITE_FILAS) {
      return { config, aviso: `Las filas admiten hasta ${String(LIMITE_FILAS)} dimensiones. Quitá una para agregar «${campo.etiqueta}».` };
    }
    return {
      config: reiniciarDependientes({ ...config, filas: [...config.filas, campoId], columnas: sinCampo(config.columnas, campoId) }),
      aviso: null,
    };
  }
  if (zona === 'columnas') {
    if (config.columnas.includes(campoId)) return { config, aviso: null };
    if (config.columnas.length >= LIMITE_COLUMNAS) {
      return { config, aviso: `Las columnas admiten hasta ${String(LIMITE_COLUMNAS)} dimensiones. Quitá una para agregar «${campo.etiqueta}».` };
    }
    return {
      config: reiniciarDependientes({ ...config, columnas: [...config.columnas, campoId], filas: sinCampo(config.filas, campoId) }),
      aviso: null,
    };
  }
  if (zona === 'filtros') {
    if (config.filtros.some((f) => f.campo === campoId)) return { config, aviso: null };
    if (config.filtros.length >= LIMITE_FILTROS) {
      return { config, aviso: `Hay un máximo de ${String(LIMITE_FILTROS)} filtros. Quitá uno para agregar «${campo.etiqueta}».` };
    }
    const filtro = filtroNuevo(config, campoId);
    return filtro === null ? { config, aviso: null } : { config: { ...config, filtros: [...config.filtros, filtro] }, aviso: null };
  }
  return agregarMedida(config, medidaPorOmision(config.fuente, campoId));
}

/** Agrega una medida (respeta el máximo y la aplicabilidad del tipo al campo). */
export function agregarMedida(config: ConfigPivot, medida: MedidaConfig): ResultadoOperacion {
  const aplicable = medidaAplicable(medida.tipo, config.fuente, medida.campo);
  if (!aplicable.ok) return { config, aviso: aplicable.motivo ?? 'Esa medida no se puede aplicar.' };
  if (config.medidas.length >= LIMITE_MEDIDAS) {
    return { config, aviso: `Se admiten hasta ${String(LIMITE_MEDIDAS)} medidas. Quitá una para agregar otra.` };
  }
  if (config.medidas.some((m) => m.tipo === medida.tipo && m.campo === medida.campo && (m.base ?? 'fila') === (medida.base ?? 'fila'))) {
    return { config, aviso: 'Esa medida ya está en la tabla.' };
  }
  return { config: { ...config, medidas: [...config.medidas, medida] }, aviso: null };
}

/** Quita una medida; la tabla siempre conserva al menos una (si quedara vacía, vuelve el conteo). */
export function quitarMedida(config: ConfigPivot, indice: number): ConfigPivot {
  if (indice < 0 || indice >= config.medidas.length) return config;
  const medidas = config.medidas.filter((_m, i) => i !== indice);
  const final = medidas.length === 0 ? [{ tipo: 'conteo' } satisfies MedidaConfig] : medidas;
  const tope = final.length - 1;
  const dentro = (n: number): number => Math.min(n >= indice && n > 0 ? n - 1 : n, tope);
  return {
    ...config,
    medidas: final,
    orden: { ...config.orden, medida: dentro(config.orden.medida) },
    color: { ...config.color, medida: dentro(config.color.medida) },
    grafico: { ...config.grafico, medida: dentro(config.grafico.medida) },
  };
}

/** Cambia el tipo (y, si hace falta, la base) de una medida existente. */
export function cambiarMedida(config: ConfigPivot, indice: number, cambios: Partial<MedidaConfig> & { tipo: TipoMedida }): ResultadoOperacion {
  const actual = config.medidas[indice];
  if (actual === undefined) return { config, aviso: null };
  const nueva: MedidaConfig = { ...actual, ...cambios };
  if (cambios.tipo !== 'porcentaje') delete nueva.base;
  if (cambios.tipo === 'conteo' || cambios.tipo === 'distintos' || cambios.tipo === 'porcentaje') delete nueva.campo;
  const aplicable = medidaAplicable(nueva.tipo, config.fuente, nueva.campo);
  if (!aplicable.ok) return { config, aviso: aplicable.motivo ?? 'Esa medida no se puede aplicar.' };
  return { config: { ...config, medidas: config.medidas.map((m, i) => (i === indice ? nueva : m)) }, aviso: null };
}

/** Saca un campo de una zona. */
export function quitarCampo(config: ConfigPivot, campoId: string, zona: ZonaDeCampo): ConfigPivot {
  switch (zona) {
    case 'filas':
      return reiniciarDependientes({ ...config, filas: sinCampo(config.filas, campoId) });
    case 'columnas':
      return reiniciarDependientes({ ...config, columnas: sinCampo(config.columnas, campoId) });
    case 'filtros':
      return { ...config, filtros: config.filtros.filter((f) => f.campo !== campoId) };
    case 'medidas':
      return quitarMedida(
        config,
        config.medidas.findIndex((m) => m.campo === campoId),
      );
  }
}

/** Reordena un campo dentro de su zona (`-1` lo sube, `1` lo baja). */
export function reordenarCampo(config: ConfigPivot, campoId: string, zona: 'filas' | 'columnas', delta: -1 | 1): ConfigPivot {
  const lista = [...config[zona]];
  const i = lista.indexOf(campoId);
  const j = i + delta;
  if (i === -1 || j < 0 || j >= lista.length) return config;
  const a = lista[i];
  const b = lista[j];
  if (a === undefined || b === undefined) return config;
  lista[i] = b;
  lista[j] = a;
  return reiniciarDependientes({ ...config, [zona]: lista });
}

/** Mueve un campo de una zona a otra (sale de la de origen y entra en la de destino). */
export function moverCampo(config: ConfigPivot, campoId: string, desde: ZonaDeCampo, hasta: ZonaDeCampo): ResultadoOperacion {
  if (desde === hasta) return { config, aviso: null };
  const colocado = colocarCampo(config, campoId, hasta);
  if (colocado.aviso !== null) return colocado;
  return { config: quitarCampo(colocado.config, campoId, desde), aviso: null };
}

/** Zona en la que está hoy un campo (la primera que lo contiene), o `null`. */
export function zonaDe(config: ConfigPivot, campoId: string): ZonaDeCampo | null {
  if (config.filas.includes(campoId)) return 'filas';
  if (config.columnas.includes(campoId)) return 'columnas';
  if (config.medidas.some((m) => m.campo === campoId)) return 'medidas';
  if (config.filtros.some((f) => f.campo === campoId)) return 'filtros';
  return null;
}

/** Cambia de fuente conservando los campos que existen en las dos; informa lo que se perdió. */
export function cambiarFuente(config: ConfigPivot, fuente: IdFuente): ResultadoOperacion {
  if (fuente === config.fuente) return { config, aviso: null };
  const perdidos: string[] = [];
  const existe = (id: string): boolean => {
    const ok = campoDe(fuente, id) !== undefined;
    if (!ok && !perdidos.includes(id)) perdidos.push(id);
    return ok;
  };
  const base = configVacia(fuente);
  let medidas = config.medidas.filter((m) => {
    if (m.campo !== undefined) return existe(m.campo);
    if (m.tipo === 'distintos') return medidaAplicable('distintos', fuente, undefined).ok;
    return true;
  });
  if (medidas.length === 0) medidas = base.medidas;
  const nueva: ConfigPivot = {
    ...base,
    filas: config.filas.filter(existe),
    columnas: config.columnas.filter(existe),
    medidas,
    filtros: config.filtros.filter((f) => existe(f.campo)),
    totales: config.totales,
    opciones: config.opciones,
    color: { activo: config.color.activo, medida: Math.min(config.color.medida, medidas.length - 1) },
    grafico: { ...base.grafico, tipo: config.grafico.tipo, medida: Math.min(config.grafico.medida, medidas.length - 1) },
    orden: { ...base.orden, por: config.orden.por, direccion: config.orden.direccion, medida: Math.min(config.orden.medida, medidas.length - 1) },
    globales: config.globales,
  };
  return {
    config: nueva,
    aviso:
      perdidos.length === 0
        ? null
        : `Al cambiar de fuente se quitaron los campos que no existen en ella: ${perdidos.join(', ')}.`,
  };
}

/** ¿El filtro restringe algo? (un filtro recién agregado y sin valores todavía no cuenta). */
export function filtroActivo(f: FiltroConfig): boolean {
  return f.tipo === 'valores' ? f.valores.length > 0 : f.desde !== null || f.hasta !== null;
}
