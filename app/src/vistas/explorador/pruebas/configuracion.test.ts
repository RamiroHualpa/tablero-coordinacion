import { afterEach, describe, expect, it, vi } from 'vitest';

import { CLAVE_INTERNA } from '../fuentes/tipos';
import type { FilaPlana } from '../fuentes/tipos';
import { calcularPivot, crearConjuntoDeFuente } from '../pivot/calcular';
import {
  LIMITE_COLUMNAS,
  LIMITE_FILAS,
  LIMITE_MEDIDAS,
  VERSION_CONFIG,
  configVacia,
  etiquetaDeMedida,
  medidaAplicable,
} from '../pivot/config';
import type { ConfigPivot } from '../pivot/config';
import { validarDefinicion } from '../pivot/esquema';
import { LIMITE_SERIES, construirDatosGrafico, opcionBarrasOLineas, sugerirGrafico } from '../pivot/grafico';
import { capturarGlobales, filtrosGlobalesResueltos, periodoVigente, predicadosGlobales, resolverPeriodos } from '../pivot/globales';
import { agregarMedida, cambiarFuente, colocarCampo, moverCampo, quitarCampo, reordenarCampo } from '../pivot/operaciones';
import { PLANTILLAS } from '../pivot/plantillas';
import { LIMITE_URL, codificarConfig, decodificarConfig } from '../pivot/url';
import { entornoDeFuente, fuenteDelSeed } from './ayudasExplorador';

afterEach(() => {
  vi.unstubAllGlobals();
});

function ok(entrada: unknown): { config: ConfigPivot; avisos: string[] } {
  const r = validarDefinicion(entrada);
  if (!r.ok) throw new Error(r.error);
  return r;
}

