/**
 * Equivalente en memoria de `gestionar_alerta` y `gestionar_alertas` para el modo demo. Replica la máquina de
 * estados, el orden de las validaciones, los códigos de dominio y las entradas de bitácora automáticas de
 * `supabase/migrations/20261203000700_gestionar_alerta.sql`; una prueba de paridad (`paridad.test.ts`) corre los
 * mismos casos contra PGlite y contra este código. No importa el seed.
 */

import { registrarRpcDemo } from '../../../datos/rpc-demo';
import type { ContextoRpcDemo } from '../../../datos/rpc-demo';
import type { Alcance, Capacidad, Perfil } from '../../../datos/tipos';
import { diaLocal } from '../../_lectura/fechas';
import { transicionValida } from './estados';
import { ESTADOS, LIMITE_LOTE } from './tipos';
import type { AlertaGestion, EntradaBitacora, EstadoAlerta } from './tipos';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
interface Falla {
  ok: false;
  codigo: string;
  alerta?: string;
}
interface Exito {
  ok: true;
  alerta: AlertaGestion;
}

const falla = (codigo: string): Falla => ({ ok: false, codigo });

/** Qué ve y qué puede hacer el usuario que llama (equivale a `tiene_alcance`, `perfil_activo`, `tiene_capacidad`). */
function acceso(ctx: ContextoRpcDemo) {
  const perfiles = ctx.tabla('perfil');
  const alcances = ctx.tabla('alcance');
  const yo: Perfil | undefined = perfiles.find((p) => p.user_id === ctx.usuarioId);
  const activo = yo?.activo === true;
  const admin = activo && yo.rol === 'admin';
  const capacidades = new Set<Capacidad>(ctx.tabla('rol_capacidad').filter((r) => r.rol === yo?.rol).map((r) => r.capacidad));

  const materiaCarrera = new Map(ctx.tabla('materia').map((m) => [m.id, m.carrera_id]));
  const dictadoCarrera = new Map(ctx.tabla('dictado').map((d) => [d.id, materiaCarrera.get(d.materia_id)]));
  const comisionDictado = new Map(ctx.tabla('comision').map((c) => [c.id, c.dictado_id]));

  /** Comisiones, dictados y carreras sobre los que `usuario` tiene alcance (el administrador, todos). */
  function alcanzadosDe(usuario: string): { carreras: Set<string>; dictados: Set<string>; comisiones: Set<string> } {
    const perfil = perfiles.find((p) => p.user_id === usuario);
    const propios: Alcance[] = alcances.filter((a) => a.user_id === usuario);
    const carreras = new Set<string>(perfil?.rol === 'admin' ? ctx.tabla('carrera').map((c) => c.id) : []);
    for (const a of propios) if (a.tipo === 'carrera') carreras.add(a.ref_id);
    const dictados = new Set<string>(propios.filter((a) => a.tipo === 'dictado').map((a) => a.ref_id));
    for (const [id, carrera] of dictadoCarrera) if (carrera !== undefined && carreras.has(carrera)) dictados.add(id);
    const comisiones = new Set<string>(propios.filter((a) => a.tipo === 'comision').map((a) => a.ref_id));
    for (const [id, dictado] of comisionDictado) if (dictados.has(dictado)) comisiones.add(id);
    return { carreras, dictados, comisiones };
  }

  const mios = admin ? null : alcanzadosDe(ctx.usuarioId);
  const tieneAlcance = (ambito: string, id: string): boolean => {
    if (!activo) return false;
    if (admin || mios === null) return true;
    if (ambito === 'carrera') return mios.carreras.has(id);
    if (ambito === 'dictado') return mios.dictados.has(id);
    return mios.comisiones.has(id);
  };

  /** Equivale a `perfiles_del_alcance()` + perfil activo: quien puede ser responsable. */
  const esResponsableValido = (usuario: string): boolean => {
    const candidato = perfiles.find((p) => p.user_id === usuario);
    if (candidato?.activo !== true) return false;
    if (admin || usuario === ctx.usuarioId || candidato.rol === 'admin' || mios === null) return true;
    const suyos = alcanzadosDe(usuario);
    const dictadosVisibles = new Set<string>([...mios.dictados, ...[...mios.comisiones].map((c) => comisionDictado.get(c) ?? '')]);
    return (
      [...suyos.comisiones].some((c) => mios.comisiones.has(c)) ||
      [...suyos.dictados].some((d) => dictadosVisibles.has(d)) ||
      [...suyos.carreras].some((c) => [...dictadosVisibles].some((d) => dictadoCarrera.get(d) === c))
    );
  };

  /** Código de `verificar_gestion()`: `null` si todo está bien. */
  const verificar = (): string | null => (!activo ? 'SIN_PERFIL' : !capacidades.has('gestion_escribir') ? 'SIN_PERMISO' : null);

  return { tieneAlcance, esResponsableValido, verificar };
}

