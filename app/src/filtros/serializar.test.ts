import { describe, expect, it } from 'vitest';

import {
  codificarLista,
  decodificarLista,
  escribirParametros,
  esClaveDeSeleccion,
  leerParametros,
  sinSelecciones,
} from './serializar';
import { filtrosDesdeParametros, parametrosConFiltros } from './useFiltros';
import { FILTROS_VACIOS } from './tipos';
import { alternarSeleccion, crearPredicado, parametrosConSeleccion, seleccionDesdeParametros } from './useSeleccionCruzada';

describe('serialización de parámetros del hash', () => {
  it('ida y vuelta de listas con comas, ampersands, almohadillas y acentos dentro de los valores', () => {
    const valores = ['TUP', 'a,b', 'c&d=e', '#raro', 'Programación III', '100%'];
    const url = escribirParametros(new Map([['comision', codificarLista(valores)]]));
    expect(url).not.toContain(' ');
    expect(url.startsWith('?comision=')).toBe(true);
    expect(decodificarLista(leerParametros(url).get('comision'))).toEqual(valores);
  });

  it('los valores múltiples van separados por coma y legibles en la URL', () => {
    expect(escribirParametros(new Map([['carrera', codificarLista(['TUP', 'LIC'])]]))).toBe('?carrera=TUP,LIC');
  });

  it('quita vacíos y repetidos y tolera escapes mal formados', () => {
    expect(decodificarLista('a,,b,a')).toEqual(['a', 'b']);
    expect(decodificarLista('%E0%A4%A')).toEqual(['%E0%A4%A']);
    expect(decodificarLista(undefined)).toEqual([]);
    expect(leerParametros('?').size).toBe(0);
    expect(leerParametros('?a=1&&b').get('b')).toBe('');
  });

  it('todos los filtros y las fechas sobreviven a la ida y vuelta por la URL', () => {
    const valores = {
      ...FILTROS_VACIOS,
      carrera: ['TUP'],
      campus: ['sede-a', 'sede-b'],
      periodo: ['2026-2C'],
      materia: ['PROG1'],
      comision: ['id-1', 'id,2'],
      docente: ['501'],
      tipo: ['tp', 'parcial'],
      desde: '2026-09-01',
      hasta: '2026-11-30',
    };
    const url = escribirParametros(parametrosConFiltros(new Map(), valores));
    expect(filtrosDesdeParametros(leerParametros(url))).toEqual(valores);
  });

  it('aplicar filtros conserva las selecciones y los parámetros ajenos', () => {
    const base = leerParametros('?x.comision=abc&otro=1&carrera=VIEJA');
    const url = escribirParametros(parametrosConFiltros(base, { ...FILTROS_VACIOS, carrera: ['TUP'] }));
    expect(url).toBe('?x.comision=abc&otro=1&carrera=TUP');
  });

  it('las selecciones usan el prefijo x. y se descartan con sinSelecciones', () => {
    expect(esClaveDeSeleccion('x.comision')).toBe(true);
    expect(esClaveDeSeleccion('x.')).toBe(false);
    expect(esClaveDeSeleccion('carrera')).toBe(false);
    expect(sinSelecciones('?carrera=TUP&x.comision=a,b&x.estado=en_riesgo&periodo=2026-2C')).toBe('?carrera=TUP&periodo=2026-2C');
    expect(sinSelecciones('?x.a=1')).toBe('');
  });
});

describe('selección cruzada pura', () => {
  it('alternar reemplaza, suma con modificador y quita al repetir', () => {
    let s = alternarSeleccion({}, 'comision', 'C3');
    expect(s).toEqual({ comision: ['C3'] });
    s = alternarSeleccion(s, 'comision', 'C4');
    expect(s).toEqual({ comision: ['C4'] });
    s = alternarSeleccion(s, 'comision', 'C1', { sumar: true });
    expect(s).toEqual({ comision: ['C4', 'C1'] });
    s = alternarSeleccion(s, 'comision', 'C4');
    expect(s).toEqual({ comision: ['C1'] });
    s = alternarSeleccion(s, 'comision', 'C1');
    expect(s).toEqual({});
  });

  it('ida y vuelta de la selección por la URL con valores que contienen comas', () => {
    const seleccion = { comision: ['a,b', 'c'], estado: ['en_riesgo'] };
    const url = escribirParametros(parametrosConSeleccion(new Map(), seleccion));
    expect(seleccionDesdeParametros(leerParametros(url))).toEqual(seleccion);
  });

  it('el predicado cruza dimensiones con Y y cada elemento no se filtra a sí mismo', () => {
    const seleccion = { materia: ['PROG1'], estado: ['en_riesgo'] };
    const filas = [
      { materia: 'PROG1', estado: 'en_riesgo', n: 1 },
      { materia: 'PROG1', estado: 'activo', n: 2 },
      { materia: 'PROG2', estado: 'en_riesgo', n: 3 },
      { materia: 'PROG2', estado: 'activo', n: 4 },
    ];
    expect(filas.filter(crearPredicado(seleccion)).map((f) => f.n)).toEqual([1]);
    // El gráfico de materias aplica solo la selección de estado; el de estados, solo la de materia.
    expect(filas.filter(crearPredicado(seleccion, 'materia')).map((f) => f.n)).toEqual([1, 3]);
    expect(filas.filter(crearPredicado(seleccion, 'estado')).map((f) => f.n)).toEqual([1, 2]);
    expect(filas.filter(crearPredicado({})).length).toBe(4);
  });

  it('el predicado no acepta filas sin valor en la dimensión seleccionada', () => {
    expect(crearPredicado({ materia: ['PROG1'] })({ otra: 'x' })).toBe(false);
    expect(crearPredicado({ n: ['3'] })({ n: 3 })).toBe(true);
  });
});
