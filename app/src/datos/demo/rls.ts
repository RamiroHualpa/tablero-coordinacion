/**
 * Filtrado por alcance del cliente demo: reproduce en memoria las funciones de alcance y las
 * políticas de lectura de `supabase/migrations/` (carrera ⊃ dictado ⊃ comisión; el administrador ve
 * todo; «visible» suma los ancestros solo como contexto). Las capacidades salen de `rol_capacidad`.
 */

import type { Capacidad, NombreTabla, TablasDatos } from '../tipos';

type Tablas = { [N in NombreTabla]: TablasDatos[N][] };

export interface Alcanzados {
  activo: boolean;
  admin: boolean;
  carreras: Set<string>;
  dictados: Set<string>;
  comisiones: Set<string>;
  dictadosVisibles: Set<string>;
  carrerasVisibles: Set<string>;
  alumnosVisibles: Set<string>;
  capacidades: Set<Capacidad>;
}

export function calcularAlcanzados(tablas: Tablas, usuarioId: string): Alcanzados {
  const perfil = tablas.perfil.find((p) => p.user_id === usuarioId);
  const activo = perfil?.activo === true;
  const vacio: Alcanzados = {
    activo,
    admin: false,
    carreras: new Set(),
    dictados: new Set(),
    comisiones: new Set(),
    dictadosVisibles: new Set(),
    carrerasVisibles: new Set(),
    alumnosVisibles: new Set(),
    capacidades: new Set(),
  };
  if (perfil === undefined || !activo) return vacio;

  const admin = perfil.rol === 'admin';
  const alcances = tablas.alcance.filter((a) => a.user_id === usuarioId);
  const materiaCarrera = new Map(tablas.materia.map((m) => [m.id, m.carrera_id]));
  const dictadoCarrera = new Map(tablas.dictado.map((d) => [d.id, materiaCarrera.get(d.materia_id)]));

  const carreras = new Set<string>(admin ? tablas.carrera.map((c) => c.id) : []);
  for (const a of alcances) if (a.tipo === 'carrera') carreras.add(a.ref_id);

  const dictados = new Set<string>();
  for (const a of alcances) if (a.tipo === 'dictado') dictados.add(a.ref_id);
  for (const d of tablas.dictado) {
    const carrera = dictadoCarrera.get(d.id);
    if (carrera !== undefined && carreras.has(carrera)) dictados.add(d.id);
  }

  const comisiones = new Set<string>();
  for (const a of alcances) if (a.tipo === 'comision') comisiones.add(a.ref_id);
  for (const c of tablas.comision) if (dictados.has(c.dictado_id)) comisiones.add(c.id);

  const dictadosVisibles = new Set(dictados);
  for (const c of tablas.comision) if (comisiones.has(c.id)) dictadosVisibles.add(c.dictado_id);
  const carrerasVisibles = new Set(carreras);
  for (const id of dictadosVisibles) {
    const carrera = dictadoCarrera.get(id);
    if (carrera !== undefined) carrerasVisibles.add(carrera);
  }

  const alumnosVisibles = new Set<string>(admin ? tablas.alumno.map((a) => a.id) : []);
  for (const i of tablas.inscripcion) if (comisiones.has(i.comision_id)) alumnosVisibles.add(i.alumno_id);

  const capacidades = new Set(tablas.rol_capacidad.filter((r) => r.rol === perfil.rol).map((r) => r.capacidad));

  return {
    activo,
    admin,
    carreras,
    dictados,
    comisiones,
    dictadosVisibles,
    carrerasVisibles,
    alumnosVisibles,
    capacidades,
  };
}

function tieneAlcance(a: Alcanzados, ambito: string, id: string): boolean {
  if (ambito === 'carrera') return a.carreras.has(id);
  if (ambito === 'dictado') return a.dictados.has(id);
  if (ambito === 'comision') return a.comisiones.has(id);
  return false;
}

type Fila = Record<string, unknown>;

/** ¿Puede el usuario leer esta fila? Equivale a la política `SELECT` de cada tabla. */
export function puedeLeer(tabla: NombreTabla, fila: Fila, a: Alcanzados, usuarioId: string): boolean {
  // Cada usuario lee su propio perfil y sus alcances aunque el perfil esté inactivo (como las políticas).
  if ((tabla === 'perfil' && fila.user_id === usuarioId) || (tabla === 'alcance' && fila.user_id === usuarioId)) return true;
  if (!a.activo) return false;
  const s = (campo: string): string => {
    const valor = fila[campo];
    return typeof valor === 'string' ? valor : typeof valor === 'number' ? String(valor) : '';
  };
  switch (tabla) {
    case 'carrera':
      return a.carrerasVisibles.has(s('id'));
    case 'campus':
    case 'periodo':
    case 'rol_capacidad':
      return true;
    case 'materia':
      return a.carrerasVisibles.has(s('carrera_id'));
    case 'dictado':
      return a.dictadosVisibles.has(s('id'));
    case 'actividad':
      return a.dictadosVisibles.has(s('dictado_id'));
    case 'comision':
      return a.comisiones.has(s('id'));
    case 'docente_comision':
    case 'inscripcion':
    case 'resultado':
    case 'estado_alumno':
    case 'indicador_comision':
      return a.comisiones.has(s('comision_id'));
    case 'alumno':
      return a.alumnosVisibles.has(s('id'));
    case 'indicador_dictado':
      return a.dictados.has(s('dictado_id'));
    case 'indicador_carrera':
      return a.carreras.has(s('carrera_id'));
    case 'snapshot':
      return a.comisiones.has(s('comision_id')) || s('subido_por') === usuarioId;
    case 'alerta':
    case 'bitacora':
      return tieneAlcance(a, s('ambito'), s('ambito_id'));
    case 'vista_guardada':
      return s('usuario_id') === usuarioId || fila.compartida === true;
    case 'perfil':
      return s('user_id') === usuarioId || a.capacidades.has('usuarios_administrar');
    case 'alcance':
      return s('user_id') === usuarioId || a.capacidades.has('usuarios_administrar');
  }
}

/** Capacidad que exige escribir en la tabla; `null` si ningún rol del tablero puede escribirla. */
export function capacidadDeEscritura(tabla: NombreTabla): Capacidad | 'admin' | null {
  switch (tabla) {
    case 'carrera':
    case 'campus':
    case 'periodo':
      return 'admin';
    case 'materia':
    case 'dictado':
    case 'comision':
    case 'actividad':
      return 'catalogo_escribir';
    case 'bitacora':
      return 'gestion_escribir';
    case 'perfil':
    case 'alcance':
      return 'usuarios_administrar';
    default:
      return null;
  }
}

/**
 * Sin `fila`, si el usuario puede escribir la tabla; con `fila`, si además puede escribir esa fila
 * (hoy solo restringe `vista_guardada`: cualquier perfil activo, y solo las filas propias).
 */
export function puedeEscribir(
  tabla: NombreTabla,
  a: Alcanzados,
  fila?: Record<string, unknown>,
  usuarioId?: string,
): boolean {
  if (!a.activo) return false;
  if (tabla === 'vista_guardada') return fila === undefined || fila.usuario_id === usuarioId;
  const exigida = capacidadDeEscritura(tabla);
  if (exigida === null) return false;
  if (exigida === 'admin') return a.admin;
  return a.capacidades.has(exigida);
}
