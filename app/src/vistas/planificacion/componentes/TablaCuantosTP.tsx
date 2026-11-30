import { SegmentedControl, Stack, Text } from '@mantine/core';
import { useState } from 'react';

import { claveCelda, MapaDeCalor } from '../../../ui';
import type { ModificadoresClic } from '../../../ui';
import type { CeldaTabla, ExigenciaVigente, ResultadoFecha } from '../calculo';
import { fechaCorta, pct, pctConRango } from './formato';

export interface PropsTablaCuantosTP {
  resultado: ResultadoFecha;
  /** N del escenario (se marca en la tabla). */
  exigenciaN: number;
  vigente: ExigenciaVigente | null;
  hayRango: boolean;
  /** Clic en una celda: fija N y selecciona la comisión (`null` si es el total). */
  alElegir: (n: number, comisionId: string | null, mod: ModificadoresClic) => void;
  seleccion: Readonly<Record<string, readonly string[]>>;
}

const TOTAL = 'total';

/** Tabla «cuántos TP pedir»: porcentaje de habilitados por cada N y comisión, como mapa de calor. */
export function TablaCuantosTP({ resultado, exigenciaN, vigente, hayRango, alElegir, seleccion }: PropsTablaCuantosTP) {
  const puedeProyectar = resultado.estado === 'ok';
  const [medida, setMedida] = useState<'proyectado' | 'hoy'>('proyectado');
  const usada = puedeProyectar ? medida : 'hoy';

  const filas = resultado.tabla.filas.map((f) => ({
    id: `n${String(f.n)}`,
    etiqueta: `${String(f.n)} TP${f.n === exigenciaN ? ' · escenario' : ''}${vigente !== null && f.n === vigente.n ? ' · vigente' : ''}`,
  }));
  const columnas = [...resultado.filas.map((f) => ({ id: f.comisionId, etiqueta: f.nombre })), { id: TOTAL, etiqueta: 'Total' }];
  const celdas: Record<string, { valor: number | null; texto: string }> = {};
  const poner = (n: number, columna: string, c: CeldaTabla | undefined) => {
    if (c === undefined) return;
    const valor = usada === 'hoy' ? c.hoy : c.proyectado;
    const texto =
      usada === 'hoy' || c.proyectado === null ? pct(c.hoy) : pctConRango({ central: c.proyectado, min: c.min ?? c.proyectado, max: c.max ?? c.proyectado }, hayRango);
    celdas[claveCelda(`n${String(n)}`, columna)] = { valor: valor === null ? null : valor * 100, texto };
  };
  for (const f of resultado.tabla.filas) {
    for (const c of resultado.filas) poner(f.n, c.comisionId, f.porComision[c.comisionId]);
    poner(f.n, TOTAL, f.total);
  }

  return (
    <Stack gap="xs">
      {puedeProyectar && (
        <SegmentedControl
          aria-label="Qué mostrar en la tabla"
          size="xs"
          data={[
            { value: 'proyectado', label: `Proyección al ${fechaCorta(resultado.fecha)}` },
            { value: 'hoy', label: 'Hoy' },
          ]}
          value={medida}
          onChange={(valor) => {
            setMedida(valor === 'hoy' ? 'hoy' : 'proyectado');
          }}
          style={{ alignSelf: 'flex-start' }}
        />
      )}
      <Text size="sm" c="dimmed">
        {usada === 'hoy'
          ? 'Porcentaje de la base que hoy cumpliría cada exigencia, con los TP que vencen hasta la fecha elegida.'
          : 'Proyección: porcentaje esperado de la base que cumpliría cada exigencia a la fecha elegida, con el ritmo observado (rango entre la peor y la mejor semana).'}
        {vigente !== null && ` «Vigente» es lo que hoy piden las reglas del dictado (${vigente.condicionNombre}).`}
      </Text>
      <MapaDeCalor
        escala="neutra"
        titulo={`Cuántos TP pedir (${usada === 'hoy' ? 'hoy' : 'proyección'}, al ${fechaCorta(resultado.fecha)})`}
        filas={filas}
        columnas={columnas}
        celdas={celdas}
        dominio={[0, 100]}
        dimensionColumna="comision"
        seleccion={seleccion}
        alClicCelda={(filaId, columnaId, mod) => {
          alElegir(Number(filaId.slice(1)), columnaId === TOTAL ? null : columnaId, mod);
        }}
      />
    </Stack>
  );
}