describe('esquema de la definición', () => {
  it('una configuración vacía y las plantillas son válidas y no generan avisos', () => {
    expect(ok(configVacia()).avisos).toEqual([]);
    for (const p of PLANTILLAS) expect(ok(p.config()).avisos, p.titulo).toEqual([]);
    expect(VERSION_CONFIG).toBe(1);
  });

  it('rechaza una versión mayor que la soportada con un mensaje claro', () => {
    const r = validarDefinicion({ ...configVacia(), version: VERSION_CONFIG + 1 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/versión más nueva/);
    const mucho = validarDefinicion({ ...configVacia(), version: 99 });
    expect(mucho.ok).toBe(false);
  });

  it('rechaza versiones que no son enteros no negativos, objetos de otra forma y claves desconocidas', () => {
    expect(validarDefinicion({ ...configVacia(), version: 'uno' }).ok).toBe(false);
    expect(validarDefinicion({ ...configVacia(), version: -1 }).ok).toBe(false);
    expect(validarDefinicion({ ...configVacia(), version: 1.5 }).ok).toBe(false);
    expect(validarDefinicion(null).ok).toBe(false);
    expect(validarDefinicion([]).ok).toBe(false);
    expect(validarDefinicion('texto').ok).toBe(false);
    expect(validarDefinicion({ ...configVacia(), datos: [1, 2, 3] }).ok).toBe(false);
    expect(validarDefinicion({ ...configVacia(), fuente: 'personas' }).ok).toBe(false);
    expect(validarDefinicion({ ...configVacia(), filas: ['a', 'b', 'c', 'd'] }).ok).toBe(false);
    expect(validarDefinicion({ ...configVacia(), medidas: [{ tipo: 'inventada' }] }).ok).toBe(false);
  });

  it('una definición anterior (sin versión ni opciones) se migra', () => {
    const antigua = { fuente: 'resultados', filas: ['comision'], columnas: ['tipo_actividad'], medidas: [{ tipo: 'conteo' }] };
    const r = ok(antigua);
    expect(r.config.version).toBe(VERSION_CONFIG);
    expect(r.config.filas).toEqual(['comision']);
    expect(r.config.opciones).toEqual(configVacia().opciones);
    expect(r.config.totales.totales).toBe(true);
  });

  it('omite con aviso los campos que ya no existen', () => {
    const definicion: ConfigPivot = {
      ...configVacia('resultados'),
      filas: ['comision', 'campo_retirado'],
      columnas: ['otro_retirado'],
      medidas: [{ tipo: 'promedio', campo: 'medida_retirada' }, { tipo: 'conteo' }],
      filtros: [
        { campo: 'filtro_retirado', tipo: 'valores', valores: ['x'] },
        { campo: 'tipo_actividad', tipo: 'valores', valores: ['tp'] },
      ],
    };
    const r = ok(definicion);
    expect(r.config.filas).toEqual(['comision']);
    expect(r.config.columnas).toEqual([]);
    expect(r.config.medidas).toEqual([{ tipo: 'conteo' }]);
    expect(r.config.filtros).toHaveLength(1);
    expect(r.avisos).toEqual(
      expect.arrayContaining([
        'Se omitió el campo «campo_retirado» que ya no existe.',
        'Se omitió el campo «otro_retirado» que ya no existe.',
        'Se omitió el campo «medida_retirada» que ya no existe.',
        'Se omitió el campo «filtro_retirado» que ya no existe.',
      ]),
    );
    // Un campo repetido en la misma definición se avisa una sola vez.
    expect(r.avisos.filter((a) => a.includes('campo_retirado'))).toHaveLength(1);
  });

  it('una vista que se quedó sin medidas válidas vuelve al conteo y lo avisa; una medida usada como dimensión se omite', () => {
    const r = ok({ ...configVacia(), filas: ['nota'], medidas: [{ tipo: 'suma', campo: 'retirada' }] });
    expect(r.config.filas).toEqual([]);
    expect(r.config.medidas).toEqual([{ tipo: 'conteo' }]);
    expect(r.avisos.join(' ')).toMatch(/sin medidas válidas/);
    expect(r.avisos.join(' ')).toMatch(/es una medida, no una dimensión/);
  });

  it('los índices de medida quedan dentro de rango', () => {
    const r = ok({ ...configVacia(), orden: { por: 'valor', direccion: 'asc', medida: 2, columna: null }, color: { activo: true, medida: 2 } });
    expect(r.config.orden.medida).toBe(0);
    expect(r.config.color.medida).toBe(0);
  });
});

describe('configuración en la URL (c=)', () => {
  it('ida y vuelta de una configuración típica, por debajo del límite', async () => {
    const config: ConfigPivot = {
      ...configVacia('resultados'),
      filas: ['comision', 'semana_vencimiento'],
      columnas: ['tipo_actividad'],
      medidas: [{ tipo: 'promedio', campo: 'es_entregada' }, { tipo: 'conteo' }],
      filtros: [{ campo: 'materia', tipo: 'valores', valores: ['PROG1', 'PROG2'] }],
    };
    const { valor, cabe } = await codificarConfig(config);
    expect(cabe).toBe(true);
    expect(valor.length).toBeLessThan(LIMITE_URL);
    expect(valor).toMatch(/^z[A-Za-z0-9_-]+$/);
    expect(await decodificarConfig(valor)).toEqual(config);
  });

  it('una configuración grande no cabe: hay que guardar la vista', async () => {
    const valores = Array.from({ length: 200 }, (_, i) => `PROG${String(i)} · Comisión ${String(i * 7919)}-${String((i * 104729) % 9973)}`);
    const config: ConfigPivot = {
      ...configVacia(),
      filtros: ['comision', 'actividad', 'materia', 'tipo_actividad'].map((campo) => ({ campo, tipo: 'valores' as const, valores })),
    };
    const { cabe, valor } = await codificarConfig(config);
    expect(cabe).toBe(false);
    expect(valor.length).toBeGreaterThanOrEqual(LIMITE_URL);
  });

  it('sin compresión nativa se usa JSON en base64url y sigue funcionando', async () => {
    vi.stubGlobal('CompressionStream', undefined);
    const config = { ...configVacia(), filas: ['comision'] };
    const { valor } = await codificarConfig(config);
    expect(valor.startsWith('j')).toBe(true);
    expect(await decodificarConfig(valor)).toEqual(config);
  });

  it('rechaza valores que no son una configuración', async () => {
    await expect(decodificarConfig('xyz')).rejects.toThrow();
    await expect(decodificarConfig('zAAAA')).rejects.toThrow();
    await expect(decodificarConfig('j!!!')).rejects.toThrow();
  });

  it('no descomprime una entrada armada para inflarse', async () => {
    const compresor = new CompressionStream('deflate-raw');
    const escritor = compresor.writable.getWriter();
    void escritor.write(new Uint8Array(400_000)).then(() => escritor.close());
    const partes: Uint8Array[] = [];
    const lector = compresor.readable.getReader();
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      partes.push(value);
    }
    const bytes = Uint8Array.from(partes.flatMap((p) => [...p]));
    const texto = btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
    await expect(decodificarConfig(`z${texto}`)).rejects.toThrow(/demasiado grande/);
  });
});

