/**
 * Definición declarativa de cada entidad del catálogo: columnas de la tabla, campos del formulario
 * lateral, validación y carga útil. Qué campos admite la edición lo fijan los permisos de columna de la
 * base (`GRANT UPDATE`): carrera (código, nombre), campus y periodo (todo), materia (código, nombre, año),
 * comisión (nombre y estado) y dictado (solo estado).
 */

import type { Catalogo } from '../../../datos/consultas';
import type { ValoresFiltros } from '../../../filtros/tipos';
import type { ColumnaTabla } from '../../../ui';
import { formatearEntero } from '../../../ui';
import {
  nombreDeComisionNoCatalogada,
  validarCampus,
  validarCarrera,
  validarComision,
  validarDictado,
  validarMateria,
  validarPeriodo,
} from '../validacion/catalogo';
import type { ErroresDeCampos } from '../validacion/catalogo';
import { PLANTILLAS } from '../validacion/plantillas';
import { etiquetaDeDictado, textoDe } from '../datos/etiquetas';

export type ClaveDeEntidad = 'carrera' | 'campus' | 'periodo' | 'materia' | 'dictado' | 'comision';

export type FilaGenerica = Record<string, unknown> & { id: string };
export type ValoresDeForm = Record<string, string>;

export interface OpcionDeCampo {
  value: string;
  label: string;
}

export interface CampoDeForm {
  id: string;
  etiqueta: string;
  tipo: 'texto' | 'select';
  ayuda?: string;
  requerido?: boolean;
  /** Solo se escribe al crear: en la edición el campo queda bloqueado (la base no lo deja cambiar). */
  soloAlta?: boolean;
  /** Lista corta: se dibuja como selector nativo. */
  nativo?: boolean;
  /** Campo auxiliar que no se guarda. */
  auxiliar?: boolean;
  opciones?: (catalogo: Catalogo) => OpcionDeCampo[];
  placeholder?: string;
}

export interface DefinicionDeEntidad {
  clave: ClaveDeEntidad;
  singular: string;
  plural: string;
  /** Artículo y terminación para los mensajes («la carrera», «el campus»). */
  articulo: 'la' | 'el';
  /** `true` si solo el administrador escribe la entidad (carrera, campus, periodo). */
  soloAdmin: boolean;
  /** `true` si se puede cerrar y reabrir. */
  conEstado: boolean;
  /** `true` si la edición cambia algo (el dictado solo cambia de estado). */
  editable: boolean;
  filas: (catalogo: Catalogo) => FilaGenerica[];
  columnas: (catalogo: Catalogo) => ColumnaTabla<FilaGenerica>[];
  campos: CampoDeForm[];
  iniciales: (fila: FilaGenerica | null, catalogo: Catalogo, filtros: Pick<ValoresFiltros, 'periodo' | 'materia' | 'campus'>) => ValoresDeForm;
  validar: (valores: ValoresDeForm, catalogo: Catalogo, idActual: string | null) => { errores: ErroresDeCampos; existenteId?: string | null };
}

/** Valor de «sin plantilla» (Mantine no admite una opción con valor vacío). */
export const SIN_PLANTILLA = 'ninguna';

const t = textoDe;
const generica = (filas: readonly { id: string }[]): FilaGenerica[] => filas as unknown as FilaGenerica[];

const columna = (id: string, titulo: string, valor: (f: FilaGenerica) => string | number | null, opciones: Partial<ColumnaTabla<FilaGenerica>> = {}): ColumnaTabla<FilaGenerica> => ({
  id,
  titulo,
  valor,
  ...opciones,
});

const opcionesDe = <T extends { id: string }>(lista: readonly T[], etiqueta: (t: T) => string): OpcionDeCampo[] =>
  lista.map((x) => ({ value: x.id, label: etiqueta(x) })).sort((a, b) => a.label.localeCompare(b.label, 'es', { numeric: true }));

