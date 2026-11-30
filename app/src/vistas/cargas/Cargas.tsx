import { Stack } from '@mantine/core';
import { useMemo, useState } from 'react';

import { useCatalogo, useCortesAplicados, usePerfilesDelAlcance, useSnapshots } from '../../datos/consultas';
import type { Catalogo } from '../../datos/consultas';
import { useAhora } from '../../datos/entorno';
import { useFiltros, useSeleccionCruzada } from '../../filtros';
import type { ModificadoresClic } from '../../ui';
import { Cargando, EstadoError, EstadoVacio } from '../../ui';
import { ConConsulta } from '../_lectura/ConConsulta';
import { diaMes } from '../_lectura/fechas';
import { Panel } from '../_lectura/Panel';
import { construirCobertura, rangoDeSemanas } from './logica';
import { PanelCobertura, PanelHistorial } from './paneles';
import type { FiltroEstado } from './paneles';

/**
 * Vista Cargas: historial paginado de snapshots (con los errores de validación de los rechazados) y
 * matriz de cobertura comisión × semana. Clic en una celda de cobertura filtra el historial a esa
 * comisión y esa semana (selección cruzada `x.comision` y `x.semana`).
 */
export default function Cargas() {
  const filtros = useFiltros();
  const catalogo = useCatalogo();
  if (catalogo.isPending || !filtros.listo) return <Cargando etiqueta="Cargando las cargas" lineas={5} />;
  if (catalogo.isError) {
    return (
      <EstadoError
        error={catalogo.error}
        alReintentar={() => {
          void catalogo.refetch();
        }}
      />
    );
  }
  if (filtros.comisionIds.size === 0) {
    return (
      <EstadoVacio
        titulo="No hay comisiones para estos filtros"
        descripcion="Ninguna comisión de tu alcance cumple la combinación elegida."
        {...(filtros.hayFiltros ? { accion: { etiqueta: 'Limpiar filtros', alClic: filtros.limpiar } } : {})}
      />
    );
  }
  return <ContenidoCargas catalogo={catalogo.data} />;
}

function ContenidoCargas({ catalogo }: { catalogo: Catalogo }) {
  const filtros = useFiltros();
  const cortes = useCortesAplicados();
  const ahora = useAhora();
  const perfiles = usePerfilesDelAlcance();
  const { seleccion, alternar, quitar } = useSeleccionCruzada('cargas');
  const [estado, setEstado] = useState<FiltroEstado>('todos');
  const [paginaElegida, setPagina] = useState<{ clave: string; pagina: number }>({ clave: '', pagina: 0 });

  const comisionesElegidas = useMemo(() => seleccion.comision ?? [], [seleccion.comision]);
  const semanasElegidas = useMemo(() => seleccion.semana ?? [], [seleccion.semana]);
  const rango = rangoDeSemanas(semanasElegidas);
  const desde = rango?.desde ?? filtros.valores.desde;
  const hasta = rango?.hasta ?? filtros.valores.hasta;
  // La selección de la matriz acota el historial a esas comisiones; sin ella valen los filtros globales.
  const alcanceDelHistorial = useMemo(
    () => (comisionesElegidas.length > 0 ? { comisionIds: new Set(comisionesElegidas), hayFiltros: true } : filtros),
    [comisionesElegidas, filtros],
  );

  const claveFiltros = [estado, desde ?? '', hasta ?? '', comisionesElegidas.join(','), [...filtros.comisionIds].sort().join(',')].join('|');
  const pagina = paginaElegida.clave === claveFiltros ? paginaElegida.pagina : 0;
  const snapshots = useSnapshots(alcanceDelHistorial, { pagina, estado: estado === 'todos' ? null : estado, desde, hasta });

  const cobertura = useMemo(
    () =>
      cortes.data === undefined
        ? null
        : construirCobertura({
            comisiones: catalogo.comisionesCompletas.filter((c) => filtros.comisionIds.has(c.comision.id)),
            cortes: cortes.data,
            ahora,
          }),
    [cortes.data, catalogo, filtros.comisionIds, ahora],
  );

  // Deja solo `valor` en la dimensión (reemplaza lo que hubiera).
  const elegirUnico = (dimension: string, valor: string) => {
    const actuales = seleccion[dimension] ?? [];
    for (const v of actuales) if (v !== valor) quitar(dimension, v);
    if (!actuales.includes(valor)) alternar(dimension, valor, { sumar: false });
  };
  const alElegirCelda = (comisionId: string, semana: string, mod: ModificadoresClic) => {
    const yaElegida = comisionesElegidas.includes(comisionId) && semanasElegidas.includes(semana);
    if (mod.sumar) {
      alternar('comision', comisionId, { sumar: true });
      alternar('semana', semana, { sumar: true });
    } else if (yaElegida) {
      quitar('comision', comisionId);
      quitar('semana', semana);
    } else {
      elegirUnico('comision', comisionId);
      elegirUnico('semana', semana);
    }
  };

  const partesDelRango: string[] = [];
  if (comisionesElegidas.length > 0) {
    partesDelRango.push(
      comisionesElegidas
        .map((id) => {
          const c = catalogo.completaPorComisionId.get(id);
          return c === undefined ? 'comisión' : `${c.materia.codigo} · ${c.comision.nombre}`;
        })
        .join(', '),
    );
  }
  if (semanasElegidas.length > 0) partesDelRango.push(`semana del ${[...semanasElegidas].sort().map(diaMes).join(', ')}`);
  else if (desde !== null || hasta !== null) partesDelRango.push(`fechas ${desde ?? '…'} a ${hasta ?? '…'}`);

  return (
    <Stack gap="md">
      <ConConsulta consulta={cortes} etiqueta="Cargando la cobertura">
        {() =>
          cobertura === null ? null : (
            <PanelCobertura
              cobertura={cobertura}
              seleccion={{ comision: comisionesElegidas, semana: semanasElegidas }}
              alElegirCelda={alElegirCelda}
            />
          )
        }
      </ConConsulta>
      {snapshots.isPending ? (
        <Panel titulo="Historial de cargas">
          <Cargando etiqueta="Cargando el historial" />
        </Panel>
      ) : snapshots.isError ? (
        <Panel titulo="Historial de cargas">
          <EstadoError
            error={snapshots.error}
            alReintentar={() => {
              void snapshots.refetch();
            }}
          />
        </Panel>
      ) : (
        <PanelHistorial
          filas={snapshots.data.filas}
          total={snapshots.data.total}
          pagina={pagina}
          alCambiarPagina={(p) => {
            setPagina({ clave: claveFiltros, pagina: p });
          }}
          estado={estado}
          alCambiarEstado={setEstado}
          catalogo={catalogo}
          nombreDe={perfiles.nombre}
          acotado={partesDelRango.length === 0 ? null : partesDelRango.join(' · ')}
          cargando={snapshots.isFetching}
        />
      )}
    </Stack>
  );
}
