import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { evaluar, evaluarVarios, prepararReglas, ReglasInvalidas } from './index';
import type { ActividadCatalogo, Entrada, Reglas } from './index';
import { completarActividad, completarEntrada } from './pruebas/soporte';

const catalogo: ActividadCatalogo[] = [
  completarActividad({ clave: 'tp1', nota_max: 2, aprobacion_etiquetas: ['Aprobado'] }),
  completarActividad({ clave: 'tp2', nota_max: 2, aprobacion_etiquetas: ['Aprobado'] }),
  completarActividad({ clave: 'tp3', nota_max: 2, aprobacion_etiquetas: ['Aprobado'] }),
  completarActividad({ clave: 'tpi', tipo: 'tpi', nota_max: 100, aprobacion_min: 60 }),
];

const reglas: Reglas = {
  version: 1,
  condiciones: [
    { id: 'tres_tp', nombre: 'Tres TP', si: { todas: [{ aprobada: 'tp1' }, { aprobada: 'tp2' }, { aprobada: 'tp3' }] } },
    { id: 'tpi_ok', nombre: 'TPI aprobado', si: { aprobada: 'tpi' } },
  ],
  estado_final: [
    ['tres_tp', 'Habilitado'],
    ['*', 'En curso'],
  ],
};

describe('evaluar', () => {
  it('es determinista: la misma entrada da la misma salida', () => {
    const entrada = completarEntrada({ tp1: 'Aprobado', tpi: 70 });
    expect(evaluar(reglas, catalogo, entrada)).toEqual(evaluar(reglas, catalogo, entrada));
  });

  it('no modifica sus argumentos', () => {
    const entrada = completarEntrada({ tp1: 'Aprobado' });
    const antes = JSON.stringify([reglas, catalogo, entrada]);
    evaluar(reglas, catalogo, entrada);
    expect(JSON.stringify([reglas, catalogo, entrada])).toBe(antes);
  });

  it('lanza ReglasInvalidas con el hallazgo clave_desconocida', () => {
    const rotas = { version: 1, condiciones: [{ id: 'x', nombre: 'X', si: { aprobada: 'tp_u99' } }] };
    expect(() => evaluar(rotas, catalogo, {})).toThrow(ReglasInvalidas);
    try {
      evaluar(rotas, catalogo, {});
    } catch (error) {
      expect(error).toBeInstanceOf(ReglasInvalidas);
      expect((error as ReglasInvalidas).hallazgos.map((h) => h.codigo)).toEqual(['clave_desconocida']);
    }
  });

  it('en modo tolerante deja pasar solo los errores de catálogo', () => {
    const rotas = { version: 1, condiciones: [{ id: 'x', nombre: 'X', si: { aprobada: 'tp_u99' } }] };
    expect(evaluar(rotas, catalogo, {}, { tolerante: true }).condiciones.x?.cumple).toBe(false);
    const estructural = { version: 1, condiciones: [{ id: 'x', nombre: 'X', si: { casi: 'tp1' } }] };
    expect(() => evaluar(estructural, catalogo, {}, { tolerante: true })).toThrow(ReglasInvalidas);
  });

  it('evaluarVarios da lo mismo que evaluar alumno por alumno', () => {
    const alumnos: Entrada[] = [
      completarEntrada({}),
      completarEntrada({ tp1: 'Aprobado', tp2: 'Aprobado', tp3: 'Aprobado' }),
      completarEntrada({ tp1: 'Aprobado', tpi: 59 }),
    ];
    expect(evaluarVarios(reglas, catalogo, alumnos)).toEqual(alumnos.map((a) => evaluar(reglas, catalogo, a)));
  });

  it('una clave heredada del prototipo no se confunde con un resultado', () => {
    const entrada = JSON.parse('{"__proto__": {"entrega": "entregada"}}') as Entrada;
    const rarezas = { version: 1, condiciones: [{ id: 'x', nombre: 'X', si: { aprobada: 'tpi' } }] };
    expect(evaluar(rarezas, catalogo, entrada).condiciones.x?.cumple).toBe(false);
  });

  it('cambiar incluida cambia el resultado sin tocar las reglas (lo que usa el simulador)', () => {
    const entrada = completarEntrada({ tp1: 'Aprobado', tp2: 'Aprobado' });
    expect(evaluar(reglas, catalogo, entrada).condiciones.tres_tp?.cumple).toBe(false);
    const sinTp3 = catalogo.map((a) => (a.clave === 'tp3' ? { ...a, incluida: false } : a));
    expect(evaluar(reglas, sinTp3, entrada).condiciones.tres_tp?.cumple).toBe(true);
  });

  it('una condición verdadera tiene faltan vacío y texto Cumple', () => {
    const entrada = completarEntrada({ tp1: 'Aprobado', tp2: 'Aprobado', tp3: 'Aprobado' });
    expect(evaluar(reglas, catalogo, entrada).condiciones.tres_tp).toEqual({ cumple: true, faltan: [], texto: 'Cumple' });
  });

  it('las claves repetidas en una explicación no se duplican', () => {
    const duplicadas = {
      version: 1,
      condiciones: [{ id: 'x', nombre: 'X', si: { todas: [{ aprobada: 'tp1' }, { entregada: 'tp1' }, { aprobada: 'tp1' }] } }],
    };
    const { x } = evaluar(duplicadas, catalogo, {}).condiciones;
    expect(x?.faltan).toEqual([{ clave: 'tp1', motivo: 'sin_entrega' }]);
  });
});

