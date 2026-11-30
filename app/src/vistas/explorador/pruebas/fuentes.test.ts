import { describe, expect, it } from 'vitest';

import { camposDe, medidasDe, dimensionesDe } from '../fuentes/campos';
import { Codificador } from '../fuentes/codificacion';
import { derivarVencimiento, diasDeEntrega, diaDeInstante, semanaIsoDeDia } from '../fuentes/derivadas';
import { CLAVE_INTERNA, FUENTES, SIN_DATO } from '../fuentes/tipos';
import type { FilaPlana } from '../fuentes/tipos';
import { entornoDeFuente, fuenteDelSeed } from './ayudasExplorador';

const entorno = entornoDeFuente();
const { seed } = entorno;

describe('derivadas de fechas (hora de Mendoza, semana ISO 8601)', () => {
  it('semana ISO en los límites de año y de semana', () => {
    expect(semanaIsoDeDia('2026-01-01')).toBe('2026-W01'); // jueves
    expect(semanaIsoDeDia('2025-12-29')).toBe('2026-W01'); // lunes de la semana 1 de 2026
    expect(semanaIsoDeDia('2026-12-31')).toBe('2026-W53');
    expect(semanaIsoDeDia('2027-01-01')).toBe('2026-W53'); // viernes: todavía la semana 53 de 2026
    expect(semanaIsoDeDia('2027-01-03')).toBe('2026-W53'); // domingo
    expect(semanaIsoDeDia('2027-01-04')).toBe('2027-W01'); // lunes
    expect(semanaIsoDeDia('2026-11-02')).toBe('2026-W45');
    expect(semanaIsoDeDia('2026-11-01')).toBe('2026-W44'); // domingo
    expect(semanaIsoDeDia('no es una fecha')).toBeNull();
  });

  it('el día y la semana salen de la hora de Mendoza (UTC-3), no de UTC', () => {
    // Domingo 1/11 a las 23:30 en Mendoza es lunes 2/11 a las 02:30 UTC.
    expect(diaDeInstante('2026-11-02T02:30:00Z')).toBe('2026-11-01');
    const v = derivarVencimiento('2026-11-02T02:30:00Z');
    expect(v.semana).toBe('2026-W44');
    expect(v.mes).toBe('2026-11');
    // Un minuto después de la medianoche local el día cambia.
    expect(diaDeInstante('2026-11-02T03:00:00Z')).toBe('2026-11-02');
    expect(derivarVencimiento('2026-11-02T03:00:00Z').semana).toBe('2026-W45');
  });

  it('el mes cambia con la medianoche de Mendoza', () => {
    expect(derivarVencimiento('2026-12-01T02:59:00Z').mes).toBe('2026-11'); // 30/11 23:59 local
    expect(derivarVencimiento('2026-12-01T03:00:00Z').mes).toBe('2026-12');
    expect(derivarVencimiento(null)).toEqual({ dia: null, semana: null, mes: null, instante: null });
  });

  it('días de entrega: negativos si entregó antes del vencimiento', () => {
    const vence = Date.parse('2026-10-09T02:59:00Z');
    expect(diasDeEntrega('2026-10-09T02:59:00Z', vence)).toBe(0);
    expect(diasDeEntrega('2026-10-10T02:59:00Z', vence)).toBe(1);
    expect(diasDeEntrega('2026-10-08T14:59:00Z', vence)).toBe(-0.5);
    expect(diasDeEntrega(null, vence)).toBeNull();
    expect(diasDeEntrega('2026-10-10T02:59:00Z', null)).toBeNull();
  });
});

describe('codificación en enteros por categoría', () => {
  it('cada categoría recibe un entero estable y el texto compartido', () => {
    const c = new Codificador();
    expect(c.codificar('tipo', 'tp').codigo).toBe(0);
    expect(c.codificar('tipo', 'parcial').codigo).toBe(1);
    expect(c.codificar('tipo', 'tp').codigo).toBe(0);
    expect(c.codificar('otro', 'x').codigo).toBe(0);
    expect(c.decodificar('tipo', 1)).toBe('parcial');
    expect(c.cantidad('tipo')).toBe(2);
    expect(c.decodificar('tipo', 9)).toBeUndefined();
  });
});