describe('operaciones sobre las zonas', () => {
  it('no se puede agregar una cuarta dimensión a las filas ni una tercera a las columnas', () => {
    let c = configVacia('resultados');
    for (const campo of ['comision', 'materia', 'tipo_actividad']) c = colocarCampo(c, campo, 'filas').config;
    expect(c.filas).toHaveLength(LIMITE_FILAS);
    const r = colocarCampo(c, 'estado_alumno', 'filas');
    expect(r.config).toBe(c);
    expect(r.aviso).toMatch(/hasta 3 dimensiones/);

    let d = configVacia('resultados');
    d = colocarCampo(d, 'comision', 'columnas').config;
    d = colocarCampo(d, 'materia', 'columnas').config;
    expect(d.columnas).toHaveLength(LIMITE_COLUMNAS);
    expect(colocarCampo(d, 'entrega', 'columnas').aviso).toMatch(/hasta 2 dimensiones/);
  });

  it('una dimensión está en filas o en columnas, nunca en las dos; mover la saca de donde estaba', () => {
    let c = colocarCampo(configVacia('resultados'), 'comision', 'filas').config;
    c = colocarCampo(c, 'comision', 'columnas').config;
    expect(c.filas).toEqual([]);
    expect(c.columnas).toEqual(['comision']);
    const movido = moverCampo(c, 'comision', 'columnas', 'filas');
    expect(movido.config.filas).toEqual(['comision']);
    expect(movido.config.columnas).toEqual([]);
    // Si el destino está lleno, no se pierde el campo de su zona.
    let lleno = configVacia('resultados');
    for (const campo of ['comision', 'materia', 'tipo_actividad']) lleno = colocarCampo(lleno, campo, 'filas').config;
    lleno = colocarCampo(lleno, 'entrega', 'columnas').config;
    const fallido = moverCampo(lleno, 'entrega', 'columnas', 'filas');
    expect(fallido.aviso).not.toBeNull();
    expect(fallido.config.columnas).toEqual(['entrega']);
  });

  it('las medidas numéricas van a Medidas o Filtros y las dimensiones se cuentan, no se miden', () => {
    const base = configVacia('resultados');
    expect(colocarCampo(base, 'nota', 'filas').aviso).toMatch(/medida numérica/);
    expect(colocarCampo(base, 'comision', 'medidas').aviso).toMatch(/dimensión/);
    const conNota = colocarCampo(base, 'nota', 'medidas').config;
    expect(conNota.medidas).toEqual([{ tipo: 'conteo' }, { tipo: 'promedio', campo: 'nota' }]);
    const filtroNumerico = colocarCampo(base, 'nota', 'filtros').config;
    expect(filtroNumerico.filtros[0]).toEqual({ campo: 'nota', tipo: 'rango', desde: null, hasta: null });
    const filtroFecha = colocarCampo(base, 'vence', 'filtros').config;
    expect(filtroFecha.filtros[0]?.tipo).toBe('rango');
    expect(colocarCampo(base, 'tipo_actividad', 'filtros').config.filtros[0]).toEqual({ campo: 'tipo_actividad', tipo: 'valores', valores: [] });
  });

  it('una medida numérica sobre un campo de texto no está disponible y se explica por qué', () => {
    expect(medidaAplicable('promedio', 'resultados', 'comision')).toEqual({ ok: false, motivo: expect.stringMatching(/campo numérico/) as unknown });
    expect(medidaAplicable('promedio', 'resultados', 'nota').ok).toBe(true);
    expect(medidaAplicable('promedio', 'resultados', undefined).ok).toBe(false);
    expect(medidaAplicable('conteo', 'resultados', 'comision').ok).toBe(true);
    expect(medidaAplicable('distintos', 'indicadores', undefined).ok).toBe(false);
    const r = agregarMedida(configVacia('resultados'), { tipo: 'suma', campo: 'comision' });
    expect(r.aviso).toMatch(/campo numérico/);
    expect(r.config.medidas).toHaveLength(1);
  });

  it('hasta 3 medidas, sin repetir', () => {
    let c = configVacia('resultados');
    c = agregarMedida(c, { tipo: 'promedio', campo: 'nota' }).config;
    c = agregarMedida(c, { tipo: 'mediana', campo: 'nota' }).config;
    expect(c.medidas).toHaveLength(LIMITE_MEDIDAS);
    expect(agregarMedida(c, { tipo: 'maximo', campo: 'nota' }).aviso).toMatch(/hasta 3 medidas/);
    expect(agregarMedida(configVacia('resultados'), { tipo: 'conteo' }).aviso).toMatch(/ya está/);
  });

  it('quitar y reordenar campos reinicia lo que dependía de ellos', () => {
    let c = colocarCampo(colocarCampo(configVacia('resultados'), 'comision', 'filas').config, 'materia', 'filas').config;
    c = { ...c, colapsados: [['PROG1']], orden: { por: 'valor', direccion: 'desc', medida: 0, columna: 'tp' } };
    const r = reordenarCampo(c, 'materia', 'filas', -1);
    expect(r.filas).toEqual(['materia', 'comision']);
    expect(r.colapsados).toEqual([]);
    expect(r.orden.columna).toBeNull();
    expect(quitarCampo(r, 'materia', 'filas').filas).toEqual(['comision']);
    expect(reordenarCampo(r, 'materia', 'filas', -1)).toBe(r);
  });

  it('cambiar de fuente conserva los campos comunes y avisa de los que se pierden', () => {
    const origen: ConfigPivot = {
      ...configVacia('resultados'),
      filas: ['comision', 'tipo_actividad'],
      columnas: ['materia'],
      medidas: [{ tipo: 'promedio', campo: 'nota' }, { tipo: 'conteo' }],
      filtros: [
        { campo: 'periodo', tipo: 'valores', valores: ['2026-2C'] },
        { campo: 'entrega', tipo: 'valores', valores: ['Entregada'] },
      ],
      totales: { totales: false, subtotales: true },
    };
    const r = cambiarFuente(origen, 'indicadores');
    expect(r.config.fuente).toBe('indicadores');
    expect(r.config.filas).toEqual(['comision']);
    expect(r.config.columnas).toEqual(['materia']);
    expect(r.config.medidas).toEqual([{ tipo: 'conteo' }]);
    expect(r.config.filtros.map((f) => f.campo)).toEqual(['periodo']);
    expect(r.config.totales).toEqual({ totales: false, subtotales: true });
    expect(r.aviso).toMatch(/tipo_actividad/);
    expect(r.aviso).toMatch(/nota/);
    expect(cambiarFuente(origen, 'resultados')).toEqual({ config: origen, aviso: null });
    expect(ok(r.config).avisos).toEqual([]);
  });

  it('el nombre de cada medida es legible', () => {
    expect(etiquetaDeMedida({ tipo: 'promedio', campo: 'es_entregada' }, 'resultados')).toBe('% entregadas');
    expect(etiquetaDeMedida({ tipo: 'mediana', campo: 'dias_entrega' }, 'resultados')).toBe('Mediana de días de entrega');
    expect(etiquetaDeMedida({ tipo: 'porcentaje', base: 'columna' }, 'resultados')).toBe('% del total de columna');
    expect(etiquetaDeMedida({ tipo: 'distintos' }, 'resultados')).toBe('Alumnos distintos');
  });
});