function aplicarGestion(
  ctx: ContextoRpcDemo,
  a: ReturnType<typeof acceso>,
  alertaId: unknown,
  cambios: unknown,
  nota: unknown,
): Exito | Falla {
  const alertas = ctx.tabla('alerta') as AlertaGestion[];
  const alerta = typeof alertaId === 'string' ? alertas.find((x) => x.id === alertaId) : undefined;
  if (alerta === undefined || !a.tieneAlcance(alerta.ambito, alerta.ambito_id)) return falla('ALERTA_NO_ENCONTRADA');
  if (typeof cambios !== 'object' || cambios === null || Array.isArray(cambios)) return falla('CAMBIO_VACIO');
  const c = cambios as Record<string, unknown>;
  const hayEstado = 'estado' in c;
  const hayResp = 'responsable_id' in c;
  const hayNotas = 'notas' in c;
  if (!(hayEstado || hayResp || hayNotas)) return falla('CAMBIO_VACIO');

  let estado: string | undefined;
  if (hayEstado) {
    if (typeof c.estado !== 'string' || !(ESTADOS as readonly string[]).includes(c.estado)) return falla('ESTADO_INVALIDO');
    estado = c.estado;
  }
  let responsable: string | null = null;
  if (hayResp) {
    if (c.responsable_id === null) responsable = null;
    else if (typeof c.responsable_id === 'string' && UUID.test(c.responsable_id)) {
      responsable = c.responsable_id;
      if (!a.esResponsableValido(responsable)) return falla('RESPONSABLE_INVALIDO');
    } else return falla('RESPONSABLE_INVALIDO');
  }
  let notas: string | null = null;
  if (hayNotas) {
    if (c.notas === null) notas = null;
    else if (typeof c.notas === 'string') notas = c.notas.trim() === '' ? null : c.notas.trim();
    else return falla('NOTAS_INVALIDAS');
  }

  const partes: string[] = [];
  if (estado !== undefined) {
    if (!transicionValida(alerta.estado, estado as EstadoAlerta)) return falla('TRANSICION_INVALIDA');
    if (estado === 'abierta' && alertas.some((o) => o.clave === alerta.clave && o.id !== alerta.id && (o.estado === 'abierta' || o.estado === 'en_revision'))) {
      return falla('ALERTA_VIGENTE_DUPLICADA');
    }
    partes.push(`Estado: ${alerta.estado} → ${estado}`);
  }
  if (hayResp && responsable !== alerta.responsable_id) {
    partes.push(responsable === null ? 'Responsable quitado' : alerta.responsable_id === null ? 'Responsable asignado' : 'Responsable cambiado');
  }
  if (hayNotas && notas !== alerta.notas) partes.push('Notas actualizadas');
  if (partes.length === 0) return falla('CAMBIO_VACIO');

  const ahora = new Date();
  if (estado !== undefined) {
    alerta.estado = estado as AlertaGestion['estado'];
    alerta.cerrada_en = estado === 'resuelta' || estado === 'descartada' ? ahora.toISOString() : estado === 'abierta' ? null : alerta.cerrada_en;
    alerta.cerrada_automaticamente = false;
  }
  if (hayResp) alerta.responsable_id = responsable;
  if (hayNotas) alerta.notas = notas;

  const bitacora = ctx.tabla('bitacora') as EntradaBitacora[];
  const base = { ambito: alerta.ambito, ambito_id: alerta.ambito_id, fecha: diaLocal(ahora.toISOString()), autor_id: ctx.usuarioId, alerta_id: alerta.id, creado_en: ahora.toISOString() };
  bitacora.push({ id: crypto.randomUUID(), ...base, texto: partes.join('; '), automatica: true });
  const textoNota = typeof nota === 'string' ? nota.trim() : '';
  if (textoNota !== '') bitacora.push({ id: crypto.randomUUID(), ...base, texto: textoNota, automatica: false });
  return { ok: true, alerta: structuredClone(alerta) };
}

function gestionarAlerta(args: Record<string, unknown>, ctx: ContextoRpcDemo): unknown {
  const a = acceso(ctx);
  const codigo = a.verificar();
  if (codigo !== null) return falla(codigo);
  return aplicarGestion(ctx, a, args.p_alerta, args.p_cambios, args.p_nota);
}

function gestionarAlertas(args: Record<string, unknown>, ctx: ContextoRpcDemo): unknown {
  const a = acceso(ctx);
  const codigo = a.verificar();
  if (codigo !== null) return falla(codigo);
  const pedidas = args.p_alertas;
  if (!Array.isArray(pedidas) || pedidas.length === 0) return falla('LOTE_VACIO');
  if (pedidas.length > LIMITE_LOTE) return falla('LOTE_DEMASIADO_GRANDE');
  const ids = [...new Set(pedidas as unknown[])];

  // Todo o nada: se guarda lo que se podría tocar y se restaura si alguna falla.
  const alertas = ctx.tabla('alerta') as AlertaGestion[];
  const respaldo = new Map(alertas.filter((x) => ids.includes(x.id)).map((x) => [x.id, structuredClone(x)]));
  const bitacora = ctx.tabla('bitacora');
  const largo = bitacora.length;
  const aplicadas: AlertaGestion[] = [];
  for (const id of ids) {
    const r = aplicarGestion(ctx, a, id, args.p_cambios, args.p_nota);
    if (!r.ok) {
      for (const original of respaldo.values()) {
        const viva = alertas.find((x) => x.id === original.id);
        if (viva !== undefined) Object.assign(viva, original);
      }
      bitacora.length = largo;
      return { ok: false, codigo: r.codigo, alerta: typeof id === 'string' ? id : undefined };
    }
    aplicadas.push(r.alerta);
  }
  return { ok: true, alertas: aplicadas };
}

// El build real fija `VITE_MODO` en '' y descarta este registro al compilar.
if (import.meta.env.VITE_MODO !== '') {
  registrarRpcDemo('gestionar_alerta', gestionarAlerta);
  registrarRpcDemo('gestionar_alertas', gestionarAlertas);
}