describe('fuente resultados: aplanado contra el seed', () => {
  const fuente = fuenteDelSeed('resultados', entorno);
  const incluidas = new Set(seed.tablas.actividad.filter((a) => a.incluida).map((a) => a.id));
  const esperadas = seed.tablas.resultado.filter((r) => incluidas.has(r.actividad_id));

  it('una fila por inscripción y actividad incluida', () => {
    expect(fuente.filas).toHaveLength(esperadas.length);
    expect(fuente.filas.length).toBeGreaterThan(2000);
    // Los tres dictados del seed comparten la fecha del último corte.
    expect(fuente.cortes).toHaveLength(1);
    expect(fuente.comisionesConDatos).toEqual(new Set(esperadas.map((r) => r.comision_id)));
  });

  it('la suma de notas y los conteos coinciden con el seed', () => {
    const sumaSeed = esperadas.reduce((s, r) => s + (r.nota ?? 0), 0);
    const sumaPlana = fuente.filas.reduce((s, f) => s + (typeof f.nota === 'number' ? f.nota : 0), 0);
    expect(sumaPlana).toBeCloseTo(sumaSeed, 6);
    const entregadas = esperadas.filter((r) => r.entrega === 'entregada').length;
    expect(fuente.filas.filter((f) => f.entrega === 'Entregada')).toHaveLength(entregadas);
  });

  it('cada resultado conserva sus dimensiones y medidas derivadas', () => {
    const actividadPorId = new Map(seed.tablas.actividad.map((a) => [a.id, a]));
    const conVencimiento = esperadas.find((r) => r.entrega === 'entregada' && actividadPorId.get(r.actividad_id)?.vence != null);
    expect(conVencimiento).toBeDefined();
    const r = conVencimiento;
    if (r === undefined) return;
    const actividad = actividadPorId.get(r.actividad_id);
    const fila = fuente.filas.find((f) => f.nota === r.nota && f.dias_entrega !== null && f.tipo_actividad === actividad?.tipo);
    expect(fila).toBeDefined();
    const idx = esperadas.filter((x) => x.entrega === 'entregada').indexOf(r);
    expect(idx).toBeGreaterThanOrEqual(0);
    // Valores derivados de la actividad, comprobados contra el cálculo directo.
    const v = derivarVencimiento(actividad?.vence ?? null);
    const mismas = fuente.filas.filter((f) => f.actividad === `${String(f.materia)} · ${actividad?.titulo ?? ''}`);
    expect(mismas.length).toBeGreaterThan(0);
    for (const m of mismas) {
      expect(m.semana_vencimiento).toBe(v.semana ?? SIN_DATO);
      expect(m.mes_vencimiento).toBe(v.mes ?? SIN_DATO);
      expect(m.vence).toBe(v.dia ?? SIN_DATO);
    }
  });

  it('los días de entrega salen de entrega menos vencimiento', () => {
    const actividadPorId = new Map(seed.tablas.actividad.map((a) => [a.id, a]));
    const r = esperadas.find((x) => x.entrega === 'entregada' && x.entregada_en !== null && actividadPorId.get(x.actividad_id)?.vence != null);
    if (r === undefined) throw new Error('El seed no tiene entregas con vencimiento');
    const vence = Date.parse(actividadPorId.get(r.actividad_id)?.vence ?? '');
    const dias = diasDeEntrega(r.entregada_en, vence);
    expect(dias).not.toBeNull();
    // Hay al menos una fila con exactamente ese valor entre las entregadas del mismo tipo de actividad.
    expect(fuente.filas.some((f) => f.dias_entrega === dias && f.entrega === 'Entregada')).toBe(true);
    // Las filas sin entrega no tienen días de entrega.
    expect(fuente.filas.filter((f) => f.entrega === 'Sin entrega').every((f) => f.dias_entrega === null)).toBe(true);
  });

  it('aprobada, entregada y a tiempo respetan las reglas de cada actividad', () => {
    for (const f of fuente.filas) {
      if (f.aprobada === 'Sí') expect(f.es_aprobada).toBe(1);
      else if (f.aprobada === 'No') expect(f.es_aprobada).toBe(0);
      else expect(f.es_aprobada).toBeNull();
      if (f.entrega === 'No aplica') expect(f.es_entregada).toBeNull();
      if (f.entrega === 'Entregada') expect(f.es_entregada).toBe(1);
      if (f.es_a_tiempo !== null) expect(f.entrega).toBe('Entregada');
      // Nunca hay dimensiones nulas: lo que falta es «(sin dato)».
      for (const campo of dimensionesDe('resultados')) expect(f[campo.id]).not.toBeNull();
    }
    expect(fuente.filas.some((f) => f.aprobada === 'Sí')).toBe(true);
    expect(fuente.filas.some((f) => f.aprobada === 'No')).toBe(true);
  });

  it('el estado del alumno viene de la clasificación guardada del último corte', () => {
    const estados = new Set(fuente.filas.map((f) => f.estado_alumno));
    expect([...estados].every((e) => ['Activo', 'En riesgo', 'Inactivo', 'Baja', 'Sin clasificar', 'Sin dato de acceso'].includes(String(e)))).toBe(true);
    expect(estados.size).toBeGreaterThan(1);
  });

  it('las categorías de cada dimensión salen en orden de presentación', () => {
    expect(fuente.categorias.tipo_actividad?.slice(0, 2)).toEqual(['tp', 'parcial']);
    expect(fuente.categorias.entrega).toEqual(expect.arrayContaining(['Entregada', 'Sin entrega']));
    expect(fuente.categorias.materia?.length).toBe(3);
  });
});

