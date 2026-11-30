import { useComputedColorScheme } from '@mantine/core';

import { colorDeEscala, colorTextoSobre, marcaDeNivel } from '../nucleo/tema';
import type { TipoEscala } from '../nucleo/tema';
import type { NivelValor } from '../nucleo/tema';
import { claveCelda, modificadoresDe } from './mapaLogica';
import type { ModificadoresClic } from './mapaLogica';

export interface ItemEje {
  id: string;
  etiqueta: string;
}

export interface CeldaCalor {
  /** `null` = sin datos. */
  valor: number | null;
  /** Texto visible en la celda; por omisión el valor formateado. */
  texto?: string;
  nivel?: Exclude<NivelValor, 'neutro'>;
}

export interface PropsMapaDeCalor {
  titulo: string;
  filas: readonly ItemEje[];
  columnas: readonly ItemEje[];
  /** Celdas por `claveCelda(filaId, columnaId)`; las ausentes se muestran «sin datos». */
  celdas: Readonly<Record<string, CeldaCalor | undefined>>;
  formato?: (valor: number) => string;
  /** Rango de la escala de color; por omisión mínimo y máximo de los valores presentes. */
  dominio?: readonly [number, number];
  dimensionFila?: string;
  dimensionColumna?: string;
  seleccion?: Readonly<Record<string, readonly string[]>>;
  alAlternar?: (dimension: string, valor: string, mod: ModificadoresClic) => void;
  /** Si se pasa, reemplaza a `alAlternar` en el clic de una celda (una sola llamada por clic). */
  alClicCelda?: (filaId: string, columnaId: string, mod: ModificadoresClic) => void;
  sinDato?: string;
  /**
   * Escala de color: `calor` (por omisión) cuando más es peor (deserción, demora); `neutra` cuando el
   * valor no es bueno ni malo de por sí o más es mejor (entregas, habilitados).
   */
  escala?: TipoEscala;
}

/**
 * Mapa de calor como tabla HTML: valor visible en cada celda, marca de nivel con símbolo y texto, y
 * cada celda es un botón (Tab, Enter, Espacio) que alimenta la selección cruzada.
 */
export function MapaDeCalor({
  titulo,
  filas,
  columnas,
  celdas,
  formato = (n) => String(n),
  dominio,
  dimensionFila,
  dimensionColumna,
  seleccion = {},
  alAlternar,
  alClicCelda,
  sinDato = 'sin datos',
  escala = 'calor',
}: PropsMapaDeCalor) {
  const esquema = useComputedColorScheme('light');
  const valores = Object.values(celdas).flatMap((c) => (c?.valor === null || c?.valor === undefined ? [] : [c.valor]));
  const rango: readonly [number, number] = dominio ?? [Math.min(...valores, 0), Math.max(...valores, 0)];

  const filasSel = dimensionFila === undefined ? [] : (seleccion[dimensionFila] ?? []);
  const colsSel = dimensionColumna === undefined ? [] : (seleccion[dimensionColumna] ?? []);
  const hayFiltro = filasSel.length > 0 || colsSel.length > 0;

  function activa(filaId: string, colId: string): boolean {
    return (filasSel.length === 0 || filasSel.includes(filaId)) && (colsSel.length === 0 || colsSel.includes(colId));
  }

  function alClic(filaId: string, colId: string, mod: ModificadoresClic) {
    if (alClicCelda !== undefined) {
      alClicCelda(filaId, colId, mod);
      return;
    }
    if (alAlternar === undefined) return;
    if (dimensionFila !== undefined) alAlternar(dimensionFila, filaId, mod);
    if (dimensionColumna !== undefined) alAlternar(dimensionColumna, colId, { sumar: true });
  }

  return (
    <div
      role="region"
      aria-label={`${titulo} (desplazable)`}
      // Región desplazable enfocable para recorrer el mapa en pantallas angostas.
      tabIndex={0}
      style={{ overflowX: 'auto' }}
    >
      <table style={{ borderCollapse: 'separate', borderSpacing: 3 }}>
        <caption style={{ textAlign: 'left', fontWeight: 600, paddingBottom: 6 }}>{titulo}</caption>
        <thead>
          <tr>
            <td />
            {columnas.map((c) => (
              <th key={c.id} scope="col" style={{ fontWeight: 600, fontSize: 13, padding: '2px 6px' }}>
                {c.etiqueta}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.id}>
              <th scope="row" style={{ textAlign: 'left', fontWeight: 600, fontSize: 13, padding: '2px 6px', whiteSpace: 'nowrap' }}>
                {f.etiqueta}
              </th>
              {columnas.map((c) => {
                const celda = celdas[claveCelda(f.id, c.id)];
                const tieneValor = celda?.valor !== null && celda?.valor !== undefined;
                const fondo = tieneValor ? colorDeEscala(esquema, celda.valor ?? 0, rango, escala) : 'transparent';
                const texto = tieneValor ? (celda.texto ?? formato(celda.valor ?? 0)) : '—';
                const marca = celda?.nivel === undefined ? null : marcaDeNivel(celda.nivel);
                const esActiva = activa(f.id, c.id);
                const estiloBase = {
                  minWidth: 64,
                  minHeight: 40,
                  padding: '4px 8px',
                  borderRadius: 4,
                  border: hayFiltro && esActiva ? '2px solid currentColor' : '1px solid var(--mantine-color-default-border)',
                  background: fondo,
                  color: tieneValor ? colorTextoSobre(fondo) : 'inherit',
                  opacity: hayFiltro && !esActiva ? 0.45 : 1,
                  font: 'inherit',
                  cursor: 'pointer',
                } as const;
                const etiqueta = `${f.etiqueta}, ${c.etiqueta}: ${tieneValor ? texto : sinDato}${marca === null ? '' : `, nivel ${marca.texto}`}`;
                return (
                  <td key={c.id} style={{ padding: 0 }}>
                    <button
                      type="button"
                      aria-label={etiqueta}
                      aria-pressed={hayFiltro ? esActiva : undefined}
                      style={estiloBase}
                      onClick={(evento) => {
                        alClic(f.id, c.id, modificadoresDe(evento));
                      }}
                    >
                      <span>{texto}</span>
                      {marca !== null && (
                        <span aria-hidden="true" style={{ marginLeft: 4 }}>
                          {marca.simbolo}
                        </span>
                      )}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
