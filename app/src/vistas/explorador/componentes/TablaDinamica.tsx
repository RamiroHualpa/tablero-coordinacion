import { ActionIcon, Group, Table, Text, useComputedColorScheme } from '@mantine/core';
import type { CSSProperties, MouseEvent, ReactNode } from 'react';

import { colorDeEscala, colorTextoSobre, escalaNeutra } from '../../../nucleo/tema';
import { modificadoresDe } from '../../../ui';
import type { ModificadoresClic } from '../../../ui';
import { campoDe } from '../fuentes/campos';
import { claveDeColumnaOrden } from '../pivot/calcular';
import type { ColumnaCalculada, FilaCalculada, ResultadoPivot } from '../pivot/calcular';
import { LIMITE_FILAS_EN_PANTALLA, textoExcluidos } from '../pivot/config';
import type { ConfigPivot } from '../pivot/config';
import { formatearValor } from '../pivot/formato';

export interface PropsTablaDinamica {
  resultado: ResultadoPivot;
  config: ConfigPivot;
  /** Selección cruzada vigente, por dimensión. */
  seleccion: Readonly<Record<string, readonly string[]>>;
  /** Clic en un encabezado o una celda: selecciona esas dimensiones con esos valores. */
  alSeleccionar: (dimensiones: readonly string[], valores: readonly string[], mod: ModificadoresClic) => void;
  alAlternarGrupo: (ruta: readonly string[]) => void;
  /** Doble clic en una fila de datos (o botón «Perforar»). */
  alPerforar: (fila: FilaCalculada) => void;
  alOrdenar: (columna: ColumnaCalculada) => void;
}

const OCULTO: CSSProperties = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' };
const BOTON: CSSProperties = { all: 'unset', cursor: 'pointer', textDecoration: 'underline dotted', textUnderlineOffset: 3 };

