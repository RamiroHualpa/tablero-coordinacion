// @vitest-environment node
import { unzipSync, strFromU8 } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { camposDe } from '../fuentes/campos';
import { CLAVE_INTERNA } from '../fuentes/tipos';
import type { FilaPlana } from '../fuentes/tipos';
import { BOM, aCsv, nombreDeArchivo, neutralizarFormula, sanearNombre } from '../exportacion/csv';
import { describirAlcance, lineasDeFiltros, lineasDeNotas, pieDeGrafico } from '../exportacion/documentacion';
import type { DatosDocumentacion } from '../exportacion/documentacion';
import { armarLibro } from '../exportacion/libro';
import { componerSvg, crearPng, envolverTexto } from '../exportacion/png';
import { construirGrilla, motivoDeRechazo } from '../exportacion/tabla';
import { escribirXlsx } from '../exportacion/xlsx';
import { calcularPivot, crearConjuntoDeFuente } from '../pivot/calcular';
import type { ResultadoPivot } from '../pivot/calcular';
import { CELDAS_MAXIMAS_EXPORTACION, configVacia } from '../pivot/config';
import type { ConfigPivot } from '../pivot/config';
import { construirDatosGrafico, opcionBarrasOLineas } from '../pivot/grafico';
import { entornoParaPerfil, fuenteDelSeed } from './ayudasExplorador';
import type { EntornoDeFuente } from './ayudasExplorador';

afterEach(() => {
  vi.unstubAllGlobals();
});

function fila(comision: string, tipo: string, nota: number | null, k: number): FilaPlana {
  return { [CLAVE_INTERNA]: k, comision, tipo_actividad: tipo, nota, es_entregada: nota === null ? 0 : 1 };
}

function tabla(config: Partial<ConfigPivot>, filas: FilaPlana[]): { resultado: ResultadoPivot; config: ConfigPivot } {
  const completa: ConfigPivot = { ...configVacia('resultados'), filas: ['comision'], columnas: ['tipo_actividad'], ...config };
  return { resultado: calcularPivot(crearConjuntoDeFuente(filas), completa), config: completa };
}

/** CSV sencillo a matriz (alcanza para las pruebas: respeta comillas dobles). */
function leerCsv(texto: string, separador: string): string[][] {
  const filas: string[][] = [];
  let celda = '';
  let fila: string[] = [];
  let entre = false;
  const cuerpo = texto.startsWith(BOM) ? texto.slice(1) : texto;
  for (let i = 0; i < cuerpo.length; i++) {
    const c = cuerpo.charAt(i);
    if (entre) {
      if (c === '"' && cuerpo.charAt(i + 1) === '"') {
        celda += '"';
        i++;
      } else if (c === '"') entre = false;
      else celda += c;
    } else if (c === '"') entre = true;
    else if (c === separador) {
      fila.push(celda);
      celda = '';
    } else if (c === '\r') {
      // el salto \r\n se cierra con \n
    } else if (c === '\n') {
      fila.push(celda);
      filas.push(fila);
      fila = [];
      celda = '';
    } else celda += c;
  }
  return filas;
}

const FILAS: FilaPlana[] = [
  fila('PROG1 · Comisión 1', 'tp', 10, 1),
  fila('PROG1 · Comisión 1', 'tp', 25, 2),
  fila('PROG1 · Comisión 1', 'parcial', 70, 1),
  fila('PROG1 · Comisión 2', 'tp', 55.5, 3),
];

