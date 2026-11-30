import { Alert, Stack, Text, Title } from '@mantine/core';
import { useCallback, useMemo, useState } from 'react';

import { useCatalogo } from '../../datos/consultas';
import { catalogoDeReglas } from '../../datos/evaluarCondiciones';
import { useAhora } from '../../datos/entorno';
import { useFiltros, useSeleccionCruzada } from '../../filtros';
import { alternarSeleccion, parametrosConSeleccion, seleccionDesdeParametros } from '../../filtros/useSeleccionCruzada';
import { useBusqueda } from '../../filtros/useBusqueda';
import { leerParametros } from '../../filtros/serializar';
import { Cargando, EstadoError, EstadoVacio } from '../../ui';
import type { ModificadoresClic } from '../../ui';
import { diaLocal, porNombre } from '../_lectura/fechas';
import { escribirEscenario, exigenciaVigente, leerEscenario } from './calculo';
import type { Escenario } from './calculo';
import { FormularioEscenario } from './componentes/FormularioEscenario';
import { useDetallesDictados } from './datos/detalles';
import { SeccionDictado } from './SeccionDictado';

/**
 * Planificación de evaluaciones: fecha del parcial y cuántos TP exigir. Responde «qué pasa si» con el
 * evaluador de reglas y una proyección con supuestos visibles; no recomienda. El escenario vive en la URL.
 */
export default function Planificacion() {
  const catalogo = useCatalogo();
  const filtros = useFiltros();
  if (catalogo.isPending || !filtros.listo) return <Cargando etiqueta="Cargando la planificación" lineas={5} />;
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
  return <Contenido />;
}

