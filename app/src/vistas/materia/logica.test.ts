import { describe, expect, it } from 'vitest';

import type { Actividad, Comision, IndicadorComision, Inscripcion, Resultado } from '../../datos/tipos';
import { avanceDelCurso, calcularCurva, claveCurva, entregasDeActividad, filasComparativa, filasDeActividades } from './logica';

const AHORA = new Date('2026-11-21T13:00:00Z');

function actividad(id: string, vence: string | null, extra: Partial<Actividad> = {}): Actividad {
  return {
    id,
    dictado_id: 'd',
    cmid: 1,
    modulo: 'assign',
    titulo: `Actividad ${id}`,
    seccion: null,
    vence,
    nota_max: 100,
    escala: null,
    visible: true,
    clave: null,
    tipo: 'tp',
    obligatoria: true,
    aprobacion_min: null,
    aprobacion_etiquetas: null,
    incluida: true,
    clasificada: true,
    ...extra,
  };
}

const inscripcion = (id: string, comision: string, estado: 'activa' | 'baja' = 'activa'): Inscripcion => ({
  id,
  alumno_id: id,
  comision_id: comision,
  estado,
  motivo_baja: null,
  baja_en: null,
  primera_vez_visto: '2026-08-01T00:00:00Z',
  ultima_vez_visto: '2026-11-20T00:00:00Z',
});

const resultado = (inscripcionId: string, actividadId: string, entrega: Resultado['entrega'] = 'entregada'): Resultado => ({
  id: `${inscripcionId}-${actividadId}`,
  inscripcion_id: inscripcionId,
  actividad_id: actividadId,
  comision_id: 'x',
  entrega,
  entregada_en: null,
  correccion: 'no_aplica',
  nota: null,
  nota_texto: null,
  calificada_en: null,
  snapshot_id: 's',
});

describe('calcularCurva', () => {
  const actividades = [
    actividad('a2', '2026-11-10T00:00:00Z'),
    actividad('a1', '2026-10-01T00:00:00Z'),
    actividad('futura', '2026-12-01T00:00:00Z'),
    actividad('excluida', '2026-10-05T00:00:00Z', { incluida: false }),
    actividad('oculta', '2026-10-06T00:00:00Z', { visible: false }),
    actividad('sinfecha', null),
  ];
  const inscripciones = [inscripcion('i1', 'c1'), inscripcion('i2', 'c1'), inscripcion('i3', 'c1', 'baja'), inscripcion('i4', 'c2')];
  const resultados = [
    resultado('i1', 'a1'),
    resultado('i2', 'a1', 'borrador'),
    resultado('i3', 'a1'),
    resultado('i4', 'a1'),
    resultado('i1', 'a2'),
  ];

  const curva = calcularCurva({ actividades, inscripciones, resultados, comisiones: ['c1', 'c2'], ahora: AHORA });

  it('toma solo actividades incluidas y visibles, por vencimiento (las sin fecha al final)', () => {
    expect(curva.actividades.map((a) => a.id)).toEqual(['a1', 'a2', 'futura', 'sinfecha']);
  });

  it('el porcentaje es sobre matriculados activos: las bajas y los borradores no cuentan', () => {
    expect(curva.activos.get('c1')).toBe(2);
    expect(curva.valores.get(claveCurva('a1', 'c1'))).toBe(50);
    expect(curva.valores.get(claveCurva('a1', 'c2'))).toBe(100);
    expect(curva.valores.get(claveCurva('a2', 'c1'))).toBe(50);
    expect(curva.valores.get(claveCurva('a2', 'c2'))).toBe(0);
  });

  it('una actividad que no venció (o sin fecha) no tiene valor: no es 0 %', () => {
    expect(curva.valores.get(claveCurva('futura', 'c1'))).toBeNull();
    expect(curva.valores.get(claveCurva('sinfecha', 'c1'))).toBeNull();
  });

  it('suma recuentos para varias comisiones y devuelve nulo si no vencía', () => {
    expect(entregasDeActividad(curva, 'a1', ['c1', 'c2'])).toBeCloseTo((2 / 3) * 100, 10);
    expect(entregasDeActividad(curva, 'a1', ['c2'])).toBe(100);
    expect(entregasDeActividad(curva, 'futura', ['c1'])).toBeNull();
  });

  it('marca las incluidas sin clasificar en la etiqueta', () => {
    const c = calcularCurva({
      actividades: [actividad('z', '2026-10-01T00:00:00Z', { clasificada: false })],
      inscripciones: [],
      resultados: [],
      comisiones: [],
      ahora: AHORA,
    });
    expect(c.actividades[0]?.etiqueta).toBe('Actividad z (sin clasificar)');
  });
});

