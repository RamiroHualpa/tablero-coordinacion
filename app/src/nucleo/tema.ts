import { createTheme } from '@mantine/core';

/** Tema base del tablero. */
export const tema = createTheme({
  primaryColor: 'indigo',
  defaultRadius: 'md',
});

export type EsquemaColor = 'light' | 'dark';
export type NivelValor = 'ok' | 'aviso' | 'critica' | 'neutro';

export interface ColoresSemanticos {
  ok: string;
  aviso: string;
  critica: string;
  neutro: string;
  texto: string;
  fondoPanel: string;
  borde: string;
}

const CLARO: ColoresSemanticos = {
  ok: '#16703a',
  aviso: '#8a5300',
  critica: '#b42318',
  neutro: '#475467',
  texto: '#1d2939',
  fondoPanel: '#ffffff',
  borde: '#d0d5dd',
};

const OSCURO: ColoresSemanticos = {
  ok: '#5fd68c',
  aviso: '#f5b942',
  critica: '#ff8a80',
  neutro: '#a8b0bd',
  texto: '#e6e9ef',
  fondoPanel: '#1f2430',
  borde: '#3b4252',
};

/** Colores semánticos con contraste AA contra el fondo del panel de cada esquema. */
export function coloresSemanticos(esquema: EsquemaColor): ColoresSemanticos {
  return esquema === 'dark' ? OSCURO : CLARO;
}

/**
 * Escala secuencial cálida (de menor a mayor): en ambos esquemas «más» se ve más rojo e intenso, porque
 * las medidas del mapa (deserción, demora) son peores cuanto más altas. Tipo YlOrRd en claro; en oscuro
 * va de un tono apagado cercano al fondo a un rojo anaranjado saliente. Nunca verde: se leería como «bien».
 */
const ESCALA_CLARA = ['#ffffcc', '#ffeda0', '#fed976', '#feb24c', '#fd8d3c', '#fc4e2a', '#e31a1c', '#b10026'];
const ESCALA_OSCURA = ['#3b3030', '#4f3326', '#66361f', '#7d3a1a', '#963d17', '#b13f16', '#cf4a1c', '#f0642c'];

export function escalaCalor(esquema: EsquemaColor): readonly string[] {
  return esquema === 'dark' ? ESCALA_OSCURA : ESCALA_CLARA;
}

/**
 * Escala secuencial neutra de un solo tono (azul, de menor a mayor): «más» se ve más intenso sin sugerir
 * que sea bueno ni malo. Es la que corresponde a medidas genéricas (explorador), donde lo alto puede ser
 * bueno (entregas) o malo (deserción).
 */
const NEUTRA_CLARA = ['#f7fbff', '#deebf7', '#c6dbef', '#9ecae1', '#6baed6', '#4292c6', '#2171b5', '#08519c'];
const NEUTRA_OSCURA = ['#262c36', '#22324a', '#1f3a5e', '#1d4472', '#1f5087', '#2b62a0', '#3f78b9', '#5b93d3'];

export function escalaNeutra(esquema: EsquemaColor): readonly string[] {
  return esquema === 'dark' ? NEUTRA_OSCURA : NEUTRA_CLARA;
}

export type TipoEscala = 'calor' | 'neutra';

/** Color de la escala para `valor` dentro de `dominio` (se acota a los extremos). */
export function colorDeEscala(
  esquema: EsquemaColor,
  valor: number,
  dominio: readonly [number, number],
  tipo: TipoEscala = 'calor',
): string {
  const escala = tipo === 'neutra' ? escalaNeutra(esquema) : escalaCalor(esquema);
  const [minimo, maximo] = dominio;
  const fraccion = maximo === minimo ? 0 : Math.min(1, Math.max(0, (valor - minimo) / (maximo - minimo)));
  const indice = Math.round(fraccion * (escala.length - 1));
  return escala[indice] ?? escala[0] ?? '#ffffff';
}

function luminancia(hex: string): number {
  const canales = [1, 3, 5].map((inicio) => {
    const c = Number.parseInt(hex.slice(inicio, inicio + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const [r = 0, g = 0, b = 0] = canales;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Razón de contraste WCAG entre dos colores `#rrggbb`. */
export function razonDeContraste(a: string, b: string): number {
  const la = luminancia(a);
  const lb = luminancia(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Texto negro o blanco, el que mejor contraste tiene sobre `fondo`. */
export function colorTextoSobre(fondo: string): string {
  return razonDeContraste(fondo, '#000000') >= razonDeContraste(fondo, '#ffffff') ? '#000000' : '#ffffff';
}

export interface MarcaDeNivel {
  simbolo: string;
  texto: string;
}

/** El significado nunca depende solo del color: cada nivel tiene símbolo y texto. */
export function marcaDeNivel(nivel: NivelValor): MarcaDeNivel {
  switch (nivel) {
    case 'ok':
      return { simbolo: '✓', texto: 'Sin problemas' };
    case 'aviso':
      return { simbolo: '▲', texto: 'Atención' };
    case 'critica':
      return { simbolo: '■', texto: 'Crítico' };
    case 'neutro':
      return { simbolo: '●', texto: 'Informativo' };
  }
}

/** Paleta categórica apta para daltonismo (Okabe-Ito). */
export const PALETA_CATEGORICA: readonly string[] = [
  '#0072b2',
  '#e69f00',
  '#009e73',
  '#cc79a7',
  '#56b4e9',
  '#d55e00',
  '#f0e442',
  '#000000',
];

export const NOMBRE_TEMA_ECHARTS: Record<EsquemaColor, string> = {
  light: 'tablero-claro',
  dark: 'tablero-oscuro',
};

/** Definición del tema de ECharts (se registra con `registerTheme` al inicializar `GraficoBase`). */
export function temaEcharts(esquema: EsquemaColor): Record<string, unknown> {
  const c = coloresSemanticos(esquema);
  const paleta =
    esquema === 'dark' ? PALETA_CATEGORICA.map((x) => (x === '#000000' ? '#ffffff' : x)) : PALETA_CATEGORICA;
  const eje = {
    axisLine: { lineStyle: { color: c.borde } },
    axisTick: { lineStyle: { color: c.borde } },
    axisLabel: { color: c.texto },
    splitLine: { lineStyle: { color: c.borde, opacity: 0.6 } },
  };
  return {
    color: paleta,
    backgroundColor: 'transparent',
    textStyle: { color: c.texto },
    title: { textStyle: { color: c.texto } },
    legend: { textStyle: { color: c.texto } },
    categoryAxis: eje,
    valueAxis: eje,
    tooltip: {
      backgroundColor: c.fondoPanel,
      borderColor: c.borde,
      textStyle: { color: c.texto },
    },
    visualMap: { color: [...escalaCalor(esquema)].reverse() },
  };
}
