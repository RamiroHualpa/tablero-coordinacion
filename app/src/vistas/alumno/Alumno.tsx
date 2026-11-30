import { Alert, Anchor, Badge, Button, Group, List, Paper, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';

import { MINIMO_BUSQUEDA, textoDeBusqueda, useBuscarAlumnos, useCatalogo, useDetalleDictado } from '../../datos/consultas';
import type { AlumnoEncontrado, Catalogo, ComisionCompleta } from '../../datos/consultas';
import { useEnlaceConFiltros } from '../../filtros';
import { Cargando, EstadoError, EstadoVacio, formatearEntero, formatearFechaHora, PanelSeguro } from '../../ui';
import { CeldaDeEntrega, InsigniaEstado } from '../comision/componentes';
import { nombreCompleto } from '../comision/datos/armarComision';
import { enlacePerfilMoodle } from '../comision/datos/enlaces';
import { armarFicha, idsHomonimos } from './datos/fichaAlumno';

interface InscripcionVisible {
  inscripcionId: string;
  completa: ComisionCompleta;
}

/** Inscripciones del alumno que caen dentro del alcance del usuario (las demás se omiten en silencio). */
function inscripcionesVisibles(encontrado: AlumnoEncontrado, catalogo: Catalogo): InscripcionVisible[] {
  const lista: InscripcionVisible[] = [];
  for (const i of encontrado.inscripciones) {
    const completa = catalogo.completaPorComisionId.get(i.comision_id);
    if (completa !== undefined) lista.push({ inscripcionId: i.id, completa });
  }
  return lista.sort((a, b) =>
    `${a.completa.materia.codigo}${a.completa.comision.nombre}`.localeCompare(`${b.completa.materia.codigo}${b.completa.comision.nombre}`, 'es', { numeric: true }),
  );
}

/** Vista Alumno: búsqueda (mínimo 3 caracteres) y ficha con una sección por dictado. */
export default function Alumno() {
  const { alumnoId } = useParams<{ alumnoId?: string }>();
  const ubicacion = useLocation();
  const navegar = useNavigate();
  const enlace = useEnlaceConFiltros();
  const inicial = (ubicacion.state as { texto?: unknown } | null)?.texto;
  // El texto buscado vive solo en memoria: no va a la URL ni al almacenamiento.
  const [texto, setTexto] = useState(typeof inicial === 'string' ? inicial : '');
  const busqueda = useBuscarAlumnos(texto);
  const catalogo = useCatalogo();
  const largo = textoDeBusqueda(texto).length;
  const elegido = busqueda.data?.find((e) => e.alumno.id === alumnoId);

  return (
    <Stack gap="md">
      <Title order={2}>Alumno</Title>
      <TextInput
        label="Buscar alumno por apellido o nombres"
        description={`Escribí al menos ${String(MINIMO_BUSQUEDA)} caracteres.`}
        value={texto}
        onChange={(e) => {
          setTexto(e.currentTarget.value);
        }}
        autoComplete="off"
        maw={420}
      />
      <PanelSeguro titulo="Resultados de la búsqueda">
        {largo < MINIMO_BUSQUEDA ? (
          alumnoId === undefined ? (
            <Text size="sm" c="dimmed" role="status">
              {largo === 0 ? 'Todavía no buscaste a nadie.' : `Faltan caracteres: la búsqueda empieza con ${String(MINIMO_BUSQUEDA)}.`}
            </Text>
          ) : null
        ) : busqueda.isPending ? (
          <Cargando etiqueta="Buscando…" lineas={2} />
        ) : busqueda.isError ? (
          <EstadoError error={busqueda.error} alReintentar={() => void busqueda.refetch()} />
        ) : busqueda.data.length === 0 ? (
          <EstadoVacio titulo="Sin resultados" descripcion="No hay alumnos con ese apellido o nombre dentro de tu alcance." />
        ) : catalogo.data === undefined ? (
          <Cargando etiqueta="Cargando el catálogo…" lineas={2} />
        ) : (
          <Resultados
            encontrados={busqueda.data}
            catalogo={catalogo.data}
            seleccionado={alumnoId}
            alElegir={(id) => {
              void navegar(enlace(`/alumno/${id}`), { state: { texto } });
            }}
          />
        )}
      </PanelSeguro>
      {alumnoId !== undefined && elegido === undefined && (
        <EstadoVacio
          titulo="Buscá al alumno para abrir su ficha"
          descripcion="Por privacidad el nombre no queda en la dirección: escribí su apellido para volver a verlo."
        />
      )}
      {elegido !== undefined && catalogo.data !== undefined && (
        <PanelSeguro titulo="Ficha del alumno">
          <Ficha encontrado={elegido} catalogo={catalogo.data} />
        </PanelSeguro>
      )}
    </Stack>
  );
}

function Resultados({
  encontrados,
  catalogo,
  seleccionado,
  alElegir,
}: {
  encontrados: readonly AlumnoEncontrado[];
  catalogo: Catalogo;
  seleccionado: string | undefined;
  alElegir: (alumnoId: string) => void;
}) {
  const homonimos = useMemo(() => idsHomonimos(encontrados.map((e) => e.alumno)), [encontrados]);
  return (
    <Stack gap="xs">
      <Text size="sm" role="status">
        {`${formatearEntero(encontrados.length)} ${encontrados.length === 1 ? 'alumno encontrado' : 'alumnos encontrados'}`}
      </Text>
      <List listStyleType="none" spacing="xs" aria-label="Alumnos encontrados">
        {encontrados.map((e) => {
          const visibles = inscripcionesVisibles(e, catalogo);
          const sede = catalogo.campusPorId.get(e.alumno.campus_id)?.sede ?? 'Campus sin nombre';
          return (
            <List.Item key={e.alumno.id}>
              <Button
                variant={seleccionado === e.alumno.id ? 'filled' : 'light'}
                color="gray"
                fullWidth
                justify="flex-start"
                h="auto"
                py={6}
                aria-pressed={seleccionado === e.alumno.id}
                onClick={() => {
                  alElegir(e.alumno.id);
                }}
              >
                <Stack gap={0} align="flex-start">
                  <Text fw={600} size="sm">
                    {nombreCompleto(e.alumno)}
                  </Text>
                  <Text size="xs">
                    {`${sede} · ${visibles.map((v) => `${v.completa.materia.codigo} ${v.completa.comision.nombre}`).join(', ') || 'sin inscripciones en tu alcance'}`}
                  </Text>
                </Stack>
              </Button>
              {homonimos.has(e.alumno.id) && (
                <Text size="xs" c="dimmed">
                  Hay otro alumno con el mismo nombre: se distinguen por campus y comisión.
                </Text>
              )}
            </List.Item>
          );
        })}
      </List>
    </Stack>
  );
}

function Ficha({ encontrado, catalogo }: { encontrado: AlumnoEncontrado; catalogo: Catalogo }) {
  const { alumno } = encontrado;
  const visibles = inscripcionesVisibles(encontrado, catalogo);
  const campus = catalogo.campusPorId.get(alumno.campus_id);
  const perfil = enlacePerfilMoodle(campus?.url, alumno.moodle_user_id);
  return (
    <Stack gap="md">
      <Group justify="space-between" align="flex-start">
        <div>
          <Title order={3}>{nombreCompleto(alumno)}</Title>
          <Text size="sm" c="dimmed">
            {`${campus?.sede ?? 'Campus'} · ID de Moodle ${String(alumno.moodle_user_id)}`}
          </Text>
        </div>
        {perfil !== null && (
          <Anchor href={perfil} target="_blank" rel="noreferrer noopener" size="sm">
            Ver perfil en el campus
          </Anchor>
        )}
      </Group>
      <Text size="xs" c="dimmed">
        Sin datos de contacto personal: el contacto se hace por la mensajería del campus.
      </Text>
      {visibles.length === 0 ? (
        <EstadoVacio titulo="Sin inscripciones a mostrar" descripcion="Este alumno no tiene inscripciones dentro de tu alcance." />
      ) : (
        visibles.map((v) => (
          <PanelSeguro key={v.inscripcionId} titulo={`${v.completa.materia.codigo} · ${v.completa.comision.nombre}`}>
            <FichaDeDictado inscripcionId={v.inscripcionId} completa={v.completa} />
          </PanelSeguro>
        ))
      )}
    </Stack>
  );
}

function FichaDeDictado({ inscripcionId, completa }: { inscripcionId: string; completa: ComisionCompleta }) {
  const detalle = useDetalleDictado(completa.dictado.id, { comisiones: [completa.comision.id] });
  const ficha = useMemo(
    () =>
      detalle.filas.inscripciones.some((i) => i.id === inscripcionId)
        ? armarFicha(completa.dictado, detalle.filas, inscripcionId)
        : null,
    [completa.dictado, detalle.filas, inscripcionId],
  );
  const titulo = `${completa.materia.nombre} · ${completa.comision.nombre} (${completa.periodo.codigo})`;

  if (detalle.estado === 'error') {
    return <EstadoError error={detalle.error?.message ?? undefined} alReintentar={detalle.reintentar} />;
  }
  if (ficha === null) {
    if (detalle.estado === 'cargando') return <Cargando etiqueta={`Cargando ${titulo}…`} lineas={3} />;
    return <EstadoVacio titulo={titulo} descripcion="Todavía no hay datos de este alumno en esta comisión." />;
  }
  return (
    <Paper withBorder p="md" component="section" aria-label={titulo}>
      <Stack gap="sm">
        <Title order={4}>{titulo}</Title>
        {detalle.estado === 'incompleto' && (
          <Alert color="orange" title="Datos incompletos" role="alert">
            <Group gap="sm">
              <Text size="sm">No se pudo traer todo el detalle.</Text>
              <Button size="xs" variant="light" onClick={detalle.reintentar}>
                Reintentar
              </Button>
            </Group>
          </Alert>
        )}
        <Group gap="sm" align="center">
          <InsigniaEstado etiqueta={ficha.etiqueta} />
          {ficha.motivos.length > 0 && <Text size="sm">{ficha.motivos.join('; ')}</Text>}
        </Group>
        <List size="sm" aria-label="Accesos y avance" listStyleType="none">
          <List.Item>{`Último acceso a la materia: ${ficha.accesoMateria}`}</List.Item>
          <List.Item>{`Último acceso al campus: ${ficha.accesoCampus}`}</List.Item>
          <List.Item>{`Entregadas: ${formatearEntero(ficha.entregadas)} · Vencidas sin entregar: ${formatearEntero(ficha.vencidasSinEntregar)} · Días sin abrir: ${formatearEntero(ficha.diasSinAbrir)}`}</List.Item>
          {ficha.fechaCorte !== null && <List.Item>{`Datos al ${formatearFechaHora(ficha.fechaCorte)}`}</List.Item>}
        </List>
        <Condiciones ficha={ficha} />
        <Table withTableBorder aria-label={`Avance por actividad: ${titulo}`}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th scope="col">Actividad</Table.Th>
              <Table.Th scope="col">Estado</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {ficha.avance.map((a) => (
              <Table.Tr key={a.actividadId}>
                <Table.Td>{a.titulo}</Table.Td>
                <Table.Td>
                  <CeldaDeEntrega celda={a.celda} />
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Stack>
    </Paper>
  );
}

function Condiciones({ ficha }: { ficha: ReturnType<typeof armarFicha> }) {
  if (ficha.estadoReglas !== 'ok') {
    return (
      <Alert color="yellow" title="Este dictado no tiene reglas válidas" role="status">
        <Text size="sm">No se calculan condiciones para este dictado.</Text>
      </Alert>
    );
  }
  return (
    <Stack gap={4}>
      <Title order={5}>Condiciones</Title>
      <List size="sm" listStyleType="none" aria-label="Condiciones calculadas">
        {ficha.condiciones.map((c) => (
          <List.Item key={c.id}>
            <Badge color={c.cumple ? 'teal' : 'gray'} variant="light" radius="sm" style={{ textTransform: 'none' }}>
              <span aria-hidden="true">{c.cumple ? '✓ ' : '✗ '}</span>
              {c.cumple ? 'Cumple' : 'No cumple'}
            </Badge>{' '}
            {c.nombre}
            {!c.cumple && c.texto !== '' && (
              <Text size="xs" c="dimmed" component="span">{` — ${c.texto}`}</Text>
            )}
          </List.Item>
        ))}
      </List>
      {ficha.estadoFinal !== null && <Text size="sm">{`Estado final calculado: ${ficha.estadoFinal}`}</Text>}
      {ficha.notaFinal !== null && <Text size="sm">{`Nota final calculada: ${new Intl.NumberFormat('es-AR').format(ficha.notaFinal)}`}</Text>}
    </Stack>
  );
}
