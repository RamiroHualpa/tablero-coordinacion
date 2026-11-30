import { Alert, Badge, Button, Group, List, Select, Stack, Text, Title } from '@mantine/core';
import { useCallback, useMemo, useState } from 'react';

import { useCatalogo, useDetalleDictado, umbralFrescuraDias } from '../../datos/consultas';
import type { Catalogo } from '../../datos/consultas';
import { useAhora } from '../../datos/entorno';
import { esReglasVacias } from '../../datos/evaluarCondiciones';
import type { Dictado } from '../../datos/tipos';
import { useFiltros } from '../../filtros';
import { useBusqueda } from '../../filtros/useBusqueda';
import { leerParametros } from '../../filtros/serializar';
import { useSesion } from '../../nucleo/sesion/contexto';
import { Cargando, EstadoError, EstadoVacio } from '../../ui';
import { Panel } from '../_lectura/Panel';
import { porNombre } from '../_lectura/fechas';
import { prepararDictado } from '../planificacion/calculo';
import { simular } from './calculo/simular';
import { FormularioPropuesta } from './componentes/FormularioPropuesta';
import { MatrizDeEstados } from './componentes/MatrizDeEstados';
import { PanelParametros } from './componentes/PanelParametros';
import { TablaDelta } from './componentes/TablaDelta';
import type { Cambios } from './parametros/aplicar';
import type { ValorParametro } from './parametros/extraer';
import { PLANTILLAS } from './parametros/plantillas';

function etiquetaDictado(d: Dictado, catalogo: Catalogo): string {
  const materia = catalogo.materiaPorId.get(d.materia_id);
  const periodo = catalogo.periodoPorId.get(d.periodo_id);
  const campus = catalogo.campusPorId.get(d.campus_id);
  return [materia === undefined ? d.nombre_curso : `${materia.codigo} · ${materia.nombre}`, periodo?.codigo, campus?.alias].filter((x): x is string => x !== undefined).join(' · ');
}

/**
 * Simulador de condiciones: clona las reglas del dictado, deja cambiar parámetros y muestra el delta por
 * comisión (condiciones y estado final) sin guardar nada. El único registro posible es la propuesta en la
 * bitácora, que la persona pide explícitamente.
 */
export default function Simulador() {
  const catalogo = useCatalogo();
  const filtros = useFiltros();
  const { search, modificar } = useBusqueda();
  if (catalogo.isPending || !filtros.listo) return <Cargando etiqueta="Cargando el simulador" lineas={4} />;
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
  const dictados = datos.dictados.filter((d) => filtros.dictadoIds.has(d.id)).sort((a, b) => porNombre(etiquetaDictado(a, datos), etiquetaDictado(b, datos)));
  if (dictados.length === 0) {
    return (
      <EstadoVacio
        titulo="No hay dictados para simular"
        descripcion="Ningún dictado de tu alcance cumple los filtros elegidos."
        {...(filtros.hayFiltros ? { accion: { etiqueta: 'Limpiar filtros', alClic: filtros.limpiar } } : {})}
      />
    );
  }
  const pedido = leerParametros(search).get('d');
  const elegido = dictados.find((d) => d.id === pedido) ?? dictados[0];
  if (elegido === undefined) return null;
  return (
    <Stack gap="md">
      <Stack gap={2}>
        <Title order={1} size="h2">
          Simulador de condiciones
        </Title>
        <Text size="sm" c="dimmed">
          Cambiá una condición de regularidad o de promoción y mirá qué pasaría con los alumnos de cada comisión. No se guarda nada: las reglas reales
          se modifican en Administración.
        </Text>
      </Stack>
      <Select
        label="Dictado a simular"
        data={dictados.map((d) => ({ value: d.id, label: etiquetaDictado(d, datos) }))}
        value={elegido.id}
        allowDeselect={false}
        onChange={(valor) => {
          if (valor !== null) {
            modificar((actuales) => {
              const nuevos = new Map(actuales);
              nuevos.set('d', valor);
              return nuevos;
            });
          }
        }}
        style={{ maxWidth: 480 }}
      />
      <ContenidoSimulador key={elegido.id} dictado={elegido} catalogo={datos} comisionIds={filtros.comisionIds} />
    </Stack>
  );
}