function Contenido() {
  const catalogo = useCatalogo().data;
  const filtros = useFiltros();
  const { search, modificar } = useBusqueda();
  const { seleccion, limpiar } = useSeleccionCruzada('planificacion');
  const ahora = useAhora();
  const hoy = diaLocal(ahora.toISOString());
  const [copiado, setCopiado] = useState(false);

  const escenario = useMemo(() => leerEscenario(leerParametros(search), hoy), [search, hoy]);

  const materias = useMemo(() => {
    if (catalogo === undefined) return [];
    const codigos = new Map<string, string>();
    for (const d of catalogo.dictados) {
      if (!filtros.dictadoIds.has(d.id)) continue;
      const m = catalogo.materiaPorId.get(d.materia_id);
      if (m !== undefined) codigos.set(m.codigo, `${m.codigo} · ${m.nombre}`);
    }
    return [...codigos].map(([value, label]) => ({ value, label })).sort((a, b) => porNombre(a.label, b.label));
  }, [catalogo, filtros.dictadoIds]);

  const materia = escenario.materia ?? materias[0]?.value ?? null;
  const dictados = useMemo(
    () =>
      catalogo === undefined || materia === null
        ? []
        : catalogo.dictados
            .filter((d) => filtros.dictadoIds.has(d.id) && catalogo.materiaPorId.get(d.materia_id)?.codigo === materia)
            .sort((a, b) => porNombre(catalogo.campusPorId.get(a.campus_id)?.sede ?? '', catalogo.campusPorId.get(b.campus_id)?.sede ?? '')),
    [catalogo, filtros.dictadoIds, materia],
  );
  const detalles = useDetallesDictados(dictados.map((d) => d.id));

  const cambiar = useCallback(
    (cambios: Partial<Escenario>) => {
      modificar((actuales) => escribirEscenario({ ...leerEscenario(actuales, hoy), ...cambios }, actuales));
    },
    [modificar, hoy],
  );

  /** Clic en una celda de «cuántos TP pedir»: fija N y selecciona la comisión, en un solo cambio de URL. */
  const alElegirCelda = useCallback(
    (n: number, comisionId: string | null, mod: ModificadoresClic) => {
      modificar((actuales) => {
        const conEscenario = escribirEscenario({ ...leerEscenario(actuales, hoy), exigencia: { tipo: 'cantidad', n } }, actuales);
        if (comisionId === null) return conEscenario;
        const actual = seleccionDesdeParametros(conEscenario);
        const previos = actual.comision ?? [];
        const nueva = mod.sumar ? [...new Set([...previos, comisionId])] : [comisionId];
        return parametrosConSeleccion(conEscenario, { ...actual, comision: nueva });
      });
    },
    [modificar, hoy],
  );

  const alternarComision = useCallback(
    (dimension: string, valor: string, mod: ModificadoresClic) => {
      modificar((actuales) => parametrosConSeleccion(actuales, alternarSeleccion(seleccionDesdeParametros(actuales), dimension, valor, mod)));
    },
    [modificar],
  );

  const claves = useMemo(() => {
    const todas = new Set<string>();
    for (const d of detalles) for (const a of d.filas.actividades) if (a.clave !== null && a.incluida) todas.add(a.clave);
    return [...todas].sort(porNombre);
  }, [detalles]);

  const nPorOmision = useMemo(() => {
    for (const d of detalles) {
      const dictado = dictados.find((x) => x.id === d.dictadoId);
      if (dictado === undefined || d.filas.actividades.length === 0) continue;
      const vigente = exigenciaVigente(dictado.reglas, catalogoDeReglas(d.filas.actividades));
      if (vigente !== null) return vigente.n;
      return d.filas.actividades.filter((a) => a.tipo === 'tp' && a.clave !== null && a.incluida).length;
    }
    return 0;
  }, [detalles, dictados]);

  async function copiarEnlace() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiado(true);
    } catch {
      setCopiado(false);
    }
  }

  if (catalogo === undefined) return null;
  if (materias.length === 0) {
    return (
      <EstadoVacio
        titulo="No hay materias para planificar"
        descripcion="Ningún dictado de tu alcance cumple los filtros elegidos."
        {...(filtros.hayFiltros ? { accion: { etiqueta: 'Limpiar filtros', alClic: filtros.limpiar } } : {})}
      />
    );
  }
  if (escenario.materia !== null && !materias.some((m) => m.value === escenario.materia)) {
    return (
      <EstadoVacio
        titulo="Esa materia no está disponible"
        descripcion={`«${escenario.materia}» no existe, está fuera de tu alcance o no cumple los filtros. Elegí otra para armar el escenario.`}
        accion={{
          etiqueta: 'Elegir otra materia',
          alClic: () => {
            cambiar({ materia: materias[0]?.value ?? null, exigencia: null });
          },
        }}
      />
    );
  }

  const comisionesElegidas = seleccion.comision ?? [];
  return (
    <Stack gap="md">
      <Stack gap={2}>
        <Title order={1} size="h2">
          Planificación de evaluaciones
        </Title>
        <Text size="sm" c="dimmed">
          Cuándo tomar el parcial y cuántos TP exigir para habilitarlo. Responde «qué pasa si»: no recomienda una fecha ni una exigencia. Los datos
          corresponden a las comisiones de tu alcance.
        </Text>
      </Stack>
      <FormularioEscenario
        escenario={escenario}
        materia={materia}
        materias={materias}
        clavesDisponibles={claves}
        nPorOmision={nPorOmision}
        alCambiar={cambiar}
        alCopiarEnlace={() => {
          void copiarEnlace();
        }}
      />
      {copiado && (
        <Alert color="green" role="status" py={6}>
          Enlace copiado: quien lo abra verá el mismo escenario con los datos de su alcance.
        </Alert>
      )}
      {comisionesElegidas.length > 0 && (
        <Alert color="blue" role="status" py={6}>
          Mostrando {comisionesElegidas.length} {comisionesElegidas.length === 1 ? 'comisión elegida' : 'comisiones elegidas'} en las tablas.{' '}
          <button type="button" onClick={limpiar} style={{ all: 'unset', cursor: 'pointer', textDecoration: 'underline' }}>
            Limpiar selección
          </button>
        </Alert>
      )}
      {dictados.length > 1 && (
        <Alert color="gray" role="note">
          Esta materia tiene {dictados.length} dictados (por ejemplo en distintos campus). Cada uno se calcula por separado con sus propios TP disponibles;
          la exigencia indicada es la misma para todos.
        </Alert>
      )}
      {dictados.map((dictado) => {
        const detalle = detalles.find((d) => d.dictadoId === dictado.id);
        if (detalle === undefined) return null;
        return (
          <SeccionDictado
            key={dictado.id}
            dictado={dictado}
            catalogo={catalogo}
            detalle={detalle}
            comisionIds={filtros.comisionIds}
            escenario={escenario}
            seleccion={comisionesElegidas}
            seleccionPorDimension={seleccion}
            alElegirCelda={alElegirCelda}
            alAlternar={alternarComision}
          />
        );
      })}
    </Stack>
  );
}