describe('filtros globales y periodos relativos', () => {
  const periodos = [
    { codigo: '2026-1C', inicio: '2026-03-01', fin: '2026-07-31' },
    { codigo: '2026-2C', inicio: '2026-08-01', fin: '2026-12-20' },
    { codigo: '2027-1C', inicio: '2027-03-01', fin: '2027-07-31' },
  ];
  const catalogo = { periodos: periodos.map((p) => ({ ...p, id: p.codigo, nombre: p.codigo })) };

  it('el periodo vigente es el que contiene a hoy; entre periodos, el último que empezó', () => {
    expect(periodoVigente(catalogo, new Date('2026-11-21T13:00:00Z'))).toBe('2026-2C');
    expect(periodoVigente(catalogo, new Date('2027-03-02T13:00:00Z'))).toBe('2027-1C');
    expect(periodoVigente(catalogo, new Date('2027-01-15T13:00:00Z'))).toBe('2026-2C');
    expect(periodoVigente(catalogo, new Date('2025-01-01T00:00:00Z'))).toBe('2027-1C');
    expect(periodoVigente({ periodos: [] }, new Date())).toBeNull();
  });

  it('@periodo_actual se resuelve con el periodo del momento en que se abre la vista', () => {
    expect(resolverPeriodos(['@periodo_actual'], '2026-2C')).toEqual(['2026-2C']);
    expect(resolverPeriodos(['@periodo_actual'], '2027-1C')).toEqual(['2027-1C']);
    expect(resolverPeriodos(['2026-1C', '@periodo_actual', '2026-1C'], '2026-1C')).toEqual(['2026-1C']);
    expect(resolverPeriodos(['@periodo_actual'], null)).toEqual([]);
  });

  it('al guardar con filtros globales, el periodo vigente puede quedar como relativo', () => {
    const valores = { carrera: ['TUP'], campus: [], periodo: ['2026-2C'], materia: ['PROG1'], tipo: [], desde: null, hasta: null };
    const relativo = capturarGlobales(valores, { comision: ['PROG1 · Comisión 1'] }, { periodoRelativo: true, vigente: '2026-2C' });
    expect(relativo.filtros.periodo).toEqual(['@periodo_actual']);
    expect(relativo.seleccion).toEqual({ comision: ['PROG1 · Comisión 1'] });
    const fijo = capturarGlobales(valores, {}, { periodoRelativo: false, vigente: '2026-2C' });
    expect(fijo.filtros.periodo).toEqual(['2026-2C']);
    const otroPeriodo = capturarGlobales({ ...valores, periodo: ['2026-1C'] }, {}, { periodoRelativo: true, vigente: '2026-2C' });
    expect(otroPeriodo.filtros.periodo).toEqual(['2026-1C']);
    expect(filtrosGlobalesResueltos(relativo, '2027-1C').periodo).toEqual(['2027-1C']);
  });

  it('el tipo de actividad y el rango de fechas filtran las filas de resultados', () => {
    const filas: FilaPlana[] = [
      { [CLAVE_INTERNA]: 1, tipo_actividad: 'tp', vence: '2026-10-01' },
      { [CLAVE_INTERNA]: 2, tipo_actividad: 'parcial', vence: '2026-10-20' },
      { [CLAVE_INTERNA]: 3, tipo_actividad: 'tp', vence: '(sin dato)' },
    ];
    const conjunto = crearConjuntoDeFuente(filas);
    const contar = (predicados: ReturnType<typeof predicadosGlobales>): number => conjunto.filtrar(predicados).tamano;
    expect(contar(predicadosGlobales('resultados', { tipos: ['tp'], desde: null, hasta: null }))).toBe(2);
    expect(contar(predicadosGlobales('resultados', { tipos: [], desde: '2026-10-10', hasta: null }))).toBe(1);
    expect(contar(predicadosGlobales('resultados', { tipos: [], desde: null, hasta: '2026-10-10' }))).toBe(1);
    expect(predicadosGlobales('indicadores', { tipos: ['tp'], desde: '2026-10-10', hasta: null })).toEqual([]);
  });
});

