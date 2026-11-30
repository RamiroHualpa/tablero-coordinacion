import { describe, expect, it } from 'vitest';

import { CODIGOS_DE_AVISO, CODIGOS_DE_ERROR, OPERADORES, validarReglas } from './index';
import type { ActividadCatalogo } from './index';
import { completarActividad } from './pruebas/soporte';

const catalogo: ActividadCatalogo[] = [
  completarActividad({ clave: 'tp_u1', nota_max: 2, aprobacion_etiquetas: ['aprobado'] }),
  completarActividad({ clave: 'tp_u2', nota_max: 100, aprobacion_min: 60 }),
  completarActividad({ clave: 'p1', tipo: 'parcial', nota_max: 100, aprobacion_min: 60 }),
];

function condiciones(si: unknown): unknown {
  return { version: 1, condiciones: [{ id: 'hab', nombre: 'Habilitado', si }] };
}

function codigos(reglas: unknown): string[] {
  return validarReglas(reglas, catalogo).map((h) => h.codigo);
}

describe('validarReglas', () => {
  it('acepta el documento mínimo', () => {
    expect(validarReglas({ version: 1, condiciones: [{ id: 'hab', nombre: 'Hab', si: { aprobada: 'tp_u1' } }] }, catalogo)).toEqual([]);
  });

  it('rechaza una propiedad desconocida en el documento y en la condición, con su ruta', () => {
    const hallazgos = validarReglas(
      { version: 1, extra: true, condiciones: [{ id: 'hab', nombre: 'H', si: { aprobada: 'tp_u1' }, donde: 'x' }] },
      catalogo,
    );
    expect(hallazgos.map((h) => [h.codigo, h.ruta])).toEqual([
      ['nodo_invalido', 'extra'],
      ['nodo_invalido', 'condiciones[0].donde'],
    ]);
  });

  it('informa dos operadores en un nodo con la ruta del nodo', () => {
    const [hallazgo] = validarReglas(condiciones({ todas: [{ aprobada: 'tp_u1', entregada: 'tp_u1' }] }), catalogo);
    expect(hallazgo).toMatchObject({ nivel: 'error', codigo: 'nodo_invalido', ruta: 'condiciones[0].si.todas[0]' });
  });

  it('informa un operador desconocido', () => {
    expect(codigos(condiciones({ casi: 'tp_u1' }))).toEqual(['operador_desconocido']);
  });

  it('informa al_menos con n fuera de rango', () => {
    expect(codigos(condiciones({ al_menos: [3, [{ aprobada: 'tp_u1' }, { aprobada: 'tp_u2' }]] }))).toEqual(['rango_invalido']);
    expect(codigos(condiciones({ al_menos: [1.5, [{ aprobada: 'tp_u1' }]] }))).toEqual(['rango_invalido']);
  });

  it('informa el ciclo con la cadena de ids', () => {
    const hallazgos = validarReglas(
      {
        version: 1,
        condiciones: [
          { id: 'a', nombre: 'A', si: { condicion: 'b' } },
          { id: 'b', nombre: 'B', si: { condicion: 'a' } },
        ],
      },
      catalogo,
    );
    expect(hallazgos).toHaveLength(1);
    expect(hallazgos[0]?.codigo).toBe('ciclo_de_condiciones');
    expect(hallazgos[0]?.mensaje).toContain('a → b → a');
  });

  it('un ciclo de tres condiciones también se detecta', () => {
    const hallazgos = validarReglas(
      {
        version: 1,
        condiciones: [
          { id: 'a', nombre: 'A', si: { condicion: 'b' } },
          { id: 'b', nombre: 'B', si: { condicion: 'c' } },
          { id: 'c', nombre: 'C', si: { todas: [{ aprobada: 'tp_u1' }, { condicion: 'a' }] } },
        ],
      },
      catalogo,
    );
    expect(hallazgos.map((h) => h.codigo)).toEqual(['ciclo_de_condiciones']);
    expect(hallazgos[0]?.mensaje).toContain('a → b → c → a');
  });

  it('acepta una referencia hacia adelante', () => {
    const hallazgos = validarReglas(
      {
        version: 1,
        condiciones: [
          { id: 'a', nombre: 'A', si: { condicion: 'b' } },
          { id: 'b', nombre: 'B', si: { aprobada: 'tp_u1' } },
        ],
      },
      catalogo,
    );
    expect(hallazgos).toEqual([]);
  });

  it('acepta desaprobada', () => {
    expect(codigos(condiciones({ desaprobada: 'p1' }))).toEqual([]);
  });

  it('nunca lanza, aunque reciba basura', () => {
    for (const basura of [null, undefined, 3, 'texto', [], {}, { version: 1 }, { version: 1, condiciones: 'x' }]) {
      expect(() => validarReglas(basura, catalogo)).not.toThrow();
      expect(validarReglas(basura, catalogo).length).toBeGreaterThan(0);
    }
    expect(codigos(condiciones(null))).toEqual(['nodo_invalido']);
    expect(codigos(condiciones([]))).toEqual(['nodo_invalido']);
    expect(codigos(condiciones({ aprobada: 3 }))).toEqual(['nodo_invalido']);
    expect(codigos(condiciones({ nota_min: ['p1'] }))).toEqual(['nodo_invalido']);
  });

  it('exige ids con el patrón del esquema', () => {
    expect(codigos({ version: 1, condiciones: [{ id: 'Hab', nombre: 'H', si: { aprobada: 'tp_u1' } }] })).toEqual(['nodo_invalido']);
  });

  it('la clave de una condición con id inválido no rompe las referencias', () => {
    expect(codigos({ version: 1, condiciones: [{ id: 'a', nombre: 'A', si: { condicion: 'Z' } }] })).toEqual(['condicion_inexistente']);
  });

  it('valida los componentes de la nota final', () => {
    const base = { version: 1, condiciones: [{ id: 'hab', nombre: 'H', si: { aprobada: 'tp_u1' } }] };
    expect(codigos({ ...base, nota_final: { ponderada: [['p1', 1]], sobre: 0 } })).toEqual(['rango_invalido']);
    expect(codigos({ ...base, nota_final: { ponderada: [['p1', 1]], redondeo: 'techo' } })).toEqual(['rango_invalido']);
    expect(codigos({ ...base, nota_final: { ponderada: [['p1', 1]], faltantes: 'ignorar' } })).toEqual(['rango_invalido']);
    expect(codigos({ ...base, nota_final: { ponderada: [['p1', 1.5]] } })).toEqual(['rango_invalido']);
    expect(codigos({ ...base, nota_final: { ponderada: [{ promedio: [] }] } })).toContain('nodo_invalido');
    expect(codigos({ ...base, nota_final: { ponderada: [] } })).toEqual(['nodo_invalido']);
    expect(codigos({ ...base, nota_final: { ponderada: [['p1', 1]], otra: 1 } })).toEqual(['nodo_invalido']);
    expect(codigos({ ...base, nota_final: { ponderada: [['p1', 1]] } })).toEqual([]);
  });

  it('avisa condicion_vacia solo si la actividad está excluida', () => {
    const excluida = catalogo.map((a) => (a.clave === 'tp_u1' ? { ...a, incluida: false } : a));
    const hallazgos = validarReglas(condiciones({ aprobada: 'tp_u1' }), excluida);
    expect(hallazgos).toEqual([
      expect.objectContaining({ nivel: 'aviso', codigo: 'condicion_vacia', ruta: 'condiciones[0].si' }),
    ]);
  });

  it('los códigos y operadores publicados no tienen repetidos', () => {
    for (const lista of [OPERADORES, CODIGOS_DE_ERROR, CODIGOS_DE_AVISO]) {
      expect(new Set(lista).size).toBe(lista.length);
    }
    expect(OPERADORES).toHaveLength(10);
  });
});
