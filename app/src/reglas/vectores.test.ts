/**
 * Corredor de los vectores de `contrato/reglas/vectores/`: un test por caso de cada archivo.
 * Un archivo sin casos o un caso sin `esperado` hacen fallar la suite con su nombre.
 */

import { describe, expect, it } from 'vitest';

import { evaluar, validarReglas } from './index';
import type { Evaluacion } from './index';
import {
  CLAVES_ESPERADO,
  completarActividad,
  completarEntrada,
  leerJson,
  listarPlantillas,
  listarVectores,
  RAIZ_REGLAS,
} from './pruebas/soporte';
import type { ArchivoVectores, CasoVector, Plantilla } from './pruebas/soporte';

const plantillas = new Map(listarPlantillas().map(({ plantilla }) => [plantilla.id, plantilla]));
const archivos = listarVectores();

function resolverPlantilla(archivo: ArchivoVectores): Plantilla | undefined {
  if (archivo.plantilla === undefined) return undefined;
  const plantilla = plantillas.get(archivo.plantilla);
  if (plantilla === undefined) throw new Error(`Plantilla inexistente: ${archivo.plantilla}`);
  return plantilla;
}

function ejecutarCaso(archivo: ArchivoVectores, caso: CasoVector): void {
  const esperado = caso.esperado;
  if (esperado === undefined) throw new Error('el caso no tiene «esperado»');
  for (const clave of Object.keys(esperado)) {
    if (!(CLAVES_ESPERADO as readonly string[]).includes(clave)) {
      throw new Error(`«esperado» tiene la clave desconocida «${clave}»`);
    }
  }

  const plantilla = resolverPlantilla(archivo);
  const reglas = caso.reglas ?? archivo.reglas ?? plantilla?.reglas;
  if (reglas === undefined) throw new Error('el caso no tiene reglas (ni el archivo ni la plantilla)');
  const parciales = caso.catalogo ?? archivo.catalogo ?? plantilla?.catalogo_sugerido;
  if (parciales === undefined) throw new Error('el caso no tiene catálogo (ni el archivo ni la plantilla)');
  const cambios = caso.catalogo_cambios ?? {};
  const catalogo = parciales.map((parcial) =>
    completarActividad({ ...parcial, ...(parcial.clave === undefined ? {} : cambios[parcial.clave]) }),
  );

  if ('errores' in esperado || 'avisos' in esperado) {
    const hallazgos = validarReglas(reglas, catalogo);
    if ('errores' in esperado) {
      const obtenidos = hallazgos.filter((h) => h.nivel === 'error').map((h) => h.codigo).sort();
      expect(obtenidos, 'códigos de error').toEqual([...(esperado.errores as string[])].sort());
    }
    if ('avisos' in esperado) {
      const obtenidos = hallazgos.filter((h) => h.nivel === 'aviso').map((h) => h.codigo).sort();
      expect(obtenidos, 'códigos de aviso').toEqual([...(esperado.avisos as string[])].sort());
    }
  }

  const necesitaEvaluar = CLAVES_ESPERADO.some((c) => !['errores', 'avisos'].includes(c) && c in esperado);
  if (!necesitaEvaluar) return;

  const evaluacion: Evaluacion = evaluar(reglas, catalogo, completarEntrada(caso.resultados), {
    tolerante: caso.tolerante === true,
  });

  if ('condiciones' in esperado) {
    for (const [id, cumple] of Object.entries(esperado.condiciones as Record<string, boolean>)) {
      expect(evaluacion.condiciones[id]?.cumple, `condición ${id}`).toBe(cumple);
    }
  }
  if ('faltan' in esperado) {
    for (const [id, faltan] of Object.entries(esperado.faltan as Record<string, unknown>)) {
      expect(evaluacion.condiciones[id]?.faltan, `faltan de ${id}`).toEqual(faltan);
    }
  }
  if ('texto' in esperado) {
    for (const [id, texto] of Object.entries(esperado.texto as Record<string, string>)) {
      expect(evaluacion.condiciones[id]?.texto, `texto de ${id}`).toBe(texto);
    }
  }
  if ('nota_final' in esperado) {
    const valor = evaluacion.nota_final?.valor ?? null;
    if (esperado.nota_final === null) expect(valor, 'nota final').toBeNull();
    else expect(valor, 'nota final').toBeCloseTo(esperado.nota_final as number, 9);
  }
  if ('nota_final_faltan' in esperado) {
    expect(evaluacion.nota_final?.faltan, 'faltantes de la nota final').toEqual(esperado.nota_final_faltan);
  }
  if ('estado_final' in esperado) {
    expect(evaluacion.estado_final?.etiqueta ?? null, 'estado final').toBe(esperado.estado_final);
  }
}

describe('vectores de contrato/reglas/vectores', () => {
  it('hay vectores', () => {
    expect(archivos.length).toBeGreaterThanOrEqual(11);
    expect(RAIZ_REGLAS.endsWith('contrato/reglas/')).toBe(true);
  });

  for (const { archivo, contenido } of archivos) {
    describe(archivo, () => {
      if (!Array.isArray(contenido.casos) || contenido.casos.length === 0) {
        it('tiene casos', () => {
          throw new Error(`${archivo}: el archivo no tiene casos`);
        });
        return;
      }
      for (const caso of contenido.casos) {
        it(caso.nombre, () => {
          try {
            ejecutarCaso(contenido, caso);
          } catch (error) {
            const detalle = error instanceof Error ? error.message : String(error);
            if (error instanceof Error) error.message = `${archivo} › ${caso.nombre}: ${detalle}`;
            throw error;
          }
        });
      }
    });
  }
});

describe('el corredor rechaza vectores mal formados', () => {
  const vacio: ArchivoVectores = { descripcion: 'x', reglas: {}, catalogo: [], casos: [] };

  it('un caso sin esperado falla', () => {
    expect(() => {
      ejecutarCaso(vacio, { nombre: 'sin esperado' });
    }).toThrow('no tiene «esperado»');
  });

  it('una clave desconocida en esperado falla', () => {
    expect(() => {
      ejecutarCaso(vacio, { nombre: 'typo', esperado: { condicion: {} } });
    }).toThrow('clave desconocida');
  });

  it('leerJson lee los esquemas del contrato', () => {
    expect(leerJson(`${RAIZ_REGLAS}reglas.schema.json`)).toMatchObject({ title: 'ReglasAcademicas' });
  });
});
