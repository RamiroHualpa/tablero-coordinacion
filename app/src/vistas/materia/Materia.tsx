import { Group, Select, SimpleGrid, Stack, Text } from '@mantine/core';
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { useCatalogo, useDetalleDictado, useIndicadores } from '../../datos/consultas';
import type { Catalogo } from '../../datos/consultas';
import { useAhora } from '../../datos/entorno';
import type { Comision, Dictado } from '../../datos/tipos';
import { useEnlaceConFiltros, useFiltros, useSeleccionCruzada } from '../../filtros';
import { Cargando, EstadoError, EstadoVacio } from '../../ui';
import { ConConsulta } from '../_lectura/ConConsulta';
import { porNombre } from '../_lectura/fechas';
import { useActividadesDelDictado } from './datos/actividades';
import { avanceDelCurso, calcularCurva, filasComparativa, filasDemora } from './logica';
import type { MedidaComparativa, OrdenComparativa } from './logica';
import { CargandoDetalle, ErrorDetalle, PanelActividades, PanelAvance, PanelComparativa, PanelCurva, PanelDemora } from './paneles';

function etiquetaDictado(d: Dictado, catalogo: Catalogo): string {
  const materia = catalogo.materiaPorId.get(d.materia_id);
  const periodo = catalogo.periodoPorId.get(d.periodo_id);
  const campus = catalogo.campusPorId.get(d.campus_id);
  const partes = [materia === undefined ? d.nombre_curso : `${materia.codigo} · ${materia.nombre}`];
  if (periodo !== undefined) partes.push(periodo.codigo);
  if (campus !== undefined) partes.push(campus.alias);
  return partes.join(' · ');
}

/**
 * Vista Materia (dictado): comparativa de comisiones, demora de corrección, curva de entregas por
 * actividad, avance del curso y tabla de actividades. Ruta `/materia/:dictadoId?`; sin parámetro muestra
 * el primer dictado dentro de los filtros.
 */
export default function Materia() {
  const filtros = useFiltros();
  const catalogo = useCatalogo();
  const { dictadoId } = useParams();
  const navegar = useNavigate();
  const enlace = useEnlaceConFiltros();

  if (catalogo.isPending || !filtros.listo) return <Cargando etiqueta="Cargando la materia" lineas={5} />;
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
  const datos = catalogo.data;
  const dictados = datos.dictados
    .filter((d) => filtros.dictadoIds.has(d.id))
    .sort((a, b) => porNombre(etiquetaDictado(a, datos), etiquetaDictado(b, datos)));
  if (dictados.length === 0) {
    return (
      <EstadoVacio
        titulo="No hay materias para estos filtros"
        descripcion="Ningún dictado de tu alcance cumple la combinación elegida."
        {...(filtros.hayFiltros ? { accion: { etiqueta: 'Limpiar filtros', alClic: filtros.limpiar } } : {})}
      />
    );
  }
  const elegido = dictadoId === undefined ? dictados[0] : datos.dictadoPorId.get(dictadoId);
  if (elegido === undefined) {
    return (
      <EstadoVacio
        titulo="No encontramos esa materia"
        descripcion="El dictado no existe o no está dentro de tu alcance."
        accion={{
          etiqueta: 'Ver la primera materia',
          alClic: () => {
            void navegar(enlace('/materia'));
          },
        }}
      />
    );
  }
  const comisiones = (datos.comisionesDeDictado.get(elegido.id) ?? []).filter((c) => filtros.comisionIds.has(c.id));
  return (
    <Stack gap="md">
      <Group align="flex-end" gap="md">
        <Select
          label="Materia (dictado)"
          data={dictados.map((d) => ({ value: d.id, label: etiquetaDictado(d, datos) }))}
          value={elegido.id}
          allowDeselect={false}
          onChange={(valor) => {
            if (valor !== null) void navegar(enlace(`/materia/${valor}`));
          }}
          style={{ minWidth: 280 }}
        />
        <Text size="sm" c="dimmed">
          {elegido.estado === 'cerrado' ? 'Dictado cerrado' : 'Dictado activo'}
        </Text>
      </Group>
      {comisiones.length === 0 ? (
        <EstadoVacio
          titulo="Ninguna comisión de esta materia cumple los filtros"
          descripcion="Probá quitar los filtros de comisión o de docente."
          {...(filtros.hayFiltros ? { accion: { etiqueta: 'Limpiar filtros', alClic: filtros.limpiar } } : {})}
        />
      ) : (
        <ContenidoMateria
          key={elegido.id}
          dictadoId={elegido.id}
          comisiones={comisiones}
          comisionesTotales={datos.comisionesDeDictado.get(elegido.id)?.length ?? 0}
        />
      )}
    </Stack>
  );
}

