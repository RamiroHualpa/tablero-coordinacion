import { Grid, SegmentedControl, SimpleGrid, Stack } from '@mantine/core';
import { useMemo, useState } from 'react';

import { useAlertasAbiertas, useCatalogo, useFrescura, useIndicadores } from '../../datos/consultas';
import type { Catalogo } from '../../datos/consultas';
import { useEnlaceConFiltros, useFiltros, useSeleccionCruzada } from '../../filtros';
import { Cargando, EstadoError, EstadoVacio } from '../../ui';
import { ConConsulta } from '../_lectura/ConConsulta';
import { PanelAlertas, PanelFrescura, PanelKpis, PanelMapa, PanelTendencia } from './paneles';
import { alertasDeSeleccion, construirMapa, ETIQUETA_MEDIDA, resumirIndicadores, serieSemanal } from './logica';
import type { MedidaPanorama } from './logica';

/**
 * Panorama de carrera: KPI, mapa de calor materia × comisión, tendencia semanal, alertas abiertas y
 * frescura. Lee solo indicadores agregados. Clic en una celda del mapa filtra a las demás secciones (no
 * al mapa mismo); la selección vive en la URL (`x.comision`).
 */
export default function Panorama() {
  const filtros = useFiltros();
  const catalogo = useCatalogo();
  if (catalogo.isPending || !filtros.listo) return <Cargando etiqueta="Cargando el panorama" lineas={5} />;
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
  return <ContenidoPanorama catalogo={catalogo.data} />;
}

function ContenidoPanorama({ catalogo }: { catalogo: Catalogo }) {
  const filtros = useFiltros();
  const indicadores = useIndicadores(filtros);
  const alertas = useAlertasAbiertas(filtros);
  const frescura = useFrescura(filtros);
  const { seleccion, alternar, predicado } = useSeleccionCruzada('panorama');
  const enlace = useEnlaceConFiltros();
  const [medida, setMedida] = useState<MedidaPanorama>('desercion');
  const elegidas = seleccion.comision ?? [];

  // El mapa no se filtra por su propia dimensión (comisión); las demás secciones sí.
  const comisionesDelMapa = useMemo(
    () => catalogo.comisionesCompletas.filter((c) => filtros.comisionIds.has(c.comision.id) && predicado('comision')({ comision: c.comision.id })),
    [catalogo, filtros.comisionIds, predicado],
  );
  const comisionesElegidas = useMemo(
    () => comisionesDelMapa.filter((c) => predicado()({ comision: c.comision.id })),
    [comisionesDelMapa, predicado],
  );

  return (
    <Stack gap="md">
      <ConConsulta consulta={indicadores} etiqueta="Cargando indicadores">
        {({ ultimos, serie }) => {
          const ultimosPorComision = new Map(ultimos.map((i) => [i.comision_id, i]));
          const filtrar = predicado();
          const deLaSeleccion = (f: { comision_id: string }): boolean => filtrar({ comision: f.comision_id });
          const ultimosElegidos = ultimos.filter(deLaSeleccion);
          const serieElegida = serie.filter(deLaSeleccion);
          const mapa = construirMapa(comisionesDelMapa, ultimosPorComision, medida);
          return (
            <>
              <PanelKpis resumen={resumirIndicadores(ultimosElegidos)} totalComisiones={comisionesElegidas.length} />
              <SegmentedControl
                aria-label="Medida del mapa de calor y de la tendencia"
                value={medida}
                onChange={(valor) => {
                  setMedida(valor);
                }}
                data={(Object.keys(ETIQUETA_MEDIDA) as MedidaPanorama[]).map((m) => ({ value: m, label: ETIQUETA_MEDIDA[m] }))}
                style={{ alignSelf: 'flex-start' }}
              />
              <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="md">
                <PanelMapa
                  medida={medida}
                  mapa={mapa}
                  seleccionComision={elegidas}
                  alElegirComision={(id, mod) => {
                    alternar('comision', id, mod);
                  }}
                  catalogo={catalogo}
                  enlace={enlace}
                />
                <PanelTendencia medida={medida} puntos={serieSemanal(serieElegida, medida)} acotada={elegidas.length > 0} />
              </SimpleGrid>
            </>
          );
        }}
      </ConConsulta>
      <Grid gap="md">
        <Grid.Col span={{ base: 12, lg: 8 }}>
          <ConConsulta consulta={alertas} etiqueta="Cargando alertas">
            {(lista) => (
              <PanelAlertas
                alertas={alertasDeSeleccion(lista, elegidas)}
                catalogo={catalogo}
                enlace={enlace}
                acotada={elegidas.length > 0}
              />
            )}
          </ConConsulta>
        </Grid.Col>
        <Grid.Col span={{ base: 12, lg: 4 }}>
          {frescura.listo ? (
            <PanelFrescura ultimoCorte={frescura.ultimoCorte} desactualizadas={frescura.desactualizadas} umbralDias={frescura.umbralDias} />
          ) : (
            <Cargando etiqueta="Cargando frescura" />
          )}
        </Grid.Col>
      </Grid>
    </Stack>
  );
}