describe('exportación a CSV', () => {
  const { resultado, config } = tabla({ medidas: [{ tipo: 'promedio', campo: 'nota' }] }, FILAS);
  const grilla = construirGrilla(resultado, config);

  it('empieza con la marca de orden de bytes y en el formato regional separa con ; y usa coma decimal', () => {
    const csv = aCsv(grilla, 'regional', config.opciones);
    expect(csv.startsWith(BOM)).toBe(true);
    expect(new TextEncoder().encode(csv).slice(0, 3)).toEqual(Uint8Array.from([0xef, 0xbb, 0xbf]));
    expect(csv.endsWith('\r\n')).toBe(true);
    const filas = leerCsv(csv, ';');
    // Todas las filas tienen las mismas columnas: Excel regional las separa bien.
    expect(new Set(filas.map((f) => f.length)).size).toBe(1);
    expect(filas[0]).toEqual(['Comisión', 'tp', 'parcial', 'Total']);
    expect(filas[1]).toEqual(['PROG1 · Comisión 1', '17,5', '70,0', '35,0']);
    expect(filas[2]).toEqual(['PROG1 · Comisión 2', '55,5', '', '55,5']);
    expect(filas[3]?.[0]).toBe('Total');
    expect(csv).toContain('Comisión');
  });

  it('el formato estándar usa coma como separador y punto decimal', () => {
    const csv = aCsv(grilla, 'estandar', config.opciones);
    const filas = leerCsv(csv, ',');
    expect(filas[1]).toEqual(['PROG1 · Comisión 1', '17.5', '70.0', '35.0']);
  });

  it('respeta los decimales elegidos y muestra el porcentaje como 0–100 o 0–1', () => {
    const t = tabla({ medidas: [{ tipo: 'promedio', campo: 'es_entregada' }], opciones: { decimales: 0, porcentaje: '0-100' } }, FILAS);
    const g = construirGrilla(t.resultado, t.config);
    expect(leerCsv(aCsv(g, 'estandar', t.config.opciones), ',')[1]).toEqual(['PROG1 · Comisión 1', '100', '100', '100']);
    const t01 = { ...t.config, opciones: { decimales: 0, porcentaje: '0-1' as const } };
    expect(leerCsv(aCsv(g, 'estandar', t01.opciones), ',')[1]).toEqual(['PROG1 · Comisión 1', '1.00', '1.00', '1.00']);
  });

  it('neutraliza las etiquetas que una planilla leería como fórmula, pero no los números negativos', () => {
    expect(neutralizarFormula('=SUMA(A1:A9)')).toBe("'=SUMA(A1:A9)");
    expect(neutralizarFormula('+54 261')).toBe("'+54 261");
    expect(neutralizarFormula('-cmd')).toBe("'-cmd");
    expect(neutralizarFormula('@usuario')).toBe("'@usuario");
    expect(neutralizarFormula('\tcmd')).toBe("'\tcmd");
    expect(neutralizarFormula('Normal = 1')).toBe('Normal = 1');
    const peligrosas = ['=1+1', '+2', '-3', '@x'].map((c, i) => fila(c, 'tp', -5 - i, i));
    const t = tabla({ columnas: [], medidas: [{ tipo: 'suma', campo: 'nota' }], totales: { totales: false, subtotales: false } }, peligrosas);
    const csv = aCsv(construirGrilla(t.resultado, t.config), 'estandar', t.config.opciones);
    const filas = leerCsv(csv, ',');
    const etiquetas = filas.slice(1).map((f) => f[0]);
    expect(etiquetas.sort()).toEqual(["'+2", "'-3", "'=1+1", "'@x"].sort());
    // Los números negativos son números: no llevan comilla.
    expect(filas.slice(1).map((f) => f[1]).sort()).toEqual(['-5.0', '-6.0', '-7.0', '-8.0']);
  });

  it('escapa comillas, saltos de línea y el separador dentro de una etiqueta', () => {
    const t = tabla({ columnas: [], medidas: [{ tipo: 'conteo' }], totales: { totales: false, subtotales: false } }, [
      fila('con "comillas"; y punto y coma', 'tp', 1, 1),
      fila('línea\ndoble', 'tp', 1, 2),
    ]);
    const csv = aCsv(construirGrilla(t.resultado, t.config), 'regional', t.config.opciones);
    const filas = leerCsv(csv, ';');
    expect(filas.map((f) => f[0])).toEqual(expect.arrayContaining(['con "comillas"; y punto y coma', 'línea\ndoble']));
    expect(new Set(filas.map((f) => f.length)).size).toBe(1);
  });

  it('el nombre del archivo lleva el nombre de la vista y la fecha, sin caracteres no válidos', () => {
    const fecha = new Date('2026-11-21T13:00:00Z');
    expect(nombreDeArchivo('Entregas por tipo y semana', 'csv', fecha)).toBe('explorador_Entregas-por-tipo-y-semana_2026-11-21.csv');
    expect(nombreDeArchivo('Mía/ vista: "rara"*?<>|', 'xlsx', fecha)).toBe('explorador_Mia-vista-rara_2026-11-21.xlsx');
    expect(nombreDeArchivo('../../etc/passwd', 'png', fecha)).toBe('explorador_etc-passwd_2026-11-21.png');
    expect(sanearNombre('   ')).toBe('sin-nombre');
    expect(sanearNombre('a'.repeat(200))).toHaveLength(60);
    // A medianoche UTC todavía es el día anterior en Mendoza.
    expect(nombreDeArchivo('x', 'csv', new Date('2026-11-22T01:00:00Z'))).toBe('explorador_x_2026-11-21.csv');
  });
});