function ContenidoMateria({
  dictadoId,
  comisiones,
  comisionesTotales,
}: {
  dictadoId: string;
  comisiones: readonly Comision[];
  comisionesTotales: number;
}) {
  const filtros = useFiltros();
  const indicadores = useIndicadores(filtros);
  const actividades = useActividadesDelDictado(dictadoId);
  const ahora = useAhora();
  const { seleccion, alternar } = useSeleccionCruzada('materia');
  const [medida, setMedida] = useState<MedidaComparativa>('desercion');
  const [orden, setOrden] = useState<OrdenComparativa>('nombre');

  const ids = useMemo(() => comisiones.map((c) => c.id), [comisiones]);
  // Con un filtro que deja un subconjunto de comisiones, el detalle se pide solo para ellas.
  const detalle = useDetalleDictado(dictadoId, ids.length < comisionesTotales ? { comisiones: ids } : {});
  const elegidas = useMemo(() => (seleccion.comision ?? []).filter((id) => ids.includes(id)), [seleccion.comision, ids]);
  const comisionesDeLaTabla = elegidas.length > 0 ? elegidas : ids;

  const curva = useMemo(() => {
    if (detalle.estado !== 'completo' && detalle.estado !== 'incompleto') return null;
    return calcularCurva({
      actividades: detalle.filas.actividades,
      inscripciones: detalle.filas.inscripciones,
      resultados: detalle.filas.resultados,
      comisiones: ids,
      ahora,
    });
  }, [detalle.estado, detalle.filas, ids, ahora]);

  return (
    <Stack gap="md">
      <ConConsulta consulta={indicadores} etiqueta="Cargando indicadores">
        {({ ultimos }) => {
          const porComision = new Map(ultimos.map((i) => [i.comision_id, i]));
          return (
            <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="md">
              <PanelComparativa
                filas={filasComparativa(comisiones, porComision, medida, orden)}
                medida={medida}
                alCambiarMedida={setMedida}
                orden={orden}
                alCambiarOrden={setOrden}
                seleccion={elegidas}
                alAlternar={alternar}
              />
              <PanelDemora filas={filasDemora(comisiones, porComision)} seleccion={elegidas} alAlternar={alternar} />
            </SimpleGrid>
          );
        }}
      </ConConsulta>
      <ConConsulta consulta={actividades} etiqueta="Cargando actividades">
        {(lista) => <PanelAvance avance={avanceDelCurso(lista, ahora)} />}
      </ConConsulta>
      {detalle.estado === 'error' ? (
        <ErrorDetalle error={detalle.error === null ? undefined : new Error(detalle.error.message)} alReintentar={detalle.reintentar} />
      ) : curva === null || detalle.estado === 'inactivo' ? (
        <CargandoDetalle progreso={detalle.progreso} />
      ) : (
        <PanelCurva
          curva={curva}
          comisiones={comisiones.map((c) => ({ id: c.id, nombre: c.nombre }))}
          seleccion={elegidas}
          alAlternar={alternar}
          incompleto={detalle.estado === 'incompleto'}
          alReintentar={detalle.reintentar}
        />
      )}
      <ConConsulta consulta={actividades} etiqueta="Cargando actividades">
        {(lista) => (
          <PanelActividades actividades={lista} curva={curva} comisionesElegidas={comisionesDeLaTabla} hayEleccion={elegidas.length > 0} />
        )}
      </ConConsulta>
    </Stack>
  );
}
