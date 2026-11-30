import { describe, expect, it } from 'vitest';

import { crearDemo } from '../pruebas/ayudas';
import { clasificacionVisible, ultimoEstadoPorInscripcion } from './clasificacion';
import { catalogoDeReglas, esReglasVacias, evaluarCondiciones } from './evaluarCondiciones';
import type { Actividad, EstadoAlumno, Resultado } from './tipos';

const estadoBase: Pick<EstadoAlumno, 'clasificacion' | 'acceso_materia'> = { clasificacion: 'activo', acceso_materia: 'registrado' };

describe('clasificación guardada (change 7): solo se lee, no se recalcula', () => {
  it('muestra la clasificación guardada tal cual', () => {
    expect(clasificacionVisible({ ...estadoBase, clasificacion: 'en_riesgo' })).toEqual({ etiqueta: 'en_riesgo', texto: 'En riesgo' });
    expect(clasificacionVisible({ ...estadoBase, clasificacion: 'baja' }).texto).toBe('Baja');
  });

  it('valor nulo: «sin clasificar», o «sin dato de acceso» si acceso_materia es sin_dato', () => {
    expect(clasificacionVisible({ clasificacion: null, acceso_materia: 'registrado' })).toEqual({ etiqueta: 'sin_clasificar', texto: 'Sin clasificar' });
    expect(clasificacionVisible({ clasificacion: null, acceso_materia: 'sin_dato' })).toEqual({
      etiqueta: 'sin_dato_de_acceso',
      texto: 'Sin dato de acceso',
    });
    expect(clasificacionVisible(null).texto).toBe('Sin clasificar');
  });

  it('el padrón del seed muestra «sin dato de acceso» donde la clasificación es nula, sin recalcular nada', async () => {
    const { cliente } = crearDemo('admin');
    const estados = (await cliente.from('estado_alumno').select('*')).data ?? [];
    const etiquetas = estados.map((e) => clasificacionVisible(e).etiqueta);
    expect(etiquetas).toContain('sin_dato_de_acceso');
    // En el seed los nulos son los alumnos sin dato de acceso: la columna ya viene calculada por la base.
    expect(estados.filter((e) => e.clasificacion === null).every((e) => e.acceso_materia === 'sin_dato')).toBe(true);
    const nulos = estados.filter((e) => e.clasificacion === null);
    expect(nulos.length).toBeGreaterThan(0);
    for (const e of estados) {
      // La etiqueta sale solo de la columna guardada y de acceso_materia.
      expect(clasificacionVisible(e).etiqueta).toBe(
        e.clasificacion ?? (e.acceso_materia === 'sin_dato' ? 'sin_dato_de_acceso' : 'sin_clasificar'),
      );
    }
  });

  it('toma el último estado de cada inscripción por fecha de corte', () => {
    const e = (id: string, corte: string, c: EstadoAlumno['clasificacion']) => ({ ...estadoBase, id, inscripcion_id: 'i1', fecha_corte: corte, clasificacion: c }) as EstadoAlumno;
    const mapa = ultimoEstadoPorInscripcion([e('a', '2026-11-13T00:00:00Z', 'activo'), e('b', '2026-11-20T00:00:00Z', 'inactivo'), e('c', '2026-11-06T00:00:00Z', 'activo')]);
    expect(mapa.get('i1')?.id).toBe('b');
  });
});

describe('evaluarCondiciones (envoltorio del evaluador del change 6)', () => {
  async function datosProg1() {
    const { cliente, seed } = crearDemo('admin');
    const materia = seed.tablas.materia.find((m) => m.codigo === 'PROG1');
    const dictado = seed.tablas.dictado.find((d) => d.materia_id === materia?.id);
    if (dictado === undefined) throw new Error('Sin PROG1');
    const actividades: Actividad[] = (await cliente.from('actividad').select('*').eq('dictado_id', dictado.id)).data ?? [];
    const comisiones = seed.tablas.comision.filter((c) => c.dictado_id === dictado.id).map((c) => c.id);
    const inscripciones = (await cliente.from('inscripcion').select('*').in('comision_id', comisiones)).data ?? [];
    const resultados: Resultado[] = (await cliente.from('resultado').select('*').in('comision_id', comisiones)).data ?? [];
    return { dictado, actividades, inscripciones, resultados };
  }

  it('evalúa las condiciones del dictado con reglas válidas para todos los alumnos', async () => {
    const { dictado, actividades, inscripciones, resultados } = await datosProg1();
    const alumnos = inscripciones.map((i) => ({ id: i.id, resultados: resultados.filter((r) => r.inscripcion_id === i.id) }));
    const resultado = evaluarCondiciones(dictado, actividades, alumnos);
    expect(resultado.estado).toBe('ok');
    expect(resultado.condiciones.length).toBeGreaterThan(0);
    expect(resultado.porAlumno.size).toBe(alumnos.length);
    const primera = resultado.porAlumno.get(alumnos[0]?.id ?? '');
    const id = resultado.condiciones[0]?.id ?? '';
    expect(primera?.condiciones[id]).toEqual({ cumple: expect.any(Boolean) as boolean, faltan: expect.any(Array) as unknown[], texto: expect.any(String) as string });
  });

  it('un dictado sin reglas informa «sin_reglas» y no evalúa', async () => {
    const { actividades } = await datosProg1();
    expect(esReglasVacias({})).toBe(true);
    expect(evaluarCondiciones({ reglas: {} }, actividades, [{ id: 'x', resultados: [] }])).toMatchObject({ estado: 'sin_reglas', condiciones: [] });
  });

  it('reglas inválidas: informa los hallazgos y el tablero sigue sin condiciones', async () => {
    const { actividades } = await datosProg1();
    const reglas = { version: 1, condiciones: [{ id: 'c', nombre: 'C', si: { aprobada: 'clave_que_no_existe' } }] };
    const resultado = evaluarCondiciones({ reglas }, actividades, [{ id: 'x', resultados: [] }]);
    expect(resultado.estado).toBe('invalidas');
    expect(resultado.hallazgos.some((h) => h.nivel === 'error')).toBe(true);
    expect(resultado.porAlumno.size).toBe(0);
  });

  it('el catálogo de reglas solo incluye las actividades con clave', async () => {
    const { actividades } = await datosProg1();
    const catalogo = catalogoDeReglas(actividades);
    expect(catalogo.length).toBe(actividades.filter((a) => a.clave !== null).length);
    expect(catalogo.every((a) => a.clave !== '')).toBe(true);
  });
});