describe('límite de la exportación', () => {
  it('una tabla de más de 100 000 celdas se rechaza y se sugiere acotar los filtros', () => {
    expect(motivoDeRechazo(CELDAS_MAXIMAS_EXPORTACION)).toBeNull();
    expect(motivoDeRechazo(10)).toBeNull();
    const motivo = motivoDeRechazo(CELDAS_MAXIMAS_EXPORTACION + 1);
    expect(motivo).toMatch(/100\.000/);
    expect(motivo).toMatch(/filtros/);
    // La cuenta sale de la tabla real: filas por columnas.
    const filas = Array.from({ length: 400 }, (_, i) => fila(`C${String(i)}`, `T${String(i % 300)}`, i, i));
    const t = tabla({ medidas: [{ tipo: 'conteo' }] }, filas);
    expect(construirGrilla(t.resultado, t.config).celdas).toBe(t.resultado.filas.length * t.resultado.columnas.length);
    expect(construirGrilla(t.resultado, t.config).celdas).toBeGreaterThan(CELDAS_MAXIMAS_EXPORTACION);
    expect(motivoDeRechazo(construirGrilla(t.resultado, t.config).celdas)).not.toBeNull();
  });
});

function documentacion(entorno: EntornoDeFuente, config: ConfigPivot, resultado: ResultadoPivot, extra: Partial<DatosDocumentacion> = {}): DatosDocumentacion {
  const fuente = fuenteDelSeed(config.fuente, entorno);
  return {
    config,
    nombreVista: 'Entregas por tipo',
    catalogo: entorno.catalogo,
    globales: { carrera: [], campus: [], periodo: [], materia: [], tipo: [], desde: null, hasta: null },
    seleccion: {},
    comisionIds: entorno.contexto.comisionIds,
    comisionesConDatos: fuente.comisionesConDatos,
    cortes: fuente.cortes,
    desactualizadas: [],
    cargaIncompleta: false,
    excluidos: resultado.medidas.map((m) => ({ medida: m.etiqueta, campo: m.campo ?? '', cantidad: m.excluidos })),
    rol: 'admin',
    ahora: new Date('2026-11-21T13:00:00Z'),
    vigente: '2026-2C',
    ...extra,
  };
}

/** Texto de todas las celdas de todas las hojas, para buscar lo que no debe aparecer. */
function textoDelLibro(archivos: Record<string, Uint8Array>): string {
  return Object.entries(archivos)
    .filter(([nombre]) => /sharedStrings|worksheets|workbook\.xml$/.test(nombre))
    .map(([, bytes]) => strFromU8(bytes))
    .join('\n');
}

