/**
 * Núcleo de ECharts con solo lo que usa el tablero. Se importa con `import()` dinámico desde
 * `GraficoBase`, de modo que no forma parte del chunk inicial.
 */
import { BarChart, HeatmapChart, LineChart, PieChart } from 'echarts/charts';
import {
  AriaComponent,
  DatasetComponent,
  GridComponent,
  LegendComponent,
  TooltipComponent,
  VisualMapComponent,
} from 'echarts/components';
import * as echarts from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';

import { NOMBRE_TEMA_ECHARTS, temaEcharts } from '../nucleo/tema';

echarts.use([
  BarChart,
  LineChart,
  PieChart,
  HeatmapChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  VisualMapComponent,
  AriaComponent,
  DatasetComponent,
  SVGRenderer,
]);

echarts.registerTheme(NOMBRE_TEMA_ECHARTS.light, temaEcharts('light'));
echarts.registerTheme(NOMBRE_TEMA_ECHARTS.dark, temaEcharts('dark'));

export { echarts };