describe('paquete sin dependencias', () => {
  it('ningún archivo del motor importa algo que no sea del propio paquete', () => {
    const carpeta = import.meta.dirname;
    const fuentes = readdirSync(carpeta).filter((n) => n.endsWith('.ts') && !n.endsWith('.test.ts'));
    expect(fuentes).toContain('evaluar.ts');
    for (const nombre of fuentes) {
      const texto = readFileSync(join(carpeta, nombre), 'utf-8');
      for (const [, origen] of texto.matchAll(/^(?:import|export)\b[^'"]*?from\s+'([^']+)'/gmu)) {
        expect(origen, `${nombre} importa ${origen ?? ''}`).toMatch(/^\.\//u);
      }
    }
  });

  it('no usa reloj, azar ni DOM', () => {
    const carpeta = import.meta.dirname;
    for (const nombre of readdirSync(carpeta).filter((n) => n.endsWith('.ts') && !n.endsWith('.test.ts'))) {
      const texto = readFileSync(join(carpeta, nombre), 'utf-8');
      expect(texto, nombre).not.toMatch(/Math\.random|Date\.now|new Date|performance\.now|document\.|window\.|fetch\(/u);
    }
  });
});

describe('rendimiento', () => {
  /** Generador pseudoaleatorio con semilla fija (mulberry32). */
  function azar(semilla: number): () => number {
    let estado = semilla;
    return () => {
      estado = (estado + 0x6d2b79f5) | 0;
      let t = Math.imul(estado ^ (estado >>> 15), 1 | estado);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const claves = Array.from({ length: 30 }, (_, i) => `act${String(i + 1)}`);
  const catalogoGrande = claves.map((clave, i) =>
    i < 20
      ? completarActividad({ clave, nota_max: 2, aprobacion_etiquetas: ['aprobado'] })
      : completarActividad({ clave, tipo: i < 28 ? 'parcial' : 'tpi', nota_max: 100, aprobacion_min: 60 }),
  );
  const reglasGrandes: Reglas = {
    version: 1,
    condiciones: [
      { id: 'c1', nombre: 'Primeras cinco', si: { todas: claves.slice(0, 5).map((c) => ({ aprobada: c })) } },
      { id: 'c2', nombre: 'Siguientes cinco', si: { todas: claves.slice(5, 10).map((c) => ({ aprobada: c })) } },
      { id: 'c3', nombre: 'Diez de veinte', si: { cantidad_aprobadas: { tipo: 'tp', min: 10 } } },
      { id: 'c4', nombre: 'Alguna de las últimas', si: { alguna: claves.slice(10, 15).map((c) => ({ aprobada: c })) } },
      { id: 'c5', nombre: 'Tres de cinco', si: { al_menos: [3, claves.slice(15, 20).map((c) => ({ aprobada: c }))] } },
      { id: 'c6', nombre: 'Parcial 1', si: { nota_min: ['act21', 60] } },
      { id: 'c7', nombre: 'Parcial 2', si: { nota_min: ['act22', 60] } },
      { id: 'c8', nombre: 'Habilitado', si: { todas: [{ condicion: 'c1' }, { condicion: 'c2' }, { condicion: 'c6' }] } },
      { id: 'c9', nombre: 'No desaprobó el TPI', si: { no: { desaprobada: 'act29' } } },
      { id: 'c10', nombre: 'Promociona', si: { todas: [{ condicion: 'c8' }, { condicion: 'c7' }, { aprobada: 'act30' }] } },
    ],
    nota_final: { ponderada: [['act30', 0.6], [{ promedio: ['act21', 'act22'] }, 0.4]], sobre: 10, redondeo: 'medio_arriba' },
    estado_final: [
      ['c10', 'Promocionado'],
      ['c8', 'Habilitado'],
      ['*', 'En curso'],
    ],
  };

  function alumnosSinteticos(cantidad: number): Entrada[] {
    const sortear = azar(2026);
    return Array.from({ length: cantidad }, () => {
      const resultados: Record<string, number | string> = {};
      for (const [i, clave] of claves.entries()) {
        const x = sortear();
        if (x < 0.15) continue;
        if (i < 20) resultados[clave] = x < 0.3 ? 'No aprobado' : 'Aprobado';
        else resultados[clave] = Math.floor(sortear() * 101);
      }
      return completarEntrada(resultados);
    });
  }

  it('5 000 alumnos con 10 condiciones y 30 actividades tardan menos de 500 ms', () => {
    const alumnos = alumnosSinteticos(5000);
    const preparadas = prepararReglas(reglasGrandes, catalogoGrande);
    expect(preparadas.condiciones).toHaveLength(10);
    evaluarVarios(reglasGrandes, catalogoGrande, alumnos.slice(0, 200)); // calentamiento

    // Mejor de hasta tres intentos: un pico de CPU de otras pruebas en paralelo no debe hacerla fallar.
    let resultados = evaluarVarios(reglasGrandes, catalogoGrande, []);
    let milisegundos = Number.POSITIVE_INFINITY;
    for (let intento = 0; intento < 3 && milisegundos >= 500; intento += 1) {
      const inicio = performance.now();
      resultados = evaluarVarios(reglasGrandes, catalogoGrande, alumnos);
      milisegundos = Math.min(milisegundos, performance.now() - inicio);
    }

    expect(resultados).toHaveLength(5000);
    const estados = new Set(resultados.map((r) => r.estado_final?.etiqueta));
    expect(estados.size).toBeGreaterThan(1);
    console.info(`rendimiento: 5000 alumnos evaluados en ${milisegundos.toFixed(1)} ms`);
    expect(milisegundos).toBeLessThan(500);
  });
});