describe('exportación a XLSX', () => {
  it('abre con las hojas Tabla, Filtros y Notas, números numéricos y porcentajes con formato', async () => {
    const entorno = await entornoParaPerfil('admin');
    const fuente = fuenteDelSeed('resultados', entorno);
    const config: ConfigPivot = {
      ...configVacia('resultados'),
      filas: ['materia'],
      columnas: ['tipo_actividad'],
      medidas: [{ tipo: 'promedio', campo: 'es_entregada' }, { tipo: 'conteo' }, { tipo: 'promedio', campo: 'nota' }],
    };
    const resultado = calcularPivot(crearConjuntoDeFuente(fuente.filas), config);
    const grilla = construirGrilla(resultado, config);
    const blob = await escribirXlsx(armarLibro(grilla, documentacion(entorno, config, resultado)));
    expect(blob.size).toBeGreaterThan(1000);
    const archivos = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    const libro = strFromU8(archivos['xl/workbook.xml'] ?? new Uint8Array());
    expect([...libro.matchAll(/<sheet [^>]*name="([^"]+)"/g)].map((m) => m[1])).toEqual(['Tabla', 'Filtros', 'Notas']);

    const hoja1 = strFromU8(archivos['xl/worksheets/sheet1.xml'] ?? new Uint8Array());
    const estilos = strFromU8(archivos['xl/styles.xml'] ?? new Uint8Array());
    // Hay celdas numéricas (sin tipo de texto) y el formato de porcentaje y de decimales está definido.
    const celdas = [...hoja1.matchAll(/<c r="([A-Z]+\d+)"([^>]*)>(.*?)<\/c>/g)];
    const numericas = celdas.filter((m) => !/t="(s|inlineStr|str)"/.test(m[2] ?? '') && /<v>-?\d/.test(m[3] ?? ''));
    expect(numericas.length).toBeGreaterThan(10);
    expect(estilos).toContain('0.0&quot; %&quot;');
    expect(estilos).toMatch(/formatCode="0\.0"/);
    expect(estilos).toMatch(/formatCode="0"/);
    // Un valor concreto: el conteo de la primera materia y tipo coincide con el cálculo.
    const primeroConteo = resultado.filas[0]?.celdas[resultado.columnas.findIndex((c) => c.medida === 1)];
    expect(hoja1).toContain(`<v>${String(primeroConteo)}</v>`);
    // Ancho legible de las columnas.
    expect(hoja1).toMatch(/<cols>/);
  });

  it('Filtros y Notas describen el alcance y los cortes sin nombres de personas', async () => {
    const entorno = await entornoParaPerfil('admin');
    const config: ConfigPivot = {
      ...configVacia('resultados'),
      filas: ['materia'],
      medidas: [{ tipo: 'mediana', campo: 'nota' }],
      filtros: [
        { campo: 'periodo', tipo: 'valores', valores: ['@periodo_actual'] },
        { campo: 'dias_entrega', tipo: 'rango', desde: -5, hasta: null },
      ],
    };
    const resultado = calcularPivot(crearConjuntoDeFuente(fuenteDelSeed('resultados', entorno).filas), config, { periodoActual: '2026-2C' });
    const d = documentacion(entorno, config, resultado, {
      globales: { carrera: ['TUP'], campus: [], periodo: ['@periodo_actual'], materia: [], tipo: ['tp'], desde: null, hasta: null, docente: ['123'] },
      seleccion: { comision: ['PROG1 · Comisión 1'] },
      desactualizadas: [{ nombre: 'PROG2 · Comisión 4', ultimoCorte: '2026-11-01T13:00:00Z' }],
      cargaIncompleta: true,
    });
    const filtros = Object.fromEntries(lineasDeFiltros(d).filter(([, v]) => v !== ''));
    expect(filtros.Fuente).toBe('Resultados (por alumno y actividad)');
    expect(filtros.Carrera).toBe('TUP');
    expect(filtros.Periodo).toBe('periodo vigente (2026-2C)');
    expect(filtros['Tipo de actividad']).toBe('tp');
    expect(filtros.Docente).toMatch(/no se exportan nombres/);
    expect(filtros.Comisión).toBe('PROG1 · Comisión 1');
    expect(filtros['Exportado el']).toBe('21/11/2026 10:00');
    expect(filtros['Cortes de datos incluidos']).toMatch(/\d{2}\/\d{2}\/2026 \d{2}:\d{2}/);
    expect(JSON.stringify(lineasDeFiltros(d))).toContain('Días de entrega: desde -5');

    const notas = lineasDeNotas(d).map(([a, b]) => `${a} ${b}`).join('\n');
    expect(notas).toContain('Administración');
    expect(notas).toMatch(/Comisiones de PROG1 2026-2C: 4 de 4/);
    expect(notas).toMatch(/Comisiones de PROG2 2026-2C: 4 de 4/);
    expect(notas).toContain('PROG2 · Comisión 4');
    expect(notas).toMatch(/sin nota excluidos/);
    expect(notas).toMatch(/pueden estar incompletos/);

    const blob = await escribirXlsx(armarLibro(construirGrilla(resultado, config), d));
    const texto = textoDelLibro(unzipSync(new Uint8Array(await blob.arrayBuffer())));
    expect(texto).toContain('Comisiones de PROG1 2026-2C');
  });
});

describe('el perfil de tutor exporta solo lo suyo', () => {
  it('ningún valor del archivo pertenece a otra comisión ni contiene apellidos o nombres del seed', async () => {
    const tutor = await entornoParaPerfil('tutor');
    expect(tutor.catalogo.comisiones).toHaveLength(1);
    const propia = tutor.catalogo.comisiones[0];
    const completa = propia === undefined ? undefined : tutor.catalogo.completaPorComisionId.get(propia.id);
    expect(completa).toBeDefined();
    const etiquetaPropia = `${completa?.materia.codigo ?? ''} · ${completa?.comision.nombre ?? ''}`;

    const completoAdmin = await entornoParaPerfil('admin');
    const todasLasEtiquetas = completoAdmin.catalogo.comisionesCompletas.map((c) => `${c.materia.codigo} · ${c.comision.nombre}`);
    const ajenas = todasLasEtiquetas.filter((e) => e !== etiquetaPropia);
    expect(ajenas.length).toBe(11);

    const config: ConfigPivot = {
      ...configVacia('resultados'),
      filas: ['comision'],
      columnas: ['tipo_actividad'],
      medidas: [{ tipo: 'promedio', campo: 'es_entregada' }, { tipo: 'distintos' }],
    };
    const fuente = fuenteDelSeed('resultados', tutor);
    const resultado = calcularPivot(crearConjuntoDeFuente(fuente.filas), config);
    expect(resultado.filas.filter((f) => f.tipo === 'dato').map((f) => f.etiqueta)).toEqual([etiquetaPropia]);
    const d = documentacion(tutor, config, resultado, { rol: 'tutor' });
    const grilla = construirGrilla(resultado, config);

    const csv = aCsv(grilla, 'regional', config.opciones);
    const libro = await escribirXlsx(armarLibro(grilla, d));
    const xlsx = textoDelLibro(unzipSync(new Uint8Array(await libro.arrayBuffer())));
    const notas = lineasDeNotas(d).map(([a, b]) => `${a} ${b}`).join('\n');

    const apellidos = tutor.seed.tablas.alumno.map((a) => a.apellido).filter((a) => a.length >= 4);
    const nombres = tutor.seed.tablas.alumno.map((a) => a.nombres).filter((a) => a.length >= 4);
    const docentes = tutor.seed.tablas.docente_comision.map((x) => x.nombre).filter((a) => a.length >= 4);
    for (const [nombre, contenido] of [['CSV', csv], ['XLSX', xlsx], ['Notas', notas]] as const) {
      if (nombre !== 'Notas') expect(contenido, nombre).toContain(etiquetaPropia);
      for (const ajena of ajenas) expect(contenido, `${nombre}: ${ajena}`).not.toContain(ajena);
      for (const persona of [...apellidos, ...nombres, ...docentes]) expect(contenido, `${nombre}: ${persona}`).not.toContain(persona);
    }
    expect(notas).toContain('Tutoría');
    expect(notas).toMatch(/Comisiones de PROG1 2026-2C: 1 de 1/);
    expect(notas).not.toMatch(/PROG[23]/);
    // Los otros dictados ni siquiera se mencionan: solo cuentan comisiones dentro de lo que la persona ve.
    expect(describirAlcance(tutor.catalogo, tutor.contexto.comisionIds)).toEqual(['Comisiones de PROG1 2026-2C: 1 de 1']);
  });
});

describe('imagen PNG del gráfico', () => {
  const { resultado, config } = tabla({ medidas: [{ tipo: 'conteo' }] }, FILAS);
  const datos = construirDatosGrafico(resultado, config);

  // Carga ECharts en Node: con la suite completa en paralelo puede tardar más de 30 s.
  it('compone el título, el gráfico y el pie con los filtros y la fecha del corte', { timeout: 120_000 }, async () => {
    const pie = pieDeGrafico({
      config: { ...config, filtros: [{ campo: 'tipo_actividad', tipo: 'valores', valores: ['tp'] }] },
      globales: { carrera: ['TUP'], campus: [], periodo: ['2026-2C'], materia: [], tipo: [], desde: null, hasta: null },
      seleccion: {},
      cortes: ['2026-11-14T13:00:00Z', '2026-11-20T13:00:00Z'],
      catalogo: undefined,
      vigente: null,
    });
    expect(pie[0]).toBe('Filtros: Carrera: TUP · Periodo: 2026-2C · Tipo de actividad: tp');
    expect(pie[1]).toBe('Datos al 20/11/2026 10:00');
    let recibido = '';
    const blob = await crearPng(opcionBarrasOLineas(datos, String), {
      titulo: 'Entregas <por> comisión & tipo',
      pie,
      rasterizar: (svg) => {
        recibido = svg;
        return Promise.resolve(new Blob(['png'], { type: 'image/png' }));
      },
    });
    expect(blob.type).toBe('image/png');
    expect(recibido).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="900" height="\d+"/);
    expect(recibido).toContain('Entregas &lt;por&gt; comisión &amp; tipo');
    expect(recibido).toContain('Filtros: Carrera: TUP');
    expect(recibido).toContain('Datos al 20/11/2026 10:00');
    // El gráfico de ECharts va dentro, con sus categorías.
    expect(recibido).toMatch(/<svg x="0" y="40"/);
    expect(recibido).toContain('PROG1 · Comisión 1');
    expect(recibido).toContain('tp');
  });

  it('el pie largo se parte en varias líneas y el texto se escapa', () => {
    const lineas = envolverTexto('uno dos tres cuatro cinco seis', 12);
    expect(lineas).toEqual(['uno dos tres', 'cuatro cinco', 'seis']);
    const { svg, alto } = componerSvg({ titulo: 'T', pie: ['x '.repeat(300)], svgGrafico: '<svg width="100" height="50"></svg>', ancho: 400, alto: 50 });
    expect(alto).toBeGreaterThan(50 + 40 + 5 * 18);
    expect(svg.match(/<text /g)?.length).toBeGreaterThan(4);
  });
});