describe('fuentes alumnos e indicadores', () => {
  it('alumnos: una fila por inscripción con el estado del último corte', () => {
    const fuente = fuenteDelSeed('alumnos', entorno);
    expect(fuente.filas).toHaveLength(seed.tablas.inscripcion.length);
    const entregadas = seed.tablas.estado_alumno.reduce((s, e) => s + e.entregadas, 0);
    expect(fuente.filas.reduce((s, f) => s + (typeof f.entregadas === 'number' ? f.entregadas : 0), 0)).toBe(entregadas);
    const enRiesgo = seed.tablas.estado_alumno.filter((e) => e.clasificacion === 'en_riesgo').length;
    expect(fuente.filas.filter((f) => f.estado_alumno === 'En riesgo')).toHaveLength(enRiesgo);
    expect(fuente.filas.filter((f) => f.es_en_riesgo === 1)).toHaveLength(enRiesgo);
  });

  it('indicadores: una fila por comisión y fecha, con la semana ISO de la fecha', () => {
    const fuente = fuenteDelSeed('indicadores', entorno);
    expect(fuente.filas).toHaveLength(seed.tablas.indicador_comision.length);
    const muestra = seed.tablas.indicador_comision[0];
    const fila = fuente.filas.find((f) => f.fecha === muestra?.fecha && f.matriculados === muestra?.matriculados);
    expect(fila?.semana).toBe(semanaIsoDeDia(muestra?.fecha ?? ''));
    expect(fila?.tasa_desercion).toBe(muestra?.tasa_desercion);
  });

  it('solo se incluyen las comisiones que cumplen los filtros globales', () => {
    const una = seed.tablas.comision[0];
    if (una === undefined) throw new Error('Sin comisiones');
    const restringido = { ...entorno.contexto, comisionIds: new Set([una.id]) };
    const fuente = fuenteDelSeed('resultados', { ...entorno, contexto: restringido });
    expect(fuente.comisionesConDatos).toEqual(new Set([una.id]));
    expect(fuente.filas.length).toBeGreaterThan(0);
    expect(fuente.filas.length).toBeLessThan(fuenteDelSeed('resultados', entorno).filas.length / 5);
  });
});

describe('ninguna fuente identifica a un alumno ni a un docente', () => {
  const PROHIBIDO = /alumno_id|inscripcion_id|moodle_user|moodle_id|user_?id|apellido|nombres?$|email|docente|tutor|dni|documento|legajo/i;
  const apellidos = new Set(seed.tablas.alumno.map((a) => a.apellido.toLowerCase()).filter((a) => a.length >= 4));
  const nombresDocentes = new Set(seed.tablas.docente_comision.map((d) => d.nombre.toLowerCase()));
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  for (const id of FUENTES) {
    describe(id, () => {
      const fuente = fuenteDelSeed(id, entorno);

      it('la lista de campos no tiene identificadores ni dimensión de persona', () => {
        for (const campo of camposDe(id)) {
          expect(`${campo.id} ${campo.etiqueta}`).not.toMatch(PROHIBIDO);
        }
        expect(medidasDe(id).every((c) => c.tipo === 'numero')).toBe(true);
        expect(dimensionesDe(id).length).toBeGreaterThan(4);
      });

      it('las filas solo tienen los campos de la fuente más la clave interna numérica', () => {
        const permitidos = new Set<string>([...camposDe(id).map((c) => c.id), CLAVE_INTERNA]);
        for (const fila of fuente.filas.slice(0, 500)) {
          for (const clave of Object.keys(fila)) expect(permitidos.has(clave), clave).toBe(true);
          expect(typeof fila[CLAVE_INTERNA]).toBe('number');
        }
        // La clave interna es un índice chico, no un identificador del seed.
        const maximo = Math.max(...fuente.filas.map((f: FilaPlana) => Number(f[CLAVE_INTERNA])));
        expect(maximo).toBeLessThan(seed.tablas.inscripcion.length + 1);
      });

      it('ningún valor es un identificador ni coincide con un apellido o un docente del seed', () => {
        const valores = new Set<string>();
        for (const fila of fuente.filas) {
          for (const [clave, valor] of Object.entries(fila)) if (clave !== CLAVE_INTERNA && typeof valor === 'string') valores.add(valor);
        }
        expect(valores.size).toBeGreaterThan(5);
        for (const v of valores) {
          expect(uuid.test(v), v).toBe(false);
          const minuscula = v.toLowerCase();
          expect(nombresDocentes.has(minuscula), v).toBe(false);
          for (const a of apellidos) expect(minuscula.includes(a), `${v} ~ ${a}`).toBe(false);
        }
      });
    });
  }
});
