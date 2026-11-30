import { describe, expect, it } from 'vitest';

import { vistaDePrueba } from '../pruebas/ayudas';
import {
  RegistroInvalido,
  descubrirVistas,
  puedeVerVista,
  rutaDeInicio,
  rutaDeMenu,
  vistasRegistradas,
} from './registro';

const modulo = (carpeta: string, definicion: ReturnType<typeof vistaDePrueba>) => [
  `/src/vistas/${carpeta}/index.ts`,
  { default: definicion },
] as const;

describe('registro de vistas', () => {
  it('descubre las vistas y las ordena por `orden`', () => {
    const vistas = descubrirVistas(
      Object.fromEntries([
        modulo('b', vistaDePrueba({ id: 'b', ruta: '/b', titulo: 'B', orden: 30 })),
        modulo('a', vistaDePrueba({ id: 'a', ruta: '/a', titulo: 'A', orden: 10 })),
        modulo('c', vistaDePrueba({ id: 'c', ruta: '/c', titulo: 'C', orden: 20 })),
      ]),
    );
    expect(vistas.map((v) => v.id)).toEqual(['a', 'c', 'b']);
  });

  it('el registro real del build carga sin errores (puede estar vacío mientras no haya vistas)', () => {
    expect(Array.isArray(vistasRegistradas)).toBe(true);
    const ids = vistasRegistradas.map((v) => v.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('falla nombrando las dos carpetas si dos vistas repiten la ruta', () => {
    const modulos = Object.fromEntries([
      modulo('explorador', vistaDePrueba({ id: 'explorador', ruta: '/x', titulo: 'X' })),
      modulo('simulador', vistaDePrueba({ id: 'simulador', ruta: '/x', titulo: 'Y' })),
    ]);
    expect(() => descubrirVistas(modulos)).toThrow(RegistroInvalido);
    expect(() => descubrirVistas(modulos)).toThrow(/vistas\/explorador.*vistas\/simulador/);
  });

  it('falla nombrando las dos carpetas si dos vistas repiten el id', () => {
    const modulos = Object.fromEntries([
      modulo('uno', vistaDePrueba({ id: 'igual', ruta: '/uno', titulo: 'Uno' })),
      modulo('dos', vistaDePrueba({ id: 'igual', ruta: '/dos', titulo: 'Dos' })),
    ]);
    expect(() => descubrirVistas(modulos)).toThrow(/«igual».*vistas\/(uno|dos).*vistas\/(uno|dos)/);
  });

  it('rechaza una definición mal formada', () => {
    const mala = { default: { id: 'x', ruta: 'sin-barra' } } as unknown as Parameters<typeof descubrirVistas>[0][string];
    expect(() => descubrirVistas({ '/src/vistas/mala/index.ts': mala })).toThrow(/vistas\/mala/);
  });

  it('las rutas con parámetros opcionales salen del menú sin ellos y las obligatorias no salen', () => {
    expect(rutaDeMenu({ ruta: '/materia/:dictadoId?' })).toBe('/materia');
    expect(rutaDeMenu({ ruta: '/alumno/:id' })).toBeNull();
    expect(rutaDeMenu({ ruta: '/cargas' })).toBe('/cargas');
    expect(rutaDeMenu({ ruta: '/', menu: false })).toBeNull();
  });

  it('un rol sin acceso no ve la entrada', () => {
    const restringida = vistaDePrueba({ id: 'admin', ruta: '/admin', titulo: 'Admin', roles: ['admin', 'coordinacion_carrera'] });
    expect(puedeVerVista(restringida, 'tutor')).toBe(false);
    expect(puedeVerVista(restringida, 'admin')).toBe(true);
    expect(puedeVerVista(vistaDePrueba({ id: 'p', ruta: '/p', titulo: 'P' }), 'lectura')).toBe(true);
  });

  it('la vista de inicio es la raíz, el panorama o la primera del menú', () => {
    const lista = (...vs: ReturnType<typeof vistaDePrueba>[]) =>
      descubrirVistas(Object.fromEntries(vs.map((v) => modulo(v.id, v))));
    expect(rutaDeInicio(lista(vistaDePrueba({ id: 'panorama', ruta: '/', titulo: 'P' })), 'tutor')).toBe('/');
    expect(
      rutaDeInicio(
        lista(
          vistaDePrueba({ id: 'cargas', ruta: '/cargas', titulo: 'C', orden: 15 }),
          vistaDePrueba({ id: 'panorama', ruta: '/panorama', titulo: 'P', orden: 10 }),
        ),
        'tutor',
      ),
    ).toBe('/panorama');
    expect(rutaDeInicio(lista(vistaDePrueba({ id: 'x', ruta: '/x', titulo: 'X', roles: ['admin'] })), 'tutor')).toBe('/');
  });
});
