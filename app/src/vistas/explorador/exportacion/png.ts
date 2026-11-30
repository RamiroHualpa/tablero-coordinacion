/**
 * Imagen PNG del gráfico con título y pie (filtros activos y fecha del corte). ECharts dibuja el gráfico en
 * SVG sin necesidad de pantalla (`ssr`); se compone con el título y el pie en un SVG propio y se rasteriza en
 * un `<canvas>`. Todo ocurre en el navegador. Los pasos están separados para poder probar la composición sin
 * navegador.
 */

import { NOMBRE_TEMA_ECHARTS } from '../../../nucleo/tema';

export interface DatosPng {
  titulo: string;
  pie: readonly string[];
  /** SVG completo del gráfico (con `width` y `height`). */
  svgGrafico: string;
  ancho: number;
  alto: number;
}

const ALTO_TITULO = 40;
const ALTO_LINEA = 18;
const MARGEN = 16;

export function escaparXml(texto: string): string {
  return texto.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

/** Parte un texto en líneas de hasta `maximo` caracteres, cortando en espacios. */
export function envolverTexto(texto: string, maximo: number): string[] {
  const lineas: string[] = [];
  let actual = '';
  for (const palabra of texto.split(/\s+/).filter((p) => p !== '')) {
    if (actual !== '' && actual.length + 1 + palabra.length > maximo) {
      lineas.push(actual);
      actual = palabra;
    } else {
      actual = actual === '' ? palabra : `${actual} ${palabra}`;
    }
  }
  if (actual !== '') lineas.push(actual);
  return lineas;
}

/** SVG final: fondo blanco, título arriba, el gráfico en el medio y el pie abajo. */
export function componerSvg(d: DatosPng): { svg: string; ancho: number; alto: number } {
  const maximoPorLinea = Math.max(40, Math.floor((d.ancho - 2 * MARGEN) / 6.2));
  const lineasPie = d.pie.flatMap((p) => envolverTexto(p, maximoPorLinea));
  const altoPie = lineasPie.length * ALTO_LINEA + MARGEN;
  const alto = ALTO_TITULO + d.alto + altoPie;
  const grafico = d.svgGrafico.replace(/^<svg\b/, `<svg x="0" y="${String(ALTO_TITULO)}"`);
  const textoPie = lineasPie
    .map((l, i) => `<text x="${String(MARGEN)}" y="${String(ALTO_TITULO + d.alto + MARGEN + i * ALTO_LINEA)}" font-size="12" fill="#475467">${escaparXml(l)}</text>`)
    .join('');
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${String(d.ancho)}" height="${String(alto)}" viewBox="0 0 ${String(d.ancho)} ${String(alto)}" font-family="sans-serif">` +
    `<rect width="100%" height="100%" fill="#ffffff"/>` +
    `<text x="${String(MARGEN)}" y="26" font-size="16" font-weight="bold" fill="#1d2939">${escaparXml(d.titulo)}</text>` +
    `${grafico}${textoPie}</svg>`;
  return { svg, ancho: d.ancho, alto };
}

/** Dibuja la opción de ECharts en un SVG, sin DOM (render del lado del servidor del propio ECharts). */
export async function svgDeOpcion(opcion: Record<string, unknown>, ancho: number, alto: number): Promise<string> {
  const { echarts } = await import('../../../ui/echarts');
  const instancia = echarts.init(null, NOMBRE_TEMA_ECHARTS.light, { renderer: 'svg', ssr: true, width: ancho, height: alto });
  try {
    instancia.setOption({ ...opcion, animation: false });
    return instancia.renderToSVGString();
  } finally {
    instancia.dispose();
  }
}

/** Rasteriza un SVG en un PNG (solo navegador: usa `Image` y `<canvas>`). */
export function svgAPng(svg: string, ancho: number, alto: number, escala = 2): Promise<Blob> {
  return new Promise((resolver, rechazar) => {
    const imagen = new Image();
    imagen.onload = () => {
      const lienzo = document.createElement('canvas');
      lienzo.width = ancho * escala;
      lienzo.height = alto * escala;
      const contexto = lienzo.getContext('2d');
      if (contexto === null) {
        rechazar(new Error('Este navegador no puede generar la imagen.'));
        return;
      }
      contexto.fillStyle = '#ffffff';
      contexto.fillRect(0, 0, lienzo.width, lienzo.height);
      contexto.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
      lienzo.toBlob((blob) => {
        if (blob === null) rechazar(new Error('No se pudo generar la imagen.'));
        else resolver(blob);
      }, 'image/png');
    };
    imagen.onerror = () => {
      rechazar(new Error('No se pudo generar la imagen.'));
    };
    imagen.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}

export interface OpcionesPng {
  titulo: string;
  pie: readonly string[];
  ancho?: number;
  alto?: number;
  /** Rasterizador (por omisión el del navegador); se reemplaza en las pruebas. */
  rasterizar?: (svg: string, ancho: number, alto: number) => Promise<Blob>;
}

export async function crearPng(opcion: Record<string, unknown>, o: OpcionesPng): Promise<Blob> {
  const ancho = o.ancho ?? 900;
  const alto = o.alto ?? 460;
  const svgGrafico = await svgDeOpcion(opcion, ancho, alto);
  const compuesto = componerSvg({ titulo: o.titulo, pie: o.pie, svgGrafico, ancho, alto });
  return (o.rasterizar ?? svgAPng)(compuesto.svg, compuesto.ancho, compuesto.alto);
}
