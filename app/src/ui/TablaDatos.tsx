import { VisuallyHidden } from '@mantine/core';
import { observeElementRect, useVirtualizer } from '@tanstack/react-virtual';
import { useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode, Ref } from 'react';

import { COLUMNAS_PROHIBIDAS, procesarFilas, textoDe, tipoDe, valorExportable } from './tablaLogica';
import type { ColumnaTabla, ControlTabla } from './tablaLogica';

export interface PropsTablaDatos<T> {
  columnas: readonly ColumnaTabla<T>[];
  filas: readonly T[];
  idFila: (fila: T) => string;
  /** Alto del contenedor con desplazamiento (px). Por omisión 420. */
  alto?: number;
  alClicFila?: (fila: T) => void;
  filaSeleccionada?: (fila: T) => boolean;
  vacio?: ReactNode;
  /** Nombre accesible de la tabla. */
  etiqueta: string;
  ref?: Ref<ControlTabla<T>>;
}

const ALTO_FILA = 38;
const SUPERPOSICION = 8;

/**
 * Tabla virtualizada con filtros por columna y orden. No numera posiciones ni admite columnas de
 * ranking o puntaje de personas. Con `ref` expone la vista actual para exportar.
 */
export function TablaDatos<T>({
  columnas,
  filas,
  idFila,
  alto = 420,
  alClicFila,
  filaSeleccionada,
  vacio,
  etiqueta,
  ref,
}: PropsTablaDatos<T>) {
  for (const columna of columnas) {
    if (COLUMNAS_PROHIBIDAS.test(columna.id)) {
      throw new Error(`La columna «${columna.id}» no está permitida: el tablero no muestra posiciones ni puntajes de personas.`);
    }
  }
  const [filtros, setFiltros] = useState<Record<string, string>>({});
  const [orden, setOrden] = useState<{ columna: string; direccion: 'asc' | 'desc' } | null>(null);
  const contenedor = useRef<HTMLDivElement | null>(null);

  const visibles = useMemo(() => procesarFilas(filas, columnas, filtros, orden), [filas, columnas, filtros, orden]);

  useImperativeHandle(
    ref,
    () => ({
      obtenerFilas: () => visibles,
      obtenerVista: () => ({
        columnas: columnas.map((c) => ({ id: c.id, titulo: c.titulo })),
        filas: visibles.map((fila) => Object.fromEntries(columnas.map((c) => [c.id, valorExportable(c, fila)]))),
      }),
    }),
    [visibles, columnas],
  );

  // eslint-disable-next-line react-hooks/incompatible-library -- el virtualizador no se pasa a hijos memoizados
  const virtualizador = useVirtualizer({
    count: visibles.length,
    getScrollElement: () => contenedor.current,
    estimateSize: () => ALTO_FILA,
    overscan: SUPERPOSICION,
    initialRect: { width: 800, height: alto },
    // Sin layout (jsdom) el alto medido es 0: se usa el alto configurado para renderizar filas.
    observeElementRect: (instancia, cb) =>
      observeElementRect(instancia, (rect) => {
        cb(rect.height === 0 ? { width: rect.width, height: alto } : rect);
      }),
  });
  const items = virtualizador.getVirtualItems();
  const arriba = items.length > 0 ? (items[0]?.start ?? 0) : 0;
  const abajo = items.length > 0 ? virtualizador.getTotalSize() - (items[items.length - 1]?.end ?? 0) : 0;

  function alternarOrden(id: string) {
    setOrden((previo) => {
      if (previo?.columna !== id) return { columna: id, direccion: 'asc' };
      if (previo.direccion === 'asc') return { columna: id, direccion: 'desc' };
      return null;
    });
  }

  function alTeclear(evento: KeyboardEvent<HTMLTableRowElement>, fila: T) {
    if (alClicFila === undefined) return;
    if (evento.key === 'Enter' || evento.key === ' ') {
      evento.preventDefault();
      alClicFila(fila);
    }
  }

  return (
    <div>
      <div
        ref={contenedor}
        // Región desplazable enfocable: permite recorrer con teclado una tabla más ancha que el panel.
        tabIndex={0}
        role="region"
        aria-label={`${etiqueta} (tabla desplazable)`}
        style={{ overflow: 'auto', maxHeight: alto, position: 'relative', border: '1px solid var(--mantine-color-default-border)' }}
      >
        <table aria-label={etiqueta} aria-rowcount={visibles.length + 1} style={{ borderCollapse: 'collapse', width: '100%', minWidth: 'max-content' }}>
          <thead style={{ position: 'sticky', top: 0, zIndex: 1, background: 'var(--mantine-color-body)' }}>
            <tr>
              {columnas.map((c) => {
                const ordenable = c.ordenable ?? true;
                const activo = orden?.columna === c.id ? orden.direccion : null;
                return (
                  <th
                    key={c.id}
                    scope="col"
                    aria-sort={activo === 'asc' ? 'ascending' : activo === 'desc' ? 'descending' : ordenable ? 'none' : undefined}
                    style={{ textAlign: c.alineacion ?? 'left', padding: '6px 8px', width: c.ancho, minWidth: c.ancho }}
                  >
                    {ordenable ? (
                      <button
                        type="button"
                        onClick={() => {
                          alternarOrden(c.id);
                        }}
                        style={{ all: 'unset', cursor: 'pointer', fontWeight: 600 }}
                      >
                        {c.titulo}
                        <span aria-hidden="true">{activo === 'asc' ? ' ▲' : activo === 'desc' ? ' ▼' : ''}</span>
                        <VisuallyHidden>
                          {activo === 'asc' ? ', orden ascendente' : activo === 'desc' ? ', orden descendente' : ', ordenar'}
                        </VisuallyHidden>
                      </button>
                    ) : (
                      <span style={{ fontWeight: 600 }}>{c.titulo}</span>
                    )}
                  </th>
                );
              })}
            </tr>
            <tr>
              {columnas.map((c) => (
                <td key={c.id} style={{ padding: '2px 8px' }}>
                  {(c.filtrable ?? true) && (
                    <input
                      type="search"
                      aria-label={`Filtrar ${c.titulo}`}
                      value={filtros[c.id] ?? ''}
                      onChange={(evento) => {
                        const valor = evento.target.value;
                        setFiltros((previo) => ({ ...previo, [c.id]: valor }));
                      }}
                      style={{ width: '100%', boxSizing: 'border-box' }}
                    />
                  )}
                </td>
              ))}
            </tr>
          </thead>
          <tbody>
            {arriba > 0 && (
              <tr aria-hidden="true" style={{ height: arriba }}>
                <td colSpan={columnas.length} />
              </tr>
            )}
            {items.map((item) => {
              const fila = visibles[item.index];
              if (fila === undefined) return null;
              const seleccionada = filaSeleccionada?.(fila) ?? false;
              const interactiva = alClicFila !== undefined;
              return (
                <tr
                  key={idFila(fila)}
                  aria-rowindex={item.index + 2}
                  aria-current={seleccionada ? 'true' : undefined}
                  tabIndex={interactiva ? 0 : undefined}
                  onClick={interactiva ? () => { alClicFila(fila); } : undefined}
                  onKeyDown={(evento) => {
                    alTeclear(evento, fila);
                  }}
                  style={{
                    height: ALTO_FILA,
                    cursor: interactiva ? 'pointer' : undefined,
                    background: seleccionada ? 'var(--mantine-primary-color-light)' : undefined,
                  }}
                >
                  {columnas.map((c) => (
                    <td key={c.id} style={{ textAlign: c.alineacion ?? (tipoDe(c) === 'numero' ? 'right' : 'left'), padding: '4px 8px' }}>
                      {c.render !== undefined ? c.render(fila) : textoDe(c, fila)}
                    </td>
                  ))}
                </tr>
              );
            })}
            {abajo > 0 && (
              <tr aria-hidden="true" style={{ height: abajo }}>
                <td colSpan={columnas.length} />
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {visibles.length === 0 && (vacio ?? <p role="status">No hay filas para mostrar.</p>)}
    </div>
  );
}