describe('avanceDelCurso', () => {
  it('cuenta vencidas sobre las incluidas y visibles', () => {
    const avance = avanceDelCurso(
      [
        actividad('a', '2026-10-01T00:00:00Z'),
        actividad('b', '2026-12-01T00:00:00Z'),
        actividad('c', null),
        actividad('d', '2026-10-01T00:00:00Z', { incluida: false }),
      ],
      AHORA,
    );
    expect(avance).toEqual({ total: 3, vencidas: 1, sinFecha: 1, fraccion: 1 / 3 });
    expect(avanceDelCurso([], AHORA).fraccion).toBeNull();
  });
});

describe('filasComparativa', () => {
  const comisiones: Comision[] = ['Comisión 10', 'Comisión 2', 'Comisión 1'].map((nombre, i) => ({
    id: `c${String(i)}`,
    dictado_id: 'd',
    moodle_group_id: i,
    nombre,
    estado: 'activa',
  }));
  const base = {
    id: 'i',
    fecha: '2026-11-20',
    snapshot_id: null,
    fecha_corte: null,
    activos: 0,
    inactivos: 0,
    bajas: 0,
    sin_dato_acceso: 0,
    base_inicial: null,
    desertores: null,
    base_tardia: null,
    entregas_esperadas: null,
    entregas_hechas: null,
    entregas_al_dia: null,
    correccion_pendiente: null,
    espera_max_dias: null,
    frescura_horas: null,
  };
  // c0 = «Comisión 10», c1 = «Comisión 2» y c2 = «Comisión 1» (sin indicador).
  const ultimos = new Map<string, IndicadorComision>([
    ['c0', { ...base, comision_id: 'c0', matriculados: 20, en_riesgo: 2, tasa_desercion: 0.05 }],
    ['c1', { ...base, comision_id: 'c1', matriculados: 20, en_riesgo: 6, tasa_desercion: 0.2 }],
  ]);

  it('por omisión ordena por nombre natural, sin posiciones, y deja «sin datos» en nulo', () => {
    const filas = filasComparativa(comisiones, ultimos, 'desercion', 'nombre');
    expect(filas.map((f) => f.nombre)).toEqual(['Comisión 1', 'Comisión 2', 'Comisión 10']);
    expect(filas.map((f) => f.valor)).toEqual([null, 20, 5]);
    expect(Object.keys(filas[0] ?? {})).not.toContain('posicion');
  });

  it('el orden por valor solo se aplica si se pide y deja los sin datos al final', () => {
    expect(filasComparativa(comisiones, ultimos, 'desercion', 'valor').map((f) => f.nombre)).toEqual([
      'Comisión 2',
      'Comisión 10',
      'Comisión 1',
    ]);
  });

  it('la medida de riesgo es la proporción de matriculados en riesgo', () => {
    expect(filasComparativa(comisiones, ultimos, 'riesgo', 'nombre').map((f) => f.valor)).toEqual([null, 30, 10]);
  });
});

describe('filasDeActividades', () => {
  it('distingue incluida, excluida y sin clasificar y marca las ocultas', () => {
    const filas = filasDeActividades([
      actividad('a', '2026-10-01T00:00:00Z'),
      actividad('b', '2026-10-02T00:00:00Z', { incluida: false }),
      actividad('c', '2026-10-03T00:00:00Z', { incluida: false, clasificada: false }),
      actividad('d', '2026-10-04T00:00:00Z', { visible: false }),
    ]);
    expect(filas.map((f) => f.estado)).toEqual(['incluida', 'excluida', 'sin_clasificar', 'incluida']);
    expect(filas.map((f) => f.oculta)).toEqual([false, false, false, true]);
  });
});
