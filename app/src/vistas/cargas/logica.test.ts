import { describe, expect, it } from 'vitest';

import type { ComisionCompleta } from '../../datos/consultas';
import { claveCelda } from '../../ui';
import { construirCobertura, rangoDeSemanas, resumenDeCarga, semanaDe } from './logica';

describe('semanaDe y rangoDeSemanas', () => {
  it('usa el día de calendario de Mendoza: un corte a la 1:00 UTC del lunes cae en la semana anterior', () => {
    expect(semanaDe('2026-11-16T01:00:00Z')).toBe('2026-11-09');
    expect(semanaDe('2026-11-16T03:00:00Z')).toBe('2026-11-16');
  });

  it('el rango cubre de lunes a domingo de las semanas elegidas', () => {
    expect(rangoDeSemanas(['2026-11-16', '2026-11-02'])).toEqual({ desde: '2026-11-02', hasta: '2026-11-22' });
    expect(rangoDeSemanas([])).toBeNull();
  });
});

describe('resumenDeCarga', () => {
  it('lee defensivamente: con un resumen vacío o raro no falla', () => {
    expect(resumenDeCarga({ resumen: {}, estado: 'aplicado' })).toBe('—');
    expect(resumenDeCarga({ resumen: {}, estado: 'rechazado' })).toBe('No se aplicó nada');
    expect(resumenDeCarga({ resumen: { alumnos: 'x', resultados: null }, estado: 'aplicado' })).toBe('—');
  });

  it('resume alumnos, resultados, actividades sin clasificar y avisos', () => {
    const texto = resumenDeCarga({
      resumen: {
        alumnos: { total: 19, nuevos: 1, bajas_nuevas: 0 },
        resultados: { cambiados: 16, nuevos: 0 },
        actividades: { sin_clasificar: 2 },
        avisos: [{}],
      },
      estado: 'aplicado',
    });
    expect(texto).toBe('19 alumnos (1 nuevo, 0 bajas) · 16 resultados cambiados, 0 nuevos · 2 actividades sin clasificar · 1 aviso');
  });
});

describe('construirCobertura', () => {
  const comision = (
    id: string,
    nombre: string,
    estado: 'activa' | 'cerrada',
    periodo = { inicio: '2026-08-01', fin: '2026-12-20' },
  ): ComisionCompleta =>
    ({
      comision: { id, dictado_id: 'd', moodle_group_id: 1, nombre, estado },
      dictado: { umbrales: {} },
      materia: { codigo: 'PROG1' },
      periodo,
    }) as unknown as ComisionCompleta;
  const ahora = new Date('2026-11-21T13:00:00Z');

  it('cuenta los cortes por semana, marca desactualizadas y no inventa semanas posteriores al cierre', () => {
    const r = construirCobertura({
      comisiones: [comision('a', 'Comisión 1', 'activa'), comision('b', 'Comisión 2', 'activa'), comision('c', 'Comisión 3', 'cerrada')],
      cortes: [
        { id: '1', comision_id: 'a', fecha_corte: '2026-11-13T13:00:00Z' },
        { id: '2', comision_id: 'a', fecha_corte: '2026-11-20T13:00:00Z' },
        { id: '3', comision_id: 'b', fecha_corte: '2026-11-06T13:00:00Z' },
        { id: '4', comision_id: 'c', fecha_corte: '2026-11-06T13:00:00Z' },
      ],
      ahora,
    });
    expect(r.columnas.map((c) => c.id)).toEqual(['2026-11-02', '2026-11-09', '2026-11-16']);
    expect(r.celdas[claveCelda('a', '2026-11-09')]).toMatchObject({ valor: 1, nivel: 'ok' });
    expect(r.celdas[claveCelda('a', '2026-11-16')]).toMatchObject({ valor: 1 });
    expect(r.celdas[claveCelda('b', '2026-11-16')]).toMatchObject({ valor: 0, nivel: 'aviso' });
    // Una comisión cerrada no tiene celdas después de su último corte.
    expect(r.celdas[claveCelda('c', '2026-11-09')]).toBeUndefined();
    expect(r.celdas[claveCelda('c', '2026-11-02')]).toMatchObject({ valor: 1 });
    expect(r.desactualizadas.map((d) => d.comisionId)).toEqual(['b']);
    expect(r.filas.find((f) => f.id === 'b')?.etiqueta).toContain('desactualizada');
    expect(r.filas.find((f) => f.id === 'a')?.etiqueta).not.toContain('desactualizada');
  });

  it('una comisión que nunca cargó figura desactualizada sin fecha', () => {
    const r = construirCobertura({ comisiones: [comision('a', 'Comisión 1', 'activa')], cortes: [], ahora });
    expect(r.desactualizadas).toEqual([{ comisionId: 'a', nombre: 'PROG1 · Comisión 1', ultimoCorte: null }]);
    expect(r.columnas).toHaveLength(1);
  });
});
