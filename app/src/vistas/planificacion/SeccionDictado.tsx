import { Alert, Anchor, Badge, Group, Progress, Select, Stack, Text, Title } from '@mantine/core';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import type { Catalogo } from '../../datos/consultas';
import { umbralFrescuraDias } from '../../datos/consultas';
import { useAhora } from '../../datos/entorno';
import type { Dictado } from '../../datos/tipos';
import { useEnlaceConFiltros } from '../../filtros';
import { useSesion } from '../../nucleo/sesion/contexto';
import { ChipFrescura, EstadoError } from '../../ui';
import type { ModificadoresClic } from '../../ui';
import { Panel } from '../_lectura/Panel';
import { calcularDictado, exigenciaEfectiva, prepararDictado } from './calculo';
import type { Escenario } from './calculo';
import { ComparadorDeFechas } from './componentes/ComparadorDeFechas';
import { fechaCorta, textoExigencia } from './componentes/formato';
import { PanelSupuestos } from './componentes/PanelSupuestos';
import { RegistrarDecision } from './componentes/RegistrarDecision';
import { TablaCuantosTP } from './componentes/TablaCuantosTP';
import { TablaHabilitados } from './componentes/TablaHabilitados';
import { RUTA_ACTIVIDADES } from './datos/bitacora';
import type { DetalleDeDictado } from './datos/detalles';

export interface PropsSeccionDictado {
  dictado: Dictado;
  catalogo: Catalogo;
  detalle: DetalleDeDictado;
  /** Comisiones del dictado dentro de los filtros. */
  comisionIds: ReadonlySet<string>;
  escenario: Escenario;
  /** Comisiones elegidas por selección cruzada. */
  seleccion: readonly string[];
  seleccionPorDimension: Readonly<Record<string, readonly string[]>>;
  alElegirCelda: (n: number, comisionId: string | null, mod: ModificadoresClic) => void;
  alAlternar: (dimension: string, valor: string, mod: ModificadoresClic) => void;
}

function etiquetaDictado(d: Dictado, catalogo: Catalogo): string {
  const campus = catalogo.campusPorId.get(d.campus_id);
  const periodo = catalogo.periodoPorId.get(d.periodo_id);
  return [campus?.sede ?? d.nombre_curso, periodo?.codigo].filter((x): x is string => x !== undefined).join(' · ');
}

