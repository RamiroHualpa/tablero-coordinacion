import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

import { matchPath } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { descubrirVistas, puedeVerVista, rutaDeMenu } from '../../../nucleo/registro';
import { InsigniaAlertas } from '../componentes/InsigniaAlertas';
import definicion from '../index';

const RAIZ = resolve(import.meta.dirname, '..');
const PRUEBAS = join(RAIZ, 'pruebas');

function archivos(carpeta: string): string[] {
  return readdirSync(carpeta).flatMap((nombre) => {
    const ruta = join(carpeta, nombre);
    return statSync(ruta).isDirectory() ? archivos(ruta) : [ruta];
  });
}

const todos = archivos(RAIZ).filter((f) => /\.(ts|tsx)$/.test(f));
const codigo = todos.filter((f) => !f.startsWith(PRUEBAS));

describe('definición de la vista', () => {
  it('se registra con orden 20, la insignia en su campo y una ruta que entra en el menú', () => {
    expect(definicion.id).toBe('alertas');
    expect(definicion.orden).toBe(20);
    expect(definicion.insignia).toBe(InsigniaAlertas);
    expect(rutaDeMenu(definicion)).toBe('/alertas');
    expect(definicion.roles).toBeUndefined();
    for (const rol of ['admin', 'coordinacion_carrera', 'coordinacion_materia', 'tutor', 'lectura'] as const) {
      expect(puedeVerVista(definicion, rol)).toBe(true);
    }
    expect(() => descubrirVistas({ '/src/vistas/alertas/index.tsx': { default: definicion } })).not.toThrow();
  });

  it('cubre las subrutas del diseño: bandeja, detalle y bitácora', () => {
    for (const ruta of ['/alertas', '/alertas/5b6ac0c8-1234-4a8f-9f0e-000000000000', '/alertas/bitacora']) {
      expect(matchPath(definicion.ruta, ruta), ruta).not.toBeNull();
    }
  });
});

describe('límites de la vista', () => {
  it('no importa nada de otras vistas, salvo los ayudantes compartidos de _lectura', () => {
    const vistas = resolve(RAIZ, '..');
    for (const f of codigo) {
      const fuente = readFileSync(f, 'utf8');
      for (const m of fuente.matchAll(/from '(\.\.?\/[^']*)'/g)) {
        const destino = resolve(f, '..', m[1] ?? '');
        const dentro = relative(vistas, destino);
        if (dentro.startsWith('..')) continue; // fuera de `vistas/`: núcleo, datos, filtros, ui…
        const carpeta = dentro.split(sep)[0];
        expect(['alertas', '_lectura'], `${relative(RAIZ, f)} importa ${m[1] ?? ''}`).toContain(carpeta);
      }
    }
  });

  it('no escribe alertas por otra vía que gestionar_alerta(s) y la bitácora solo se inserta', () => {
    for (const f of codigo) {
      const fuente = readFileSync(f, 'utf8');
      const nombre = relative(RAIZ, f);
      expect(/from\(\s*'alerta'\s*\)[\s\S]{0,200}?\.(insert|update|upsert|delete)\(/.test(fuente), `${nombre} escribe alerta`).toBe(false);
      expect(/from\(\s*'bitacora'\s*\)[\s\S]{0,200}?\.(update|upsert|delete)\(/.test(fuente), `${nombre} edita o borra bitácora`).toBe(false);
    }
    const mutaciones = readFileSync(join(RAIZ, 'datos', 'mutaciones.ts'), 'utf8');
    expect(mutaciones).toContain("'gestionar_alerta'");
    expect(mutaciones).toContain("'gestionar_alertas'");
    expect(mutaciones).toContain("from('bitacora').insert(");
  });

  it('no usa HTML crudo, service_role ni supabase-js, y no hay métricas por persona', () => {
    for (const f of codigo) {
      const fuente = readFileSync(f, 'utf8');
      const nombre = relative(RAIZ, f);
      expect(/dangerouslySetInnerHTML|innerHTML|insertAdjacentHTML/.test(fuente), `${nombre}: HTML crudo`).toBe(false);
      expect(/service_role|@supabase/.test(fuente), `${nombre}: service_role o supabase-js`).toBe(false);
      expect(/ranking|puntaje|tiempo de resoluci|resueltas por persona|carga de trabajo/i.test(fuente), `${nombre}: métricas por persona`).toBe(false);
    }
  });

  it('no usa datos reales: ningún correo que no sea de ejemplo', () => {
    for (const f of todos) {
      const correos = readFileSync(f, 'utf8').match(/[\w.+-]+@[\w-]+\.[\w.]+/g) ?? [];
      for (const correo of correos) expect(correo, relative(RAIZ, f)).toMatch(/@example\.edu$/);
    }
  });
});
