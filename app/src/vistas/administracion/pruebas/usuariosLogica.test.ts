/** Lógica pura de usuarios y alcances: resumen del alcance efectivo, avisos y guardas. */

import { describe, expect, it } from 'vitest';

import { construirCatalogo } from '../../../datos/consultas';
import type { Perfil } from '../../../datos/tipos';
import { leerSeed } from '../../../pruebas/ayudas';
import { avisosDeAlcance, bloqueoDeCambioDePerfil, esUuid, resumirAlcance, textoDeResumen } from '../validacion/usuarios';

const t = leerSeed().tablas;
const catalogo = construirCatalogo({
  carreras: t.carrera,
  campus: t.campus,
  periodos: t.periodo,
  materias: t.materia,
  dictados: t.dictado,
  comisiones: t.comision,
  docentes: t.docente_comision,
});
const comision = t.comision[0];
const dictadoDeLaComision = t.dictado.find((d) => d.id === comision?.dictado_id);
if (comision === undefined || dictadoDeLaComision === undefined) throw new Error('El seed no trae comisiones');
const carrera = t.carrera[0];
if (carrera === undefined) throw new Error('El seed no trae carreras');

describe('resumen del alcance efectivo', () => {
  it('una comisión es «1 comisión de 1 dictado»', () => {
    expect(textoDeResumen(resumirAlcance([{ tipo: 'comision', ref_id: comision.id }], catalogo))).toBe('1 comisión de 1 dictado');
  });

  it('un dictado cubre todas sus comisiones y una carrera todos sus dictados', () => {
    const delDictado = t.comision.filter((c) => c.dictado_id === dictadoDeLaComision.id).length;
    expect(resumirAlcance([{ tipo: 'dictado', ref_id: dictadoDeLaComision.id }], catalogo)).toEqual({ dictados: 1, comisiones: delDictado });
    expect(resumirAlcance([{ tipo: 'carrera', ref_id: carrera.id }], catalogo)).toEqual({ dictados: t.dictado.length, comisiones: t.comision.length });
    expect(resumirAlcance([], catalogo)).toEqual({ dictados: 0, comisiones: 0 });
  });

  it('no cuenta dos veces lo que cubren varios alcances', () => {
    const resumen = resumirAlcance([{ tipo: 'comision', ref_id: comision.id }, { tipo: 'dictado', ref_id: dictadoDeLaComision.id }], catalogo);
    expect(resumen.dictados).toBe(1);
  });
});

describe('avisos al agregar un alcance', () => {
  it('detecta el alcance repetido', () => {
    const existentes = [{ tipo: 'comision' as const, ref_id: comision.id }];
    expect(avisosDeAlcance('tutor', existentes, { tipo: 'comision', ref_id: comision.id }, catalogo)).toEqual([{ tipo: 'repetido' }]);
  });

  it('detecta que una comisión ya está cubierta por el dictado o la carrera', () => {
    const porDictado = avisosDeAlcance('tutor', [{ tipo: 'dictado', ref_id: dictadoDeLaComision.id }], { tipo: 'comision', ref_id: comision.id }, catalogo);
    expect(porDictado).toContainEqual({ tipo: 'redundante', cubiertoPor: 'dictado' });
    const porCarrera = avisosDeAlcance('tutor', [{ tipo: 'carrera', ref_id: carrera.id }], { tipo: 'dictado', ref_id: dictadoDeLaComision.id }, catalogo);
    expect(porCarrera).toContainEqual({ tipo: 'redundante', cubiertoPor: 'carrera' });
  });

  it('advierte cuando el alcance es más amplio de lo que corresponde al rol', () => {
    const tutorCarrera = avisosDeAlcance('tutor', [], { tipo: 'carrera', ref_id: carrera.id }, catalogo);
    expect(tutorCarrera.some((a) => a.tipo === 'amplio' && a.texto.includes('todos los datos de la carrera'))).toBe(true);
    expect(avisosDeAlcance('tutor', [], { tipo: 'comision', ref_id: comision.id }, catalogo)).toEqual([]);
    expect(avisosDeAlcance('admin', [], { tipo: 'comision', ref_id: comision.id }, catalogo)).toEqual([{ tipo: 'admin' }]);
  });
});

describe('guardas de perfiles', () => {
  const admin: Perfil = { user_id: 'a', nombre: 'A', rol: 'admin', activo: true };
  const otroAdmin: Perfil = { user_id: 'b', nombre: 'B', rol: 'admin', activo: true };
  const tutor: Perfil = { user_id: 'c', nombre: 'C', rol: 'tutor', activo: true };

  it('nadie cambia su propio rol ni se desactiva', () => {
    expect(bloqueoDeCambioDePerfil('a', admin, { rol: 'tutor', activo: true }, [admin, otroAdmin])).toBe('propio');
    expect(bloqueoDeCambioDePerfil('a', admin, { rol: 'admin', activo: false }, [admin, otroAdmin])).toBe('propio');
    expect(bloqueoDeCambioDePerfil('a', admin, { rol: 'admin', activo: true }, [admin, otroAdmin])).toBeNull();
  });

  it('protege al último administrador activo', () => {
    expect(bloqueoDeCambioDePerfil('z', admin, { rol: 'tutor', activo: true }, [admin, tutor])).toBe('ultimo_admin');
    expect(bloqueoDeCambioDePerfil('z', admin, { rol: 'admin', activo: false }, [admin, { ...otroAdmin, activo: false }])).toBe('ultimo_admin');
    expect(bloqueoDeCambioDePerfil('z', admin, { rol: 'tutor', activo: true }, [admin, otroAdmin])).toBeNull();
    expect(bloqueoDeCambioDePerfil('z', tutor, { rol: 'lectura', activo: false }, [admin, tutor])).toBeNull();
  });

  it('reconoce UUID con y sin mayúsculas', () => {
    expect(esUuid('7B0C1D2E-0000-4A00-8000-00000000F001')).toBe(true);
    expect(esUuid('7b0c1d2e-0000-4a00-8000-00000000f001')).toBe(true);
    expect(esUuid('7b0c1d2e')).toBe(false);
  });
});