function ContenidoSimulador({ dictado, catalogo, comisionIds }: { dictado: Dictado; catalogo: Catalogo; comisionIds: ReadonlySet<string> }) {
  const ahora = useAhora();
  const { puede } = useSesion();
  const detalle = useDetalleDictado(dictado.id);
  const [cambios, setCambios] = useState<Cambios>({});
  const [plantillaId, setPlantillaId] = useState<string | null>(null);
  const [copiado, setCopiado] = useState<'ok' | 'error' | null>(null);

  const comisiones = useMemo(
    () => (catalogo.comisionesDeDictado.get(dictado.id) ?? []).filter((c) => comisionIds.has(c.id)).map((c) => ({ id: c.id, nombre: c.nombre })),
    [catalogo, dictado.id, comisionIds],
  );
  const completo = detalle.estado === 'completo';
  const prep = useMemo(
    () =>
      completo
        ? prepararDictado({
            dictado: { id: dictado.id, reglas: dictado.reglas },
            comisiones,
            filas: detalle.filas,
            ahora,
            umbralFrescuraDias: umbralFrescuraDias(dictado.umbrales),
          })
        : null,
    [completo, detalle.filas, dictado, comisiones, ahora],
  );

  const sinReglas = esReglasVacias(dictado.reglas);
  const plantilla = PLANTILLAS.find((p) => p.id === plantillaId) ?? null;
  const reglasBase: unknown = sinReglas ? plantilla?.reglas : dictado.reglas;

  const simulacion = useMemo(() => (prep === null || reglasBase === undefined ? null : simular(prep, reglasBase, cambios)), [prep, reglasBase, cambios]);

  const alCambiar = useCallback((id: string, valor: ValorParametro) => {
    setCambios((previos) => ({ ...previos, [id]: valor }));
    setCopiado(null);
  }, []);
  const alRevertir = useCallback((id: string) => {
    setCambios((previos) => Object.fromEntries(Object.entries(previos).filter(([k]) => k !== id)));
    setCopiado(null);
  }, []);
  const alRevertirTodo = useCallback(() => {
    setCambios({});
    setCopiado(null);
  }, []);

  const json = useMemo(() => (simulacion === null ? '' : JSON.stringify(simulacion.reglasSimuladas, null, 2)), [simulacion]);
  const copiable = simulacion?.estado === 'ok' && !simulacion.simulada.pesosNoSuman;

  const copiar = useCallback(async (): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(json);
      setCopiado('ok');
      return true;
    } catch {
      setCopiado('error');
      return false;
    }
  }, [json]);

  function descargar() {
    try {
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `reglas-simuladas-${dictado.id.slice(0, 8)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setCopiado('error');
    }
  }

  if (detalle.estado === 'error' || detalle.estado === 'incompleto') {
    return <EstadoError error={new Error(detalle.error?.message ?? 'No se pudo cargar el detalle del dictado')} alReintentar={detalle.reintentar} />;
  }
  if (prep === null) {
    const fraccion = detalle.progreso.fraccion;
    return <Cargando etiqueta={`Cargando el detalle del dictado${fraccion === null ? '' : ` (${String(Math.round(fraccion * 100))} %)`}`} lineas={4} />;
  }

  const claves = prep.catalogo.map((a) => a.clave);
  const sinPlantilla = sinReglas && plantilla === null;

  return (
    <Stack gap="md">
      {!puede('gestion_escribir') && (
        <Badge variant="light" color="gray" style={{ alignSelf: 'flex-start' }}>
          Modo exploración: podés cambiar parámetros y ver el efecto, pero no registrar propuestas
        </Badge>
      )}
      {sinReglas && (
        <Alert color="yellow" title="Este dictado no tiene reglas" role="status">
          <Stack gap="xs">
            <Text size="sm">
              Para simular, partí de una plantilla. La plantilla no es la regla vigente del dictado: el «vigente» de abajo es la plantilla sin cambios.
            </Text>
            <Select
              label="Plantilla de reglas"
              placeholder="Elegí una plantilla"
              data={PLANTILLAS.map((p) => ({ value: p.id, label: p.nombre }))}
              value={plantillaId}
              onChange={(v) => {
                setPlantillaId(v);
                setCambios({});
              }}
              style={{ maxWidth: 360 }}
            />
            {plantilla !== null && (
              <Text size="sm" c="dimmed">
                {plantilla.descripcion}
              </Text>
            )}
          </Stack>
        </Alert>
      )}
      {sinPlantilla || simulacion === null ? null : (
        <>
          {simulacion.estado === 'vigentes_invalidas' && (
            <Alert color="red" title={sinReglas ? 'La plantilla no es válida' : 'Las reglas vigentes tienen errores'} role="alert">
              No se puede simular hasta corregirlas (en Administración). Errores: {simulacion.vigente.errores.length + simulacion.vigente.erroresEsquema.length}.
            </Alert>
          )}
          {simulacion.estado === 'simuladas_invalidas' && (
            <Alert color="red" title="Las reglas simuladas no son válidas" role="alert">
              <List size="sm">
                {[...simulacion.simulada.errores.map((e) => e.mensaje), ...simulacion.simulada.erroresEsquema].slice(0, 6).map((m) => (
                  <List.Item key={m}>{m}</List.Item>
                ))}
              </List>
              Se bloquea el cálculo y la copia hasta corregirlo.
            </Alert>
          )}
          {simulacion.simulada.pesosNoSuman && (
            <Alert color="yellow" title="Los pesos de la nota final no suman 1" role="status">
              Se bloquea el cálculo de la nota final; las condiciones y el estado final siguen calculándose.
            </Alert>
          )}
          {simulacion.simulada.avisos.length > 0 && simulacion.estado === 'ok' && (
            <Text size="sm" c="dimmed">
              Avisos del validador: {simulacion.simulada.avisos.length} (por ejemplo: {simulacion.simulada.avisos[0]?.mensaje}).
            </Text>
          )}

          <Panel titulo="Parámetros" descripcion="Valor vigente y valor simulado de cada parámetro. Cada cambio se puede revertir por separado.">
            <PanelParametros
              parametros={simulacion.parametros}
              noEditables={simulacion.noEditables}
              cambios={cambios}
              claves={claves}
              alCambiar={alCambiar}
              alRevertir={alRevertir}
              alRevertirTodo={alRevertirTodo}
            />
          </Panel>

          {simulacion.delta !== null && (
            <Panel titulo="Efecto por comisión" descripcion="Alumnos matriculados que cumplen cada condición con las reglas vigentes y con las simuladas.">
              <TablaDelta delta={simulacion.delta} />
            </Panel>
          )}
          {simulacion.delta?.estadoFinal != null && (
            <Panel titulo="Estado final" descripcion="Cuántos alumnos pasan de un estado a otro con las reglas simuladas.">
              <MatrizDeEstados matriz={simulacion.delta.estadoFinal.total} />
            </Panel>
          )}

          <Panel titulo="Reglas simuladas" descripcion="Copiá o descargá el documento de reglas simulado para cargarlo en Administración.">
            <Stack gap="sm">
              <Group>
                <Button
                  variant="default"
                  disabled={!copiable}
                  onClick={() => {
                    void copiar();
                  }}
                >
                  Copiar reglas simuladas
                </Button>
                <Button variant="default" disabled={!copiable} onClick={descargar}>
                  Descargar reglas simuladas
                </Button>
              </Group>
              {copiado === 'ok' && (
                <Alert color="green" role="status" py={6}>
                  Reglas simuladas copiadas al portapapeles.
                </Alert>
              )}
              {copiado === 'error' && (
                <Alert color="yellow" role="status" py={6}>
                  No se pudo copiar automáticamente. Usá «Descargar reglas simuladas».
                </Alert>
              )}
              {!copiable && (
                <Text size="sm" c="dimmed">
                  La copia está deshabilitada porque las reglas simuladas no son válidas{simulacion.simulada.pesosNoSuman ? ' (los pesos de la nota final no suman 1)' : ''}.
                </Text>
              )}
              {simulacion.cambiados.some((p) => p.tipo === 'aprobacion_min' || p.tipo === 'incluida') && (
                <Text size="sm" c="dimmed">
                  Los cambios por actividad (aprobación mínima, «cuenta en las reglas») no forman parte del JSON de reglas: se aplican en la clasificación de actividades de Administración.
                </Text>
              )}
            </Stack>
          </Panel>

          {puede('gestion_escribir') && (
            <Panel titulo="Proponer el cambio" descripcion="Registra en la bitácora una propuesta con el motivo, los parámetros cambiados y su efecto. No modifica las reglas.">
              <FormularioPropuesta dictadoId={dictado.id} simulacion={simulacion} cambios={cambios} alCopiar={copiar} />
            </Panel>
          )}
        </>
      )}
    </Stack>
  );
}
