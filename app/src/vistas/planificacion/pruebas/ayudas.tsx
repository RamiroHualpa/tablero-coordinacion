/**
 * Ayudas para las pruebas de Planificación y del Simulador (no se importan desde la aplicación):
 * dictados sintéticos armados a mano (para resultados exactos), entrada del seed demo y montaje de una
 * vista con sesión, cliente demo y enrutador.
 */

import { render } from '@testing-library/react';
import type { RenderResult } from '@testing-library/react';
import type { ReactElement } from 'react';

import type { ClienteDemo, SeedDemo } from '../../../datos/cliente-demo';
import type { ClienteDatos } from '../../../datos/cliente';
import { crearClienteDemo } from '../../../datos/cliente-demo';
import type { Actividad, Capacidad, Clasificacion, EstadoAlumno, FilasDetalle, Inscripcion, Resultado, Rol } from '../../../datos/tipos';
import { ContextoSesion } from '../../../nucleo/sesion/contexto';
import type { ValorSesion } from '../../../nucleo/sesion/contexto';
import { crearCacheEnMemoria, crearEnvoltura, entornoDemo, espiarCliente, leerSeed } from '../../../pruebas/ayudas';
import type { ClienteEspiado, RegistroConsulta } from '../../../pruebas/ayudas';
import type { ErrorDatos } from '../../../datos/cliente';
import type { EntradaDictado } from '../calculo/tipos';

export type Situacion = 'aprobada' | 'aprobada_tarde' | 'desaprobada' | 'pendiente' | 'borrador' | 'sin_entrega';

export interface AlumnoSintetico {
  comision: number;
  clasificacion?: Clasificacion | null;
  /** Por clave; las ausentes son «sin entrega». */
  resultados?: Record<string, Situacion>;
  estado?: 'activa' | 'baja';
}

export interface ActividadSintetica {
  clave: string;
  /** Vencimiento ISO. */
  vence: string;
  tipo?: Actividad['tipo'];
}

export interface OpcionesSinteticas {
  actividades: readonly ActividadSintetica[];
  comisiones: number;
  alumnos: readonly AlumnoSintetico[];
  /** Corte de todas las comisiones (ISO). */
  corte: string;
  ahora?: Date;
  reglas?: unknown;
}

const ceros = (n: number): string => String(n).padStart(4, '0');

/** Dictado sintético con resultados exactos: la nota de aprobada es 80, de desaprobada 30 (mínimo 60). */
export function dictadoSintetico(o: OpcionesSinteticas): EntradaDictado {
  const actividades: Actividad[] = o.actividades.map((a, i) => ({
    id: `act-${ceros(i)}`,
    dictado_id: 'dic-sint',
    cmid: i,
    modulo: 'assign',
    titulo: `Actividad ${a.clave}`,
    seccion: null,
    vence: a.vence,
    nota_max: 100,
    escala: null,
    visible: true,
    clave: a.clave,
    tipo: a.tipo ?? 'tp',
    obligatoria: true,
    aprobacion_min: 60,
    aprobacion_etiquetas: null,
    incluida: true,
    clasificada: true,
  }));
  const comisiones = Array.from({ length: o.comisiones }, (_x, i) => ({ id: `com-${ceros(i)}`, nombre: `Comisión ${String(i + 1)}` }));
  const inscripciones: Inscripcion[] = [];
  const resultados: Resultado[] = [];
  const estados: EstadoAlumno[] = [];
  o.alumnos.forEach((alumno, i) => {
    const id = `ins-${ceros(i)}`;
    const comision = comisiones[alumno.comision]?.id ?? 'com-0000';
    inscripciones.push({
      id,
      alumno_id: `alu-${ceros(i)}`,
      comision_id: comision,
      estado: alumno.estado ?? 'activa',
      motivo_baja: null,
      baja_en: null,
      primera_vez_visto: o.corte,
      ultima_vez_visto: o.corte,
    });
    estados.push({
      id: `est-${ceros(i)}`,
      snapshot_id: 'snap',
      inscripcion_id: id,
      comision_id: comision,
      fecha_corte: o.corte,
      activo_en_moodle: true,
      acceso_materia: 'registrado',
      ultimo_acceso_materia: o.corte,
      acceso_campus: 'registrado',
      ultimo_acceso_campus: o.corte,
      entregadas: 0,
      vencidas_sin_entregar: 0,
      dias_sin_abrir: 0,
      clasificacion: alumno.clasificacion === undefined ? 'activo' : alumno.clasificacion,
      motivos: [],
    });
    for (const [clave, situacion] of Object.entries(alumno.resultados ?? {})) {
      const actividad = actividades.find((a) => a.clave === clave);
      if (actividad === undefined || situacion === 'sin_entrega') continue;
      const vence = actividad.vence ?? o.corte;
      const antes = new Date(new Date(vence).getTime() - 86_400_000).toISOString();
      const despues = new Date(new Date(vence).getTime() + 86_400_000).toISOString();
      const base = {
        id: `res-${ceros(resultados.length)}`,
        inscripcion_id: id,
        actividad_id: actividad.id,
        comision_id: comision,
        calificada_en: null,
        snapshot_id: 'snap',
      };
      if (situacion === 'borrador') {
        resultados.push({ ...base, entrega: 'borrador', entregada_en: null, correccion: 'no_aplica', nota: null, nota_texto: null });
      } else if (situacion === 'pendiente') {
        resultados.push({ ...base, entrega: 'entregada', entregada_en: antes, correccion: 'pendiente', nota: null, nota_texto: null });
      } else {
        const aprobada = situacion !== 'desaprobada';
        resultados.push({
          ...base,
          entrega: 'entregada',
          entregada_en: situacion === 'aprobada_tarde' ? despues : antes,
          correccion: 'corregida',
          nota: aprobada ? 80 : 30,
          nota_texto: null,
        });
      }
    }
  });
  const filas: FilasDetalle = { alumnos: [], inscripciones, actividades, resultados, estados };
  return {
    dictado: { id: 'dic-sint', reglas: o.reglas ?? null },
    comisiones,
    filas,
    ahora: o.ahora ?? new Date(o.corte),
    umbralFrescuraDias: 7,
  };
}

