import { describe, expect, it } from 'vitest';

import type { Alerta, IndicadorComision } from '../../datos/tipos';
import { alertasDeSeleccion, nivelDesercion, nivelEntregas, resumirIndicadores, serieSemanal, textoMedidaAlerta } from './logica';

function indicador(parcial: Partial<IndicadorComision> & { comision_id: string; fecha: string }): IndicadorComision {
  return {
    id: `${parcial.comision_id}-${parcial.fecha}`,
    snapshot_id: null,
    fecha_corte: null,
    matriculados: 0,
    activos: 0,
    en_riesgo: 0,
    inactivos: 0,
    bajas: 0,
    sin_dato_acceso: 0,
    base_inicial: null,
    desertores: null,
    base_tardia: null,
    tasa_desercion: null,
    entregas_esperadas: null,
    entregas_hechas: null,
    entregas_al_dia: null,
    correccion_pendiente: null,
    espera_max_dias: null,
    frescura_horas: null,
    ...parcial,
  };
}

describe('niveles', () => {
  it('la deserción es crítica desde el 15 % exacto y de aviso desde el 10 % exacto', () => {
    expect(nivelDesercion(0.15)).toBe('critica');
    expect(nivelDesercion(3 / 20)).toBe('critica');
    expect(nivelDesercion(0.1499)).toBe('aviso');
    expect(nivelDesercion(0.1)).toBe('aviso');
    expect(nivelDesercion(0.0999)).toBe('ok');
    expect(nivelDesercion(null)).toBeNull();
  });

  it('respeta los umbrales propios del dictado', () => {
    expect(nivelDesercion(0.12, { aviso: 0.05, critica: 0.12 })).toBe('critica');
  });

  it('las entregas bajas son aviso por debajo del 50 % y críticas por debajo del 25 %', () => {
    expect(nivelEntregas(0.8)).toBe('ok');
    expect(nivelEntregas(0.5)).toBe('ok');
    expect(nivelEntregas(0.49)).toBe('aviso');
    expect(nivelEntregas(0.24)).toBe('critica');
  });
});

describe('resumirIndicadores', () => {
  it('suma los recuentos y calcula la tasa sobre las sumas, no promediando tasas', () => {
    const r = resumirIndicadores([
      indicador({ comision_id: 'a', fecha: '2026-11-20', matriculados: 10, base_inicial: 10, desertores: 1, tasa_desercion: 0.1 }),
      indicador({ comision_id: 'b', fecha: '2026-11-20', matriculados: 30, base_inicial: 30, desertores: 6, tasa_desercion: 0.2 }),
    ]);
    expect(r.matriculados).toBe(40);
    expect(r.tasaDesercion).toBeCloseTo(7 / 40, 12);
  });

  it('sin base de deserción la tasa es nula (no 0 %) y sin entregas esperadas también', () => {
    const r = resumirIndicadores([indicador({ comision_id: 'a', fecha: '2026-11-20', matriculados: 5 })]);
    expect(r.tasaDesercion).toBeNull();
    expect(r.entregasAlDia).toBeNull();
    expect(resumirIndicadores([]).conDatos).toBe(0);
  });

  it('marca la base tardía y toma la mayor espera de corrección', () => {
    const r = resumirIndicadores([
      indicador({ comision_id: 'a', fecha: '2026-11-20', base_tardia: true, espera_max_dias: 3 }),
      indicador({ comision_id: 'b', fecha: '2026-11-20', espera_max_dias: 9.5, correccion_pendiente: 4 }),
    ]);
    expect(r.baseTardia).toBe(true);
    expect(r.esperaMaxDias).toBe(9.5);
    expect(r.correccionPendiente).toBe(4);
  });
});

describe('serieSemanal', () => {
  it('arrastra el último valor de una comisión que no cargó una semana y suma recuentos', () => {
    const serie = [
      indicador({ comision_id: 'a', fecha: '2026-11-02', base_inicial: 10, desertores: 1 }),
      indicador({ comision_id: 'b', fecha: '2026-11-02', base_inicial: 10, desertores: 3 }),
      indicador({ comision_id: 'a', fecha: '2026-11-09', base_inicial: 10, desertores: 2 }),
    ];
    const puntos = serieSemanal(serie, 'desercion');
    expect(puntos.map((p) => p.semana)).toEqual(['2026-11-02', '2026-11-09']);
    expect(puntos[0]?.valor).toBe(20); // 4 de 20
    expect(puntos[1]?.valor).toBe(25); // a=2 y b arrastrada=3: 5 de 20
    expect(puntos[1]?.comisiones).toBe(2);
  });

  it('agrupa por semana (lunes) y no inventa puntos sin datos', () => {
    const serie = [
      indicador({ comision_id: 'a', fecha: '2026-11-05', entregas_esperadas: 10, entregas_hechas: 5 }),
      indicador({ comision_id: 'a', fecha: '2026-11-07', entregas_esperadas: 10, entregas_hechas: 8 }),
    ];
    const puntos = serieSemanal(serie, 'entregas');
    expect(puntos).toHaveLength(1);
    expect(puntos[0]?.valor).toBe(80);
    expect(serieSemanal([], 'entregas')).toEqual([]);
    expect(serieSemanal([indicador({ comision_id: 'a', fecha: '2026-11-05' })], 'desercion')[0]?.valor).toBeNull();
  });
});

describe('alertas', () => {
  it('formatea cada tipo con su unidad', () => {
    expect(textoMedidaAlerta('desercion', 0.1818)).toBe('18,2 %');
    expect(textoMedidaAlerta('sin_datos_frescos', 8)).toBe('8 días');
    expect(textoMedidaAlerta('correccion_demorada', 1)).toBe('1 día');
    expect(textoMedidaAlerta('desercion', null)).toBe('—');
  });

  it('con comisiones elegidas deja solo las alertas de esas comisiones', () => {
    const base = {
      clave: 'k',
      tipo: 'desercion',
      nivel: 'critica',
      valor: 0.2,
      umbral: 0.15,
      estado: 'abierta',
      responsable_id: null,
      notas: null,
      detalle: {},
      abierta_en: '2026-11-20T00:00:00Z',
      cerrada_en: null,
    } as const;
    const alertas: Alerta[] = [
      { ...base, id: '1', ambito: 'comision', ambito_id: 'a' },
      { ...base, id: '2', ambito: 'comision', ambito_id: 'b' },
      { ...base, id: '3', ambito: 'dictado', ambito_id: 'a' },
    ];
    expect(alertasDeSeleccion(alertas, []).map((a) => a.id)).toEqual(['1', '2', '3']);
    expect(alertasDeSeleccion(alertas, ['a']).map((a) => a.id)).toEqual(['1']);
  });
});
