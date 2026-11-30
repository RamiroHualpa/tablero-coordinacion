import { describe, expect, it } from 'vitest';

import { soloErrores, validarReglas } from './index';
import { listarPlantillas } from './pruebas/soporte';

const plantillas = listarPlantillas();

describe('plantillas de contrato/reglas/plantillas', () => {
  it('son las cuatro de la spec', () => {
    expect(plantillas.map((p) => p.archivo)).toEqual([
      'prog1-mendoza.json',
      'prog2-tupad.json',
      'prog3-rivadavia.json',
      'prog4-tupad.json',
    ]);
  });

  for (const { archivo, plantilla } of plantillas) {
    describe(archivo, () => {
      it('tiene la forma {id, nombre, descripcion, catalogo_sugerido, reglas}', () => {
        expect(Object.keys(plantilla).sort()).toEqual(['catalogo_sugerido', 'descripcion', 'id', 'nombre', 'reglas']);
        expect(`${plantilla.id}.json`).toBe(archivo);
        expect(plantilla.catalogo_sugerido.length).toBeGreaterThan(0);
      });

      it('validarReglas con su catálogo sugerido no devuelve errores', () => {
        expect(soloErrores(validarReglas(plantilla.reglas, plantilla.catalogo_sugerido))).toEqual([]);
      });

      it('cada actividad del catálogo sugerido tiene clave única y todos sus campos', () => {
        const claves = plantilla.catalogo_sugerido.map((a) => a.clave);
        expect(new Set(claves).size).toBe(claves.length);
        for (const actividad of plantilla.catalogo_sugerido) {
          expect(Object.keys(actividad).sort()).toEqual(
            ['aprobacion_etiquetas', 'aprobacion_min', 'clave', 'incluida', 'nota_max', 'obligatoria', 'tipo'].sort(),
          );
        }
      });

      it('no trae avisos de reglas inconsistentes', () => {
        expect(validarReglas(plantilla.reglas, plantilla.catalogo_sugerido)).toEqual([]);
      });
    });
  }
});