/** Entrada del cálculo para un dictado del seed demo (por código de materia), con todo su detalle. */
export function entradaDelSeed(seed: SeedDemo, codigoMateria: string): EntradaDictado {
  const t = seed.tablas;
  const materia = t.materia.find((m) => m.codigo === codigoMateria);
  const dictado = t.dictado.find((d) => d.materia_id === materia?.id);
  if (dictado === undefined) throw new Error(`El seed no tiene la materia ${codigoMateria}`);
  const comisiones = t.comision.filter((c) => c.dictado_id === dictado.id).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));
  const ids = new Set(comisiones.map((c) => c.id));
  const inscripciones = t.inscripcion.filter((i) => ids.has(i.comision_id));
  const insc = new Set(inscripciones.map((i) => i.id));
  const ultimos = new Map<string, EstadoAlumno>();
  for (const e of t.estado_alumno) {
    if (!insc.has(e.inscripcion_id)) continue;
    const previo = ultimos.get(e.inscripcion_id);
    if (previo === undefined || e.fecha_corte > previo.fecha_corte) ultimos.set(e.inscripcion_id, e);
  }
  return {
    dictado: { id: dictado.id, reglas: dictado.reglas },
    comisiones: comisiones.map((c) => ({ id: c.id, nombre: c.nombre })),
    filas: {
      alumnos: [],
      inscripciones,
      actividades: t.actividad.filter((a) => a.dictado_id === dictado.id),
      resultados: t.resultado.filter((r) => insc.has(r.inscripcion_id)),
      estados: [...ultimos.values()],
    },
    ahora: new Date(seed.meta.referencia),
    umbralFrescuraDias: 7,
  };
}

// --- Montaje de vistas ------------------------------------------------------------------------------

export interface Montaje extends RenderResult {
  seed: SeedDemo;
  cliente: ClienteDemo;
  clienteUsado: ClienteDatos;
  espiado: ClienteEspiado;
}

export interface OpcionesMontaje {
  perfil?: string;
  ruta?: string;
  fallar?: (info: RegistroConsulta) => ErrorDatos | null;
  alterarSeed?: (seed: SeedDemo) => void;
}

/** Monta un elemento con Mantine, TanStack Query, el cliente demo, la sesión del perfil y un enrutador. */
export function montar(elemento: ReactElement, opciones: OpcionesMontaje = {}): Montaje {
  const seed = leerSeed();
  opciones.alterarSeed?.(seed);
  const cliente = crearClienteDemo(seed, opciones.perfil ?? 'admin');
  const entorno = entornoDemo(seed);
  const espiado = espiarCliente(cliente, opciones.fallar);
  const Envoltura = crearEnvoltura({
    cliente: espiado,
    entorno,
    usuarioId: cliente.perfilActual().userId,
    cache: crearCacheEnMemoria(),
    ...(opciones.ruta === undefined ? {} : { ruta: opciones.ruta }),
  });
  const perfil = seed.tablas.perfil.find((p) => p.user_id === cliente.perfilActual().userId);
  const rol: Rol = perfil?.rol ?? 'lectura';
  const capacidades: Capacidad[] = seed.tablas.rol_capacidad.filter((r) => r.rol === rol).map((r) => r.capacidad);
  const sesion: ValorSesion = {
    estado: {
      tipo: 'activa',
      usuario: { id: cliente.perfilActual().userId, email: cliente.perfilActual().email },
      perfil: { rol, nombre: perfil?.nombre ?? 'Prueba' },
      alcances: seed.tablas.alcance.filter((a) => a.user_id === cliente.perfilActual().userId),
      capacidades,
    },
    acciones: {
      ingresar: () => Promise.resolve({ error: null }),
      pedirRecuperacion: () => Promise.resolve({ error: null }),
      cambiarClave: () => Promise.resolve({ error: null }),
      cerrarSesion: () => Promise.resolve(),
      reintentar: () => undefined,
    },
  };
  const resultado = render(<ContextoSesion.Provider value={sesion}>{elemento}</ContextoSesion.Provider>, { wrapper: Envoltura });
  return { ...resultado, seed, cliente, clienteUsado: espiado, espiado };
}