describe('sin peticiones de red', () => {
  it('generar CSV, XLSX y PNG no usa fetch ni XMLHttpRequest ni sendBeacon', async () => {
    const fetchEspia = vi.fn(() => Promise.reject(new Error('sin red')));
    const xhr = vi.fn();
    const beacon = vi.fn();
    vi.stubGlobal('fetch', fetchEspia);
    vi.stubGlobal('XMLHttpRequest', xhr);
    vi.stubGlobal('navigator', { sendBeacon: beacon });
    const { resultado, config } = tabla({ medidas: [{ tipo: 'conteo' }] }, FILAS);
    const grilla = construirGrilla(resultado, config);
    aCsv(grilla, 'regional', config.opciones);
    await escribirXlsx({ hojas: [{ nombre: 'Tabla', filas: [[{ t: 'texto', v: 'x' }]] }] });
    await crearPng({ series: [] }, { titulo: 't', pie: [], rasterizar: () => Promise.resolve(new Blob(['x'])) });
    expect(fetchEspia).not.toHaveBeenCalled();
    expect(xhr).not.toHaveBeenCalled();
    expect(beacon).not.toHaveBeenCalled();
  });

  it('las columnas de cada fuente existen para el CSV (consistencia con la lista de campos)', () => {
    for (const id of ['resultados', 'alumnos', 'indicadores'] as const) expect(camposDe(id).length).toBeGreaterThan(8);
  });
});
