import { Alert, Anchor, Button, Group, List, Select, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { useCatalogo, useDetalleDictado } from '../../datos/consultas';
import type { ComisionCompleta } from '../../datos/consultas';
import { useEnlaceConFiltros, useFiltros } from '../../filtros';
import { Cargando, EstadoError, EstadoVacio, formatearEntero, PanelSeguro, TablaDatos, TarjetaKpi } from '../../ui';
import type { ColumnaTabla } from '../../ui';
import { AvisoDeReglas, CeldaDeEntrega, InsigniaEstado } from './componentes';
import { armarComision, describirResultado, ETIQUETAS_EN_ORDEN, resumirComision, TEXTO_ETIQUETA } from './datos/armarComision';
import type { ComisionArmada, FilaPadron } from './datos/armarComision';
import { enlacePerfilMoodle } from './datos/enlaces';

const TODOS = 'todos';

function nombreDeComision(c: ComisionCompleta): string {
  return `${c.materia.codigo} · ${c.comision.nombre}`;
}

/** Vista Comisión: elige la comisión (parámetro de la ruta o filtro global) y arma sus paneles. */
export default function Comision() {
  const { comisionId: delParametro } = useParams<{ comisionId?: string }>();
  const filtros = useFiltros();
  const catalogo = useCatalogo();
  const navegar = useNavigate();
  const enlace = useEnlaceConFiltros();

  if (catalogo.isPending) return <Cargando etiqueta="Cargando el catálogo…" />;
  if (catalogo.isError) {
    return <EstadoError error={catalogo.error} alReintentar={() => void catalogo.refetch()} />;
  }
  const disponibles = catalogo.data.comisionesCompletas
    .filter((c) => filtros.comisionIds.has(c.comision.id))
    .sort((a, b) => nombreDeComision(a).localeCompare(nombreDeComision(b), 'es', { numeric: true }));
  const elegidaId = delParametro ?? filtros.valores.comision[0] ?? null;
  const elegida = elegidaId === null ? undefined : catalogo.data.completaPorComisionId.get(elegidaId);

  return (
    <Stack gap="md">
      <Title order={2}>Comisión</Title>
      <Select
        label="Comisión"
        placeholder="Elegí una comisión"
        searchable
        data={disponibles.map((c) => ({ value: c.comision.id, label: nombreDeComision(c) }))}
        value={elegida?.comision.id ?? null}
        onChange={(valor) => {
          if (valor !== null) void navegar(enlace(`/comision/${valor}`));
        }}
        nothingFoundMessage="Ninguna comisión coincide con los filtros"
        maw={420}
      />
      {disponibles.length === 0 ? (
        <EstadoVacio
          titulo="No hay comisiones para mostrar"
          descripcion="No tenés comisiones asignadas todavía o los filtros no dejan ninguna."
        />
      ) : elegida === undefined ? (
        <EstadoVacio
          titulo="Elegí una comisión"
          descripcion={
            elegidaId === null
              ? 'Elegila en la lista para ver su padrón, la matriz de entregas y las condiciones.'
              : 'La comisión pedida no existe o está fuera de tu alcance.'
          }
        />
      ) : (
        <ContenidoComision key={elegida.comision.id} completa={elegida} />
      )}
    </Stack>
  );
}

function ContenidoComision({ completa }: { completa: ComisionCompleta }) {
  const detalle = useDetalleDictado(completa.dictado.id, { comisiones: [completa.comision.id] });
  const armada = useMemo(
    () => armarComision(completa.dictado, detalle.filas, completa.comision.id),
    [completa, detalle.filas],
  );

  if (detalle.estado === 'error') {
    return <EstadoError error={detalle.error?.message ?? undefined} alReintentar={detalle.reintentar} />;
  }
  const hayDatos = detalle.filas.inscripciones.length > 0;
  if (detalle.estado === 'cargando' && !hayDatos) {
    const fraccion = detalle.progreso.fraccion;
    return <Cargando etiqueta={fraccion === null ? 'Cargando la comisión…' : `Cargando la comisión… ${String(Math.round(fraccion * 100))} %`} lineas={5} />;
  }
  if (detalle.estado !== 'cargando' && !hayDatos) {
    return (
      <>
        <PanelSeguro titulo="Contacto del docente">
          <Contacto completa={completa} />
        </PanelSeguro>
        <EstadoVacio
          titulo="Esta comisión todavía no tiene datos"
          descripcion="No hay alumnos inscriptos cargados en ningún corte."
          causas={['Todavía no se subió ningún relevamiento de la comisión.', 'La comisión no tiene alumnos matriculados.']}
        />
      </>
    );
  }
  return (
    <Stack gap="md">
      {detalle.estado === 'cargando' && <Cargando etiqueta="Terminando de cargar los resultados…" lineas={1} />}
      {detalle.estado === 'incompleto' && (
        <Alert color="orange" title="Datos incompletos" role="alert">
          <Group gap="sm">
            <Text size="sm">No se pudo traer todo el detalle. Lo que se muestra puede estar incompleto.</Text>
            <Button size="xs" variant="light" onClick={detalle.reintentar}>
              Reintentar
            </Button>
          </Group>
        </Alert>
      )}
      <PanelSeguro titulo="Resumen">
        <Resumen armada={armada} />
      </PanelSeguro>
      <PanelSeguro titulo="Contacto del docente">
        <Contacto completa={completa} />
      </PanelSeguro>
      <AvisoDeReglas estado={armada.evaluacion.estado} hallazgos={armada.evaluacion.hallazgos} />
      <PanelSeguro titulo="Padrón">
        <Padron armada={armada} />
      </PanelSeguro>
      <PanelSeguro titulo="Matriz de entregas">
        <Matriz armada={armada} />
      </PanelSeguro>
    </Stack>
  );
}

function Resumen({ armada }: { armada: ComisionArmada }) {
  const resumen = resumirComision(armada.padron, armada.evaluacion);
  return (
    <SimpleGrid cols={{ base: 2, sm: 3, lg: 6 }} aria-label="Resumen de la comisión" role="group">
      <TarjetaKpi titulo="Inscriptos" valor={formatearEntero(resumen.total)} />
      {ETIQUETAS_EN_ORDEN.filter((e) => resumen.porEtiqueta[e] > 0).map((e) => (
        <TarjetaKpi key={e} titulo={TEXTO_ETIQUETA[e]} valor={formatearEntero(resumen.porEtiqueta[e])} />
      ))}
      {resumen.porCondicion.map((c) => (
        <TarjetaKpi
          key={c.id}
          titulo={c.nombre}
          valor={formatearEntero(c.cumplen)}
          detalle={`de ${formatearEntero(resumen.total)} cumplen`}
        />
      ))}
    </SimpleGrid>
  );
}

function Contacto({ completa }: { completa: ComisionCompleta }) {
  const { docentes, campus } = completa;
  if (docentes.length === 0) {
    return <Text size="sm">La comisión no tiene docente asignado en el catálogo.</Text>;
  }
  return (
    <Stack gap={4}>
      <Title order={3} size="h5">
        Contacto del docente
      </Title>
      <List size="sm" aria-label="Docentes de la comisión">
        {[...docentes]
          .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
          .map((d) => {
            const perfil = enlacePerfilMoodle(campus.url, d.moodle_user_id);
            return (
              <List.Item key={d.id}>
                {d.nombre} ({d.rol}){' '}
                {perfil !== null && (
                  <Anchor href={perfil} target="_blank" rel="noreferrer noopener">
                    Perfil en el campus
                  </Anchor>
                )}
              </List.Item>
            );
          })}
      </List>
      <Text size="xs" c="dimmed">
        El contacto se hace por la mensajería del campus ({campus.sede}).
      </Text>
    </Stack>
  );
}

function Padron({ armada }: { armada: ComisionArmada }) {
  const navegar = useNavigate();
  const enlace = useEnlaceConFiltros();
  const [estado, setEstado] = useState<string>(TODOS);
  const presentes = ETIQUETAS_EN_ORDEN.filter((e) => armada.padron.some((f) => f.etiqueta === e));
  const filas = estado === TODOS ? armada.padron : armada.padron.filter((f) => f.etiqueta === estado);
  const columnas = useMemo<ColumnaTabla<FilaPadron>[]>(
    () => [
      { id: 'apellido', titulo: 'Apellido', valor: (f) => f.apellido },
      { id: 'nombres', titulo: 'Nombres', valor: (f) => f.nombres },
      {
        id: 'estado',
        titulo: 'Estado',
        valor: (f) => f.textoEstado,
        render: (f) => <InsigniaEstado etiqueta={f.etiqueta} />,
      },
      { id: 'motivos', titulo: 'Motivo', valor: (f) => f.motivos.join('; ') },
      { id: 'acceso', titulo: 'Último acceso a la materia', valor: (f) => f.accesoMateria },
      { id: 'entregadas', titulo: 'Entregadas', valor: (f) => f.entregadas, tipo: 'numero' },
      { id: 'vencidas', titulo: 'Vencidas sin entregar', valor: (f) => f.vencidasSinEntregar, tipo: 'numero' },
      ...armada.evaluacion.condiciones.map<ColumnaTabla<FilaPadron>>((c) => ({
        id: `cond_${c.id}`,
        titulo: c.nombre,
        valor: (f) => (f.condiciones[c.id] === undefined ? null : f.condiciones[c.id] === true ? 'Sí' : 'No'),
      })),
      ...(armada.padron.some((f) => f.estadoFinal !== null)
        ? [{ id: 'estado_final', titulo: 'Estado final', valor: (f: FilaPadron) => f.estadoFinal } satisfies ColumnaTabla<FilaPadron>]
        : []),
    ],
    [armada],
  );
  return (
    <Stack gap="xs">
      <Group justify="space-between" align="flex-end">
        <Title order={3} size="h5">
          Padrón ({formatearEntero(filas.length)})
        </Title>
        <Select
          label="Filtrar por estado"
          data={[{ value: TODOS, label: 'Todos' }, ...presentes.map((e) => ({ value: e, label: TEXTO_ETIQUETA[e] }))]}
          value={estado}
          onChange={(valor) => {
            setEstado(valor ?? TODOS);
          }}
          allowDeselect={false}
          w={220}
        />
      </Group>
      <TablaDatos
        etiqueta="Padrón de la comisión"
        columnas={columnas}
        filas={filas}
        idFila={(f) => f.id}
        alClicFila={(f) => {
          void navegar(enlace(`/alumno/${f.alumnoId}`), { state: { texto: f.apellido } });
        }}
        vacio={<p role="status">Ningún alumno tiene ese estado.</p>}
      />
    </Stack>
  );
}

function Matriz({ armada }: { armada: ComisionArmada }) {
  const actividades = armada.actividades;
  const columnas = useMemo<ColumnaTabla<FilaPadron>[]>(
    () => [
      { id: 'alumno', titulo: 'Alumno', valor: (f) => f.nombre, ancho: 200 },
      ...actividades.map<ColumnaTabla<FilaPadron>>((a) => ({
        id: `act_${a.id}`,
        titulo: a.titulo,
        valor: (f) => describirResultado(armada.resultados.get(f.id)?.get(a.id)).texto,
        render: (f) => <CeldaDeEntrega celda={describirResultado(armada.resultados.get(f.id)?.get(a.id))} />,
        ancho: 150,
      })),
    ],
    [actividades, armada.resultados],
  );
  if (actividades.length === 0) {
    return <EstadoVacio titulo="No hay actividades incluidas" descripcion="El dictado todavía no tiene actividades incluidas en el seguimiento." />;
  }
  return (
    <Stack gap="xs">
      <Title order={3} size="h5">
        Matriz de entregas
      </Title>
      <Text size="xs" c="dimmed">
        Las actividades siguen el orden de vencimiento. ✓ entregada o corregida, ◐ borrador, ✗ sin entrega, – no aplica.
      </Text>
      <TablaDatos etiqueta="Matriz alumno por actividad" columnas={columnas} filas={armada.padron} idFila={(f) => f.id} alto={480} />
    </Stack>
  );
}