export const ENTIDADES: Record<ClaveDeEntidad, DefinicionDeEntidad> = {
  carrera: {
    clave: 'carrera',
    singular: 'carrera',
    plural: 'Carreras',
    articulo: 'la',
    soloAdmin: true,
    conEstado: false,
    editable: true,
    filas: (c) => generica(c.carreras),
    columnas: () => [columna('codigo', 'Código', (f) => t(f.codigo)), columna('nombre', 'Nombre', (f) => t(f.nombre))],
    campos: [
      { id: 'codigo', etiqueta: 'Código', tipo: 'texto', requerido: true, ayuda: 'En mayúsculas y sin espacios, por ejemplo TUP' },
      { id: 'nombre', etiqueta: 'Nombre', tipo: 'texto', requerido: true },
    ],
    iniciales: (f) => ({ codigo: t(f?.codigo), nombre: t(f?.nombre) }),
    validar: (v, c, id) => ({ errores: validarCarrera({ codigo: v.codigo ?? '', nombre: v.nombre ?? '' }, c.carreras, id) }),
  },
  campus: {
    clave: 'campus',
    singular: 'campus',
    plural: 'Campus',
    articulo: 'el',
    soloAdmin: true,
    conEstado: false,
    editable: true,
    filas: (c) => generica(c.campus),
    columnas: () => [columna('alias', 'Alias', (f) => t(f.alias)), columna('sede', 'Sede', (f) => t(f.sede)), columna('url', 'URL', (f) => t(f.url))],
    campos: [
      { id: 'alias', etiqueta: 'Alias', tipo: 'texto', requerido: true, ayuda: 'Nombre corto sin espacios, por ejemplo sede-a' },
      { id: 'sede', etiqueta: 'Sede', tipo: 'texto', requerido: true },
      { id: 'url', etiqueta: 'URL del campus', tipo: 'texto', requerido: true, ayuda: 'Debe empezar con https://' },
    ],
    iniciales: (f) => ({ alias: t(f?.alias), sede: t(f?.sede), url: t(f?.url) }),
    validar: (v, c, id) => ({ errores: validarCampus({ alias: v.alias ?? '', sede: v.sede ?? '', url: v.url ?? '' }, c.campus, id) }),
  },
  periodo: {
    clave: 'periodo',
    singular: 'periodo',
    plural: 'Periodos',
    articulo: 'el',
    soloAdmin: true,
    conEstado: false,
    editable: true,
    filas: (c) => generica(c.periodos),
    columnas: () => [
      columna('codigo', 'Código', (f) => t(f.codigo)),
      columna('nombre', 'Nombre', (f) => t(f.nombre)),
      columna('inicio', 'Inicio', (f) => t(f.inicio), { tipo: 'fecha' }),
      columna('fin', 'Fin', (f) => t(f.fin), { tipo: 'fecha' }),
    ],
    campos: [
      { id: 'codigo', etiqueta: 'Código', tipo: 'texto', requerido: true, ayuda: 'Formato AAAA-NC, por ejemplo 2026-2C' },
      { id: 'nombre', etiqueta: 'Nombre', tipo: 'texto', requerido: true },
      { id: 'inicio', etiqueta: 'Inicio (AAAA-MM-DD)', tipo: 'texto', requerido: true, placeholder: '2026-08-01' },
      { id: 'fin', etiqueta: 'Fin (AAAA-MM-DD)', tipo: 'texto', requerido: true, placeholder: '2026-12-20' },
    ],
    iniciales: (f) => ({ codigo: t(f?.codigo), nombre: t(f?.nombre), inicio: t(f?.inicio), fin: t(f?.fin) }),
    validar: (v, c, id) => ({
      errores: validarPeriodo({ codigo: v.codigo ?? '', nombre: v.nombre ?? '', inicio: v.inicio ?? '', fin: v.fin ?? '' }, c.periodos, id),
    }),
  },
  materia: {
    clave: 'materia',
    singular: 'materia',
    plural: 'Materias',
    articulo: 'la',
    soloAdmin: false,
    conEstado: false,
    editable: true,
    filas: (c) => generica(c.materias),
    columnas: (c) => [
      columna('carrera', 'Carrera', (f) => c.carreraPorId.get(t(f.carrera_id))?.codigo ?? ''),
      columna('codigo', 'Código', (f) => t(f.codigo)),
      columna('nombre', 'Nombre', (f) => t(f.nombre)),
      columna('anio_plan', 'Año del plan', (f) => (typeof f.anio_plan === 'number' ? f.anio_plan : null), { tipo: 'numero' }),
    ],
    campos: [
      { id: 'carrera_id', etiqueta: 'Carrera', tipo: 'select', requerido: true, soloAlta: true, opciones: (c) => opcionesDe(c.carreras, (x) => `${x.codigo} · ${x.nombre}`) },
      { id: 'codigo', etiqueta: 'Código', tipo: 'texto', requerido: true, ayuda: 'En mayúsculas y sin espacios, por ejemplo PROG1' },
      { id: 'nombre', etiqueta: 'Nombre', tipo: 'texto', requerido: true },
      { id: 'anio_plan', etiqueta: 'Año del plan', tipo: 'texto', ayuda: 'Opcional; un entero positivo' },
    ],
    iniciales: (f, c) => ({
      carrera_id: t(f?.carrera_id) || (c.carreras.length === 1 ? (c.carreras[0]?.id ?? '') : ''),
      codigo: t(f?.codigo),
      nombre: t(f?.nombre),
      anio_plan: t(f?.anio_plan),
    }),
    validar: (v, c, id) => ({
      errores: validarMateria({ carrera_id: v.carrera_id ?? '', codigo: v.codigo ?? '', nombre: v.nombre ?? '', anio_plan: v.anio_plan ?? '' }, c.materias, id),
    }),
  },
  dictado: {
    clave: 'dictado',
    singular: 'dictado',
    plural: 'Dictados',
    articulo: 'el',
    soloAdmin: false,
    conEstado: true,
    editable: false,
    filas: (c) => generica(c.dictados),
    columnas: (c) => [
      columna('materia', 'Materia', (f) => c.materiaPorId.get(t(f.materia_id))?.codigo ?? ''),
      columna('periodo', 'Periodo', (f) => c.periodoPorId.get(t(f.periodo_id))?.codigo ?? ''),
      columna('campus', 'Campus', (f) => c.campusPorId.get(t(f.campus_id))?.alias ?? ''),
      columna('moodle_course_id', 'Curso Moodle', (f) => (typeof f.moodle_course_id === 'number' ? f.moodle_course_id : null), { tipo: 'numero', formato: (v) => (typeof v === 'number' ? formatearEntero(v) : '—') }),
      columna('nombre_curso', 'Nombre del curso', (f) => t(f.nombre_curso)),
      columna('estado', 'Estado', (f) => t(f.estado)),
    ],
    campos: [
      { id: 'materia_id', etiqueta: 'Materia', tipo: 'select', requerido: true, soloAlta: true, opciones: (c) => opcionesDe(c.materias, (x) => `${x.codigo} · ${x.nombre}`) },
      { id: 'periodo_id', etiqueta: 'Periodo', tipo: 'select', requerido: true, soloAlta: true, opciones: (c) => opcionesDe(c.periodos, (x) => x.codigo) },
      { id: 'campus_id', etiqueta: 'Campus', tipo: 'select', requerido: true, soloAlta: true, opciones: (c) => opcionesDe(c.campus, (x) => `${x.alias} · ${x.sede}`) },
      { id: 'moodle_course_id', etiqueta: 'Id del curso en Moodle', tipo: 'texto', requerido: true, soloAlta: true, ayuda: 'Entero positivo; se ve en la URL del curso (course/view.php?id=…)' },
      { id: 'nombre_curso', etiqueta: 'Nombre del curso', tipo: 'texto', requerido: true, soloAlta: true },
      {
        id: 'plantilla',
        etiqueta: 'Reglas de partida',
        tipo: 'select',
        nativo: true,
        soloAlta: true,
        auxiliar: true,
        ayuda: 'Se copian al dictado sin vínculo posterior; los umbrales quedan en sus valores por defecto.',
        opciones: () => [{ value: SIN_PLANTILLA, label: 'Sin reglas (las cargo después)' }, ...PLANTILLAS.map((p) => ({ value: p.id, label: p.nombre }))],
      },
    ],
    iniciales: (_f, c, filtros) => {
      const periodo = c.periodos.find((p) => p.codigo === filtros.periodo[0]);
      const materia = c.materias.find((m) => m.codigo === filtros.materia[0]);
      const campus = c.campus.find((x) => x.alias === filtros.campus[0]);
      return {
        materia_id: materia?.id ?? '',
        periodo_id: periodo?.id ?? (c.periodos.length === 1 ? (c.periodos[0]?.id ?? '') : ''),
        campus_id: campus?.id ?? (c.campus.length === 1 ? (c.campus[0]?.id ?? '') : ''),
        moodle_course_id: '',
        nombre_curso: '',
        plantilla: SIN_PLANTILLA,
      };
    },
    validar: (v, c, id) =>
      validarDictado(
        {
          materia_id: v.materia_id ?? '',
          periodo_id: v.periodo_id ?? '',
          campus_id: v.campus_id ?? '',
          moodle_course_id: v.moodle_course_id ?? '',
          nombre_curso: v.nombre_curso ?? '',
        },
        c.dictados,
        id,
      ),
  },
  comision: {
    clave: 'comision',
    singular: 'comisión',
    plural: 'Comisiones',
    articulo: 'la',
    soloAdmin: false,
    conEstado: true,
    editable: true,
    filas: (c) => generica(c.comisiones),
    columnas: (c) => [
      columna('dictado', 'Dictado', (f) => etiquetaDeDictado(c, t(f.dictado_id))),
      columna('moodle_group_id', 'Grupo Moodle', (f) => (typeof f.moodle_group_id === 'number' ? f.moodle_group_id : null), { tipo: 'numero', formato: (v) => (typeof v === 'number' ? formatearEntero(v) : '—') }),
      columna('nombre', 'Nombre', (f) => t(f.nombre)),
      columna('estado', 'Estado', (f) => t(f.estado)),
    ],
    campos: [
      { id: 'dictado_id', etiqueta: 'Dictado', tipo: 'select', requerido: true, soloAlta: true, opciones: (c) => c.dictados.map((d) => ({ value: d.id, label: etiquetaDeDictado(c, d.id) })).sort((a, b) => a.label.localeCompare(b.label, 'es', { numeric: true })) },
      { id: 'aviso_skill', etiqueta: 'Aviso de la skill (opcional)', tipo: 'texto', soloAlta: true, auxiliar: true, placeholder: 'comisión no catalogada: M25 C4-16', ayuda: 'Pegá el aviso y se completa el nombre.' },
      { id: 'moodle_group_id', etiqueta: 'Id del grupo en Moodle', tipo: 'texto', requerido: true, soloAlta: true, ayuda: 'Entero positivo; el próximo relevamiento incluye la comisión con este id.' },
      { id: 'nombre', etiqueta: 'Nombre', tipo: 'texto', requerido: true },
    ],
    iniciales: (f, c) => ({
      dictado_id: t(f?.dictado_id) || (c.dictados.length === 1 ? (c.dictados[0]?.id ?? '') : ''),
      aviso_skill: '',
      moodle_group_id: t(f?.moodle_group_id),
      nombre: t(f?.nombre),
    }),
    validar: (v, c, id) => ({
      errores: validarComision({ dictado_id: v.dictado_id ?? '', moodle_group_id: v.moodle_group_id ?? '', nombre: v.nombre ?? '' }, c.comisiones, id),
    }),
  },
};

export const ORDEN_DE_ENTIDADES: readonly ClaveDeEntidad[] = ['carrera', 'campus', 'periodo', 'materia', 'dictado', 'comision'];

/** Si el campo auxiliar «aviso de la skill» trae un nombre, lo traslada al campo `nombre`. */
export function aplicarAvisoDeSkill(valores: ValoresDeForm): ValoresDeForm {
  const nombre = nombreDeComisionNoCatalogada(valores.aviso_skill ?? '');
  return nombre === null ? valores : { ...valores, nombre };
}