describe('gráfico asociado', () => {
  const entorno = entornoDeFuente();
  const resultados = fuenteDelSeed('resultados', entorno);
  const conjunto = crearConjuntoDeFuente(resultados.filas);

  it('sugiere el tipo según la estructura', () => {
    const base = configVacia('resultados');
    expect(sugerirGrafico({ ...base, filas: ['semana_vencimiento'] })).toBe('lineas');
    expect(sugerirGrafico({ ...base, filas: ['comision'], columnas: ['semana_vencimiento'] })).toBe('lineas');
    expect(sugerirGrafico({ ...base, filas: ['comision'], columnas: ['tipo_actividad'] })).toBe('barras');
    expect(sugerirGrafico({ ...base, filas: ['comision'] })).toBe('barras');
    expect(sugerirGrafico(base)).toBe('barras');
  });

  it('el tipo elegido por la persona manda sobre el sugerido y se guarda con la vista', () => {
    const config: ConfigPivot = { ...configVacia('resultados'), filas: ['comision'], columnas: ['tipo_actividad'], grafico: { tipo: 'apiladas', medida: 0, series: [] } };
    const r = calcularPivot(conjunto, config);
    expect(construirDatosGrafico(r, config).tipo).toBe('apiladas');
    const opcion = opcionBarrasOLineas(construirDatosGrafico(r, config), String) as { series: { stack?: string; type: string }[] };
    expect(opcion.series.every((s) => s.stack === 'total' && s.type === 'bar')).toBe(true);
    expect(ok(config).config.grafico.tipo).toBe('apiladas');
  });

  it('arma las series desde la matriz de la tabla, sin recalcular', () => {
    const config: ConfigPivot = { ...configVacia('resultados'), filas: ['materia'], columnas: ['tipo_actividad'], medidas: [{ tipo: 'conteo' }] };
    const r = calcularPivot(conjunto, config);
    const datos = construirDatosGrafico(r, config);
    expect(datos.categorias.map((c) => c.etiqueta)).toEqual(r.filas.filter((f) => f.tipo === 'dato').map((f) => f.etiqueta));
    expect(datos.series.map((s) => s.etiqueta)).toEqual(r.columnas.filter((c) => !c.total).map((c) => c.ruta[0]));
    const total = datos.series.reduce((s, serie) => s + serie.valores.reduce<number>((a, v) => a + (v ?? 0), 0), 0);
    expect(total).toBe(resultados.filas.length);
    expect(datos.ocultas).toBe(0);
    expect(datos.transpuesto).toBe(false);
  });

  it('con más de 12 series muestra las 12 primeras por etiqueta, permite elegir y avisa de las ocultas', () => {
    const config: ConfigPivot = { ...configVacia('resultados'), filas: ['materia'], columnas: ['actividad'], medidas: [{ tipo: 'conteo' }] };
    const r = calcularPivot(conjunto, config);
    const todas = r.columnas.filter((c) => !c.total).length;
    expect(todas).toBeGreaterThan(LIMITE_SERIES);
    const datos = construirDatosGrafico(r, config);
    expect(datos.series).toHaveLength(LIMITE_SERIES);
    expect(datos.ocultas).toBe(todas - LIMITE_SERIES);
    expect(datos.todasLasSeries).toHaveLength(todas);
    expect(datos.series.map((s) => s.etiqueta)).toEqual(datos.todasLasSeries.slice(0, LIMITE_SERIES).map((s) => s.etiqueta));
    // La persona elige cuáles ver.
    const elegidas = datos.todasLasSeries.slice(-3).map((s) => s.etiqueta);
    const elegido = construirDatosGrafico(r, { ...config, grafico: { ...config.grafico, series: elegidas } });
    expect(elegido.series.map((s) => s.etiqueta)).toEqual(elegidas);
    expect(elegido.ocultas).toBe(todas - 3);
  });

  it('con el tiempo en las columnas las líneas se trasponen; con dos medidas se grafica la elegida', () => {
    const config: ConfigPivot = {
      ...configVacia('resultados'),
      filas: ['materia'],
      columnas: ['semana_vencimiento'],
      medidas: [{ tipo: 'conteo' }, { tipo: 'promedio', campo: 'es_entregada' }],
      grafico: { tipo: 'auto', medida: 1, series: [] },
    };
    const r = calcularPivot(conjunto, config);
    const datos = construirDatosGrafico(r, config);
    expect(datos.tipo).toBe('lineas');
    expect(datos.transpuesto).toBe(true);
    expect(datos.medida.etiqueta).toBe('% entregadas');
    expect(datos.categorias.every((c) => /^\d{4}-W\d{2}$/.test(c.etiqueta))).toBe(true);
    expect(datos.series.map((s) => s.etiqueta)).toEqual(r.filas.filter((f) => f.tipo === 'dato').map((f) => f.etiqueta));
  });

  it('el filtro cruzado de la tabla deja solo lo seleccionado', () => {
    const config: ConfigPivot = { ...configVacia('resultados'), filas: ['materia'], columnas: ['tipo_actividad'], medidas: [{ tipo: 'conteo' }] };
    const r = calcularPivot(conjunto, config);
    const materia = r.filas.find((f) => f.tipo === 'dato')?.etiqueta ?? '';
    const datos = construirDatosGrafico(r, config, { filtro: { materia: [materia], tipo_actividad: ['tp'] } });
    expect(datos.categorias.map((c) => c.etiqueta)).toEqual([materia]);
    expect(datos.series.map((s) => s.etiqueta)).toEqual(['tp']);
    const sinFiltro = construirDatosGrafico(r, config, { filtro: {} });
    expect(sinFiltro.categorias.length).toBeGreaterThan(1);
    const nada = construirDatosGrafico(r, config, { filtro: { materia: ['no existe'] } });
    expect(nada.vacio).toBe(true);
  });
});

describe('las plantillas de inicio', () => {
  const entorno = entornoDeFuente();
  it('cada plantilla carga fuente, zonas y medidas, y calcula una tabla con datos sobre el seed', () => {
    expect(PLANTILLAS.map((p) => p.titulo)).toEqual([
      'Entregas por comisión y actividad',
      'Deserción por comisión y semana',
      'Aprobados por tipo y materia',
    ]);
    for (const p of PLANTILLAS) {
      const config = p.config();
      const fuente = fuenteDelSeed(config.fuente, entorno);
      const r = calcularPivot(crearConjuntoDeFuente(fuente.filas), config);
      expect(r.filasEntrada, p.titulo).toBeGreaterThan(0);
      expect(r.filas.filter((f) => f.tipo === 'dato').length, p.titulo).toBeGreaterThan(0);
      expect(r.filas.some((f) => f.celdas.some((v) => v !== null)), p.titulo).toBe(true);
      expect(config.filas.length + config.columnas.length).toBe(2);
    }
  });
});