export function TablaDinamica({ resultado, config, seleccion, alSeleccionar, alAlternarGrupo, alPerforar, alOrdenar }: PropsTablaDinamica) {
  const esquema = useComputedColorScheme('light');
  const { filasDim, columnasDim, columnas, medidas } = resultado;
  const R = filasDim.length;
  const C = columnasDim.length;
  const izquierda = Math.max(R, 1);
  const conFilaDeMedidas = C === 0 || medidas.length > 1;
  const nEncabezados = C + (conFilaDeMedidas ? 1 : 0);
  const nombreDe = (id: string): string => campoDe(config.fuente, id)?.etiqueta ?? id;
  const tieneTotalColumna = columnas.some((c) => c.total);
  const hay = (dim: string): boolean => (seleccion[dim]?.length ?? 0) > 0;
  const hayEleccionFila = filasDim.some(hay);
  const hayEleccionColumna = columnasDim.some(hay);
  const hayEleccion = hayEleccionFila || hayEleccionColumna;

  const filaElegida = (ruta: readonly string[]): boolean =>
    ruta.length > 0 && ruta.every((valor, i) => !hay(filasDim[i] ?? '') || (seleccion[filasDim[i] ?? ''] ?? []).includes(valor));
  const columnaElegida = (ruta: readonly string[]): boolean =>
    ruta.every((valor, i) => !hay(columnasDim[i] ?? '') || (seleccion[columnasDim[i] ?? ''] ?? []).includes(valor));

  const clasificacionDeOrden = (c: ColumnaCalculada): 'ascending' | 'descending' | 'none' => {
    const o = config.orden;
    if (o.por !== 'valor' || o.medida !== c.medida || o.columna !== claveDeColumnaOrden(c)) return 'none';
    return o.direccion === 'asc' ? 'ascending' : 'descending';
  };

  // --- Encabezados de columna ----------------------------------------------------------------------
  const encabezados: ReactNode[] = [];
  for (let nivel = 0; nivel < nEncabezados; nivel++) {
    const celdas: ReactNode[] = [];
    if (nivel === 0) {
      celdas.push(
        <Table.Th key="esquina" colSpan={izquierda} rowSpan={nEncabezados} scope="col" style={{ minWidth: 140 }}>
          {R > 0 ? filasDim.map(nombreDe).join(' › ') : (medidas[0]?.etiqueta ?? '')}
        </Table.Th>,
      );
    }
    if (nivel < C) {
      let i = 0;
      while (i < columnas.length) {
        const c = columnas[i];
        if (c === undefined || c.total) {
          i++;
          continue;
        }
        const clave = c.ruta.slice(0, nivel + 1).join('\u0001');
        let j = i;
        while (j < columnas.length && columnas[j]?.total !== true && columnas[j]?.ruta.slice(0, nivel + 1).join('\u0001') === clave) j++;
        const ruta = c.ruta.slice(0, nivel + 1);
        const elegida = columnaElegida(ruta) && hayEleccionColumna;
        celdas.push(
          <Table.Th key={`g-${clave}`} colSpan={j - i} scope={j - i > 1 ? 'colgroup' : 'col'} style={{ textAlign: 'center', opacity: hayEleccionColumna && !elegida ? 0.5 : 1 }}>
            <button
              type="button"
              style={{ ...BOTON, fontWeight: elegida ? 700 : undefined }}
              aria-pressed={elegida}
              onClick={(e) => {
                alSeleccionar(columnasDim.slice(0, nivel + 1), ruta, modificadoresDe(e));
              }}
            >
              {ruta[nivel]}
            </button>
          </Table.Th>,
        );
        i = j;
      }
      if (nivel === 0 && tieneTotalColumna) {
        celdas.push(
          <Table.Th key="total" colSpan={medidas.length} rowSpan={C} scope={medidas.length > 1 ? 'colgroup' : 'col'} style={{ textAlign: 'center' }}>
            Total
          </Table.Th>,
        );
      }
    } else {
      // Fila de medidas: una celda por columna, con el control de orden.
      for (const c of columnas) {
        const medida = medidas[c.medida];
        const orden = clasificacionDeOrden(c);
        celdas.push(
          <Table.Th key={c.id} scope="col" aria-sort={orden} style={{ textAlign: 'right' }}>
            <Group gap={2} justify="flex-end" wrap="nowrap">
              <span>{c.total && medidas.length === 1 ? 'Total' : (medida?.etiqueta ?? '')}</span>
              <ActionIcon
                variant="subtle"
                size="xs"
                aria-label={`Ordenar por ${[...c.ruta, medida?.etiqueta ?? ''].filter((t) => t !== '').join(' · ')}${c.total ? ' (total)' : ''}`}
                onClick={() => {
                  alOrdenar(c);
                }}
              >
                {orden === 'ascending' ? '▲' : orden === 'descending' ? '▼' : '↕'}
              </ActionIcon>
            </Group>
          </Table.Th>,
        );
      }
    }
    encabezados.push(<Table.Tr key={`e-${String(nivel)}`}>{celdas}</Table.Tr>);
  }

  // Con una sola medida y columnas, cada columna de la última fila de encabezado tiene también su control de orden.
  const ordenEnUltimaFila = !conFilaDeMedidas && C > 0;

  // --- Filas -------------------------------------------------------------------------------------------
  const visibles = resultado.filas.slice(0, LIMITE_FILAS_EN_PANTALLA);
  const color = config.color.activo;
  const rango = resultado.rangos[config.color.medida] ?? null;

  const cuerpo = visibles.map((f, idx) => {
    const previa = visibles[idx - 1];
    const k = f.ruta.length;
    const elegida = hayEleccionFila && f.tipo !== 'total' && filaElegida(f.ruta);
    const atenuada = hayEleccionFila && f.tipo !== 'total' && f.tipo !== 'subtotal' && !elegida;
    const celdasDeEncabezado: ReactNode[] = [];

    const etiquetaDe = (nivel: number, texto: string, esHoja: boolean): ReactNode => {
      const ruta = f.ruta.slice(0, nivel + 1);
      const esGrupo = nivel < R - 1;
      const nivelElegido = hay(filasDim[nivel] ?? '') && (seleccion[filasDim[nivel] ?? ''] ?? []).includes(texto);
      return (
        <Group gap={4} wrap="nowrap">
          {esGrupo && f.tipo === 'colapsada' && nivel === k - 1 && (
            <ActionIcon
              variant="subtle"
              size="xs"
              aria-expanded={false}
              aria-label={`Expandir ${texto}`}
              onClick={() => {
                alAlternarGrupo(ruta);
              }}
            >
              ▸
            </ActionIcon>
          )}
          {esGrupo && !(f.tipo === 'colapsada' && nivel === k - 1) && (
            <ActionIcon
              variant="subtle"
              size="xs"
              aria-expanded
              aria-label={`Contraer ${texto}`}
              onClick={() => {
                alAlternarGrupo(ruta);
              }}
            >
              ▾
            </ActionIcon>
          )}
          <button
            type="button"
            style={{ ...BOTON, fontWeight: elegida || nivelElegido ? 700 : undefined }}
            aria-pressed={nivelElegido}
            onClick={(e: MouseEvent) => {
              // El segundo clic de un doble clic no alterna otra vez la selección.
              if (e.detail > 1) return;
              alSeleccionar(filasDim.slice(0, nivel + 1), ruta, modificadoresDe(e));
            }}
            onDoubleClick={() => {
              if (esGrupo) alAlternarGrupo(ruta);
              else if (esHoja) alPerforar(f);
            }}
          >
            {texto}
          </button>
          {esHoja && f.tipo === 'dato' && (
            <ActionIcon
              variant="subtle"
              size="xs"
              aria-label={`Perforar ${texto}`}
              onClick={() => {
                alPerforar(f);
              }}
            >
              ⤵
            </ActionIcon>
          )}
          {elegida && nivel === k - 1 && <span style={OCULTO}>(seleccionada)</span>}
        </Group>
      );
    };

    if (f.tipo === 'total' || R === 0) {
      celdasDeEncabezado.push(
        <Table.Th key="t" scope="row" colSpan={izquierda}>
          {f.etiqueta}
        </Table.Th>,
      );
    } else if (f.tipo === 'subtotal' || f.tipo === 'colapsada') {
      for (let i = 0; i < k - 1; i++) {
        const igual = previa !== undefined && previa.ruta.length > i && previa.ruta.slice(0, i + 1).join('\u0001') === f.ruta.slice(0, i + 1).join('\u0001');
        celdasDeEncabezado.push(
          <Table.Th key={`n${String(i)}`} scope="row" style={igual ? undefined : undefined}>
            {igual ? <span style={OCULTO}>{f.ruta[i]}</span> : etiquetaDe(i, f.ruta[i] ?? '', false)}
          </Table.Th>,
        );
      }
      celdasDeEncabezado.push(
        <Table.Th key="u" scope="row" colSpan={izquierda - (k - 1)} style={{ fontStyle: f.tipo === 'subtotal' ? 'italic' : undefined }}>
          {f.tipo === 'subtotal' ? f.etiqueta : etiquetaDe(k - 1, f.etiqueta, false)}
        </Table.Th>,
      );
    } else {
      for (let i = 0; i < R; i++) {
        const igual = previa !== undefined && previa.tipo !== 'total' && previa.ruta.length > i && previa.ruta.slice(0, i + 1).join('\u0001') === f.ruta.slice(0, i + 1).join('\u0001');
        celdasDeEncabezado.push(
          <Table.Th key={`n${String(i)}`} scope="row">
            {igual ? <span style={OCULTO}>{f.ruta[i]}</span> : etiquetaDe(i, f.ruta[i] ?? '', i === R - 1)}
          </Table.Th>,
        );
      }
    }

    const celdas = f.celdas.map((valor, i) => {
      const c = columnas[i];
      if (c === undefined) return null;
      const medida = medidas[c.medida];
      const texto = formatearValor(valor, medida?.formato ?? 'decimal', config.opciones);
      const esDato = f.tipo === 'dato' || f.tipo === 'colapsada';
      const coloreada = color && esDato && !c.total && c.medida === config.color.medida && valor !== null && rango !== null;
      // Escala neutra: en una tabla genérica lo alto puede ser bueno (entregas) o malo (deserción).
      const fondo = coloreada ? colorDeEscala(esquema, valor, rango, 'neutra') : undefined;
      const resaltada = hayEleccion && elegida && (c.total || columnaElegida(c.ruta));
      const estilo: CSSProperties = {
        textAlign: 'right',
        fontVariantNumeric: 'tabular-nums',
        fontWeight: f.tipo === 'total' || f.tipo === 'subtotal' || c.total ? 600 : undefined,
        ...(fondo === undefined ? {} : { background: fondo, color: colorTextoSobre(fondo) }),
        ...(resaltada ? { outline: '2px solid var(--mantine-primary-color-filled)', outlineOffset: -2 } : {}),
        ...(hayEleccionColumna && !c.total && !columnaElegida(c.ruta) ? { opacity: 0.5 } : {}),
      };
      const puedeSeleccionar = valor !== null && f.tipo !== 'total' && R > 0;
      const dims = [...filasDim.slice(0, k), ...(c.total ? [] : columnasDim)];
      const valores = [...f.ruta, ...(c.total ? [] : c.ruta)];
      return (
        <Table.Td key={c.id} style={estilo}>
          {puedeSeleccionar ? (
            <button
              type="button"
              style={{ all: 'unset', cursor: 'pointer', display: 'block', width: '100%', textAlign: 'right' }}
              aria-label={`${[...f.ruta, ...c.ruta, medida?.etiqueta ?? ''].join(' · ')}: ${texto}`}
              onClick={(e) => {
                alSeleccionar(dims, valores, modificadoresDe(e));
              }}
            >
              {texto}
            </button>
          ) : (
            texto
          )}
        </Table.Td>
      );
    });
    return (
      <Table.Tr key={f.id} data-tipo={f.tipo} data-seleccionada={elegida ? 'true' : undefined} style={{ opacity: atenuada ? 0.45 : 1, background: f.tipo === 'total' || f.tipo === 'subtotal' ? 'var(--mantine-color-default-hover)' : undefined }}>
        {celdasDeEncabezado}
        {celdas}
      </Table.Tr>
    );
  });

  const escala = escalaNeutra(esquema);
  const medidaColor = medidas[config.color.medida];
  return (
    <div>
      <div style={{ overflow: 'auto', maxHeight: 560 }} tabIndex={0} role="region" aria-label="Tabla dinámica">
        <Table withTableBorder withColumnBorders stickyHeader verticalSpacing={4} horizontalSpacing="xs" aria-label="Tabla dinámica" aria-rowcount={resultado.filas.length}>
          <Table.Caption>{medidas.map((m) => m.etiqueta).join(' · ')}</Table.Caption>
          <Table.Thead>{encabezados}</Table.Thead>
          <Table.Tbody>{cuerpo}</Table.Tbody>
        </Table>
      </div>
      {ordenEnUltimaFila && (
        <Text size="xs" c="dimmed" mt={4}>
          Para ordenar por una columna, usá «Ordenar por…» en las opciones de la tabla.
        </Text>
      )}
      {resultado.filas.length > LIMITE_FILAS_EN_PANTALLA && (
        <Text size="sm" c="orange" role="status" mt={4}>
          {`Se muestran las primeras ${String(LIMITE_FILAS_EN_PANTALLA)} de ${String(resultado.filas.length)} filas. Agregá filtros para ver el resto; la exportación incluye todas.`}
        </Text>
      )}
      {color && rango !== null && medidaColor !== undefined && (
        <Group gap={6} mt={6} aria-label={`Leyenda de color: ${medidaColor.etiqueta}`} role="group">
          <Text size="xs">{formatearValor(rango[0], medidaColor.formato, config.opciones)}</Text>
          <Group gap={0} aria-hidden="true">
            {escala.map((c) => (
              <span key={c} style={{ background: c, width: 18, height: 10, display: 'inline-block' }} />
            ))}
          </Group>
          <Text size="xs">{formatearValor(rango[1], medidaColor.formato, config.opciones)}</Text>
          <Text size="xs" c="dimmed">
            {`(${medidaColor.etiqueta}; de menor a mayor)`}
          </Text>
        </Group>
      )}
      {medidas.some((m) => m.excluidos > 0) && (
        <Text size="sm" c="dimmed" role="status" mt={4}>
          {medidas
            .filter((m) => m.excluidos > 0)
            .map((m) => `${textoExcluidos(m.excluidos, m.campo ?? '')} (${m.etiqueta})`)
            .join(' · ')}
        </Text>
      )}
    </div>
  );
}
