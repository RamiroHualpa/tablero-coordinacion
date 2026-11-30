/** Preparación de las reglas: validación, poda y tablas de consulta, una sola vez por evaluación. */

import { normalizarTexto } from './normalizar';
import { clavesExcluidas, podar, raizVacia } from './podar';
import { ReglasInvalidas } from './tipos';
import type {
  ActividadCatalogo,
  Entrada,
  Expr,
  OpcionesEvaluacion,
  Reglas,
  Resultado,
  TipoActividad,
} from './tipos';
import { CODIGOS_TOLERABLES, comoReglas, soloErrores, validarReglas } from './validar';

export interface InfoActividad {
  actividad: ActividadCatalogo;
  /** Etiquetas de aprobación normalizadas, o `null` si la actividad no es una escala de texto. */
  etiquetas: ReadonlySet<string> | null;
}

export interface CondicionPreparada {
  id: string;
  nombre: string;
  /** Árbol sin las actividades excluidas; `null` si se descartó entero. */
  raiz: Expr | null;
  /** `true` si, tras la poda, la condición no exige nada. */
  vacia: boolean;
}

export interface ReglasPreparadas {
  readonly reglas: Reglas;
  readonly condiciones: readonly CondicionPreparada[];
  readonly condicionPorId: ReadonlyMap<string, CondicionPreparada>;
  readonly actividades: ReadonlyMap<string, InfoActividad>;
  /** Actividades incluidas por tipo, en el orden del catálogo. */
  readonly porTipo: ReadonlyMap<TipoActividad, readonly InfoActividad[]>;
}

/**
 * Valida las reglas contra el catálogo y arma las tablas que usa el evaluador.
 * Lanza `ReglasInvalidas` si hay errores (salvo los tolerables con `tolerante: true`).
 */
export function prepararReglas(
  reglas: unknown,
  catalogo: readonly ActividadCatalogo[],
  opciones: OpcionesEvaluacion = {},
): ReglasPreparadas {
  let errores = soloErrores(validarReglas(reglas, catalogo));
  if (opciones.tolerante === true) {
    errores = errores.filter((h) => !CODIGOS_TOLERABLES.includes(h.codigo));
  }
  if (errores.length > 0) throw new ReglasInvalidas(errores);

  const documento = comoReglas(reglas);
  const excluidas = clavesExcluidas(catalogo);

  const actividades = new Map<string, InfoActividad>();
  const porTipo = new Map<TipoActividad, InfoActividad[]>();
  for (const actividad of catalogo) {
    const etiquetas =
      actividad.aprobacion_etiquetas !== null && actividad.aprobacion_etiquetas.length > 0
        ? new Set(actividad.aprobacion_etiquetas.map(normalizarTexto))
        : null;
    const info: InfoActividad = { actividad, etiquetas };
    actividades.set(actividad.clave, info);
    if (actividad.incluida) {
      const lista = porTipo.get(actividad.tipo) ?? [];
      lista.push(info);
      porTipo.set(actividad.tipo, lista);
    }
  }

  const condiciones = documento.condiciones.map((condicion): CondicionPreparada => {
    const raiz = podar(condicion.si, excluidas);
    return { id: condicion.id, nombre: condicion.nombre, raiz, vacia: raizVacia(raiz) };
  });
  const condicionPorId = new Map(condiciones.map((c) => [c.id, c]));

  return { reglas: documento, condiciones, condicionPorId, actividades, porTipo };
}

/** Resultado de una actividad sin entrega, que es lo que se supone cuando falta el resultado. */
export const SIN_ENTREGA: Resultado = Object.freeze({
  entrega: 'sin_entrega',
  correccion: 'no_aplica',
  nota: null,
  nota_texto: null,
});

/** Resultado del alumno en una actividad; ausente equivale a «sin entrega». */
export function resultadoDe(entrada: Entrada, clave: string): Resultado {
  return (Object.hasOwn(entrada, clave) ? entrada[clave] : undefined) ?? SIN_ENTREGA;
}