/** Un dictado del escenario: carga su detalle, calcula y muestra las tablas, la comparación y los supuestos. */
export function SeccionDictado({ dictado, catalogo, detalle, comisionIds, escenario, seleccion, seleccionPorDimension, alElegirCelda, alAlternar }: PropsSeccionDictado) {
  const ahora = useAhora();
  const { puede } = useSesion();
  const enlace = useEnlaceConFiltros();
  const [indiceDetalle, setIndiceDetalle] = useState(0);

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
  const resultado = useMemo(() => (prep === null ? null : calcularDictado(prep, escenario)), [prep, escenario]);
  const materia = catalogo.materiaPorId.get(dictado.materia_id);
  const titulo = etiquetaDictado(dictado, catalogo);

  const encabezado = (
    <Group justify="space-between" align="flex-end">
      <Title order={2} size="h3">
        {titulo}
      </Title>
      {prep !== null && (
        <ChipFrescura
          ultimoCorte={prep.corte}
          desactualizadas={prep.comisiones.filter((c) => c.excluida !== null).map((c) => ({ nombre: c.nombre, ultimoCorte: c.ultimoCorte }))}
          umbralDias={umbralFrescuraDias(dictado.umbrales)}
        />
      )}
    </Group>
  );

  if (detalle.estado === 'error' || detalle.estado === 'incompleto') {
    return (
      <Stack gap="sm">
        {encabezado}
        <EstadoError error={new Error(detalle.error?.message ?? 'No se pudo cargar el detalle del dictado')} alReintentar={detalle.reintentar} />
      </Stack>
    );
  }
  if (prep === null || resultado === null) {
    const fraccion = detalle.progreso.fraccion;
    return (
      <Stack gap="sm" role="status" aria-label={`Cargando ${titulo}`}>
        {encabezado}
        <Text size="sm" c="dimmed">
          Cargando el detalle del dictado{fraccion === null ? '…' : ` (${String(Math.round(fraccion * 100))} %)`}
        </Text>
        <Progress value={fraccion === null ? 5 : fraccion * 100} animated aria-label="Progreso de la carga" />
      </Stack>
    );
  }

  if (resultado.sinClasificar) {
    return (
      <Stack gap="sm">
        {encabezado}
        <Alert color="yellow" title="Este dictado no tiene los TP clasificados">
          Las actividades no tienen tipo «tp» ni clave, así que no se calcula nada.{' '}
          {puede('catalogo_escribir') ? (
            <Anchor component={Link} to={enlace(RUTA_ACTIVIDADES)}>
              Clasificar las actividades en Administración
            </Anchor>
          ) : (
            'Pedile a quien administra el catálogo que clasifique las actividades.'
          )}
        </Alert>
      </Stack>
    );
  }

  const exigencia = exigenciaEfectiva(prep, escenario);
  const indice = Math.min(indiceDetalle, Math.max(0, resultado.fechas.length - 1));
  const detalleFecha = resultado.fechas[indice];
  const hayRango = resultado.supuestos?.hayRango === true;
  const textoDeExigencia = textoExigencia(exigencia, resultado.fechas[0]?.exigenciaN);
  const clavesPedidas = escenario.exigencia?.tipo === 'claves' ? escenario.exigencia : null;
  const avisosClaves = resultado.fechas.flatMap((f) => [
    ...f.clavesDesconocidas.map((k) => `La clave «${k}» no existe en este dictado.`),
    ...f.clavesFueraDeFecha.map((k) => `«${k}» vence después del ${fechaCorta(f.fecha)} y no cuenta en esa fecha.`),
  ]);

  return (
    <Stack gap="md">
      {encabezado}
      {resultado.vigente !== null && (
        <Text size="sm" c="dimmed">
          Reglas vigentes: «{resultado.vigente.condicionNombre}» exige{' '}
          {resultado.vigente.claves === null ? `${String(resultado.vigente.n)} TP aprobados` : `aprobar ${resultado.vigente.claves.join(', ')}`}.
        </Text>
      )}
      {clavesPedidas !== null && clavesPedidas.claves.length === 0 && (
        <Alert color="blue" role="status">
          Elegí al menos un TP por clave: sin lista, la exigencia no pide nada y todos quedan habilitados.
        </Alert>
      )}
      {[...new Set(avisosClaves)].map((a) => (
        <Alert key={a} color="yellow" role="status" py={6}>
          {a}
        </Alert>
      ))}
      {detalleFecha !== undefined && (
        <>
          <Panel
            titulo="Habilitados por comisión"
            descripcion={`Exigencia: ${textoDeExigencia}. Se cuentan los TP que vencen hasta el ${fechaCorta(detalleFecha.fecha)} (${String(detalleFecha.tpDisponibles.length)} disponibles).`}
            acciones={
              resultado.fechas.length > 1 ? (
                <Select
                  label="Fecha que se muestra en detalle"
                  data={resultado.fechas.map((f, i) => ({ value: String(i), label: fechaCorta(f.fecha) }))}
                  value={String(indice)}
                  allowDeselect={false}
                  onChange={(v) => {
                    setIndiceDetalle(Number(v ?? 0));
                  }}
                  style={{ maxWidth: 240 }}
                />
              ) : undefined
            }
          >
            <TablaHabilitados resultado={detalleFecha} dictado={resultado} base={escenario.base} seleccion={seleccion} />
          </Panel>
          <Panel
            titulo="Cuántos TP pedir"
            descripcion="Para cada cantidad exigida, el porcentaje de habilitados por comisión y total. Un clic en una celda fija la exigencia del escenario y selecciona la comisión."
          >
            <TablaCuantosTP
              resultado={detalleFecha}
              exigenciaN={detalleFecha.exigenciaN}
              vigente={resultado.vigente}
              hayRango={hayRango}
              alElegir={alElegirCelda}
              seleccion={seleccionPorDimension}
            />
          </Panel>
        </>
      )}
      <Panel
        titulo="Comparación de fechas"
        descripcion="Las fechas se muestran con el mismo peso: la herramienta no recomienda ninguna, la elige la coordinación."
      >
        {resultado.fechas.length < 2 ? (
          <Text size="sm" c="dimmed">
            Agregá una segunda fecha en el escenario para compararlas lado a lado.
          </Text>
        ) : (
          <ComparadorDeFechas fechas={resultado.fechas} hayRango={hayRango} seleccion={seleccion} alAlternar={alAlternar} />
        )}
      </Panel>
      <Panel titulo="Supuestos de la proyección" descripcion="Base de cálculo y tasas usadas. Todo lo proyectado se rotula como proyección.">
        <PanelSupuestos supuestos={resultado.supuestos} base={escenario.base} criterio={escenario.criterio} seleccion={seleccion} />
      </Panel>
      <RegistrarDecision
        dictadoId={dictado.id}
        carreraId={materia?.carrera_id ?? null}
        datos={{
          materia: `${materia?.codigo ?? ''} ${titulo}`.trim(),
          fechas: resultado.fechas,
          exigencia: textoDeExigencia,
          base: escenario.base,
          criterio: escenario.criterio,
          supuestos: resultado.supuestos,
        }}
      />
      {resultado.fechas.length > 0 && resultado.fechas.every((f) => f.total.comisionesExcluidas > 0) && (
        <Badge color="yellow" variant="light">
          Hay comisiones fuera del total por datos desactualizados
        </Badge>
      )}
    </Stack>
  );
}
