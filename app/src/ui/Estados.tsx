import { Alert, Button, Group, List, Modal, Paper, Skeleton, Stack, Text, Title } from '@mantine/core';

export interface PropsEstadoVacio {
  titulo: string;
  descripcion?: string;
  accion?: { etiqueta: string; alClic: () => void };
  /** Causas posibles o filtros responsables. */
  causas?: readonly string[];
}

/** Estado vacío: dice por qué no hay nada y ofrece una acción. */
export function EstadoVacio({ titulo, descripcion, accion, causas }: PropsEstadoVacio) {
  return (
    <Paper withBorder p="lg" role="region" aria-label={titulo}>
      <Stack gap="xs" align="flex-start">
        <Title order={3} size="h4">
          {titulo}
        </Title>
        {descripcion !== undefined && <Text c="dimmed">{descripcion}</Text>}
        {causas !== undefined && causas.length > 0 && (
          <List size="sm" aria-label="Causas">
            {causas.map((causa) => (
              <List.Item key={causa}>{causa}</List.Item>
            ))}
          </List>
        )}
        {accion !== undefined && (
          <Button variant="light" onClick={accion.alClic}>
            {accion.etiqueta}
          </Button>
        )}
      </Stack>
    </Paper>
  );
}

export interface PropsEstadoError {
  error?: unknown;
  alReintentar?: () => void;
  /** Error de permiso: no muestra detalle ni da pistas sobre datos fuera del alcance. */
  permiso?: boolean;
}

function mensajeDe(error: unknown): string {
  if (error instanceof Error && error.message !== '') return error.message;
  return 'No se pudo cargar la información.';
}

/** Error recuperable (con «Reintentar») o error de permiso (sin detalle). */
export function EstadoError({ error, alReintentar, permiso = false }: PropsEstadoError) {
  if (permiso) {
    return (
      <Alert color="red" title="No tenés acceso a estos datos" role="alert">
        Si creés que es un error, pedíselo a la coordinación.
      </Alert>
    );
  }
  return (
    <Alert color="red" title="Ocurrió un error" role="alert">
      <Stack gap="xs" align="flex-start">
        <Text size="sm">{mensajeDe(error)}</Text>
        {alReintentar !== undefined && (
          <Button size="xs" variant="light" color="red" onClick={alReintentar}>
            Reintentar
          </Button>
        )}
      </Stack>
    </Alert>
  );
}

export interface PropsCargando {
  etiqueta?: string;
  lineas?: number;
}

/** Esqueleto de carga anunciado como estado. */
export function Cargando({ etiqueta = 'Cargando…', lineas = 3 }: PropsCargando) {
  return (
    <div role="status" aria-label={etiqueta}>
      <Stack gap="xs">
        {Array.from({ length: lineas }, (_, indice) => (
          <Skeleton key={indice} height={16} width={indice === lineas - 1 ? '60%' : '100%'} />
        ))}
      </Stack>
    </div>
  );
}

export interface PropsModalConfirmar {
  abierto: boolean;
  titulo: string;
  mensaje: string;
  etiquetaConfirmar?: string;
  peligro?: boolean;
  alConfirmar: () => void;
  alCancelar: () => void;
}

export function ModalConfirmar({
  abierto,
  titulo,
  mensaje,
  etiquetaConfirmar = 'Confirmar',
  peligro = false,
  alConfirmar,
  alCancelar,
}: PropsModalConfirmar) {
  return (
    <Modal opened={abierto} onClose={alCancelar} title={titulo} transitionProps={{ duration: 0 }} centered>
      <Stack>
        <Text>{mensaje}</Text>
        <Group justify="flex-end">
          <Button variant="default" onClick={alCancelar}>
            Cancelar
          </Button>
          <Button color={peligro ? 'red' : 'indigo'} onClick={alConfirmar}>
            {etiquetaConfirmar}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
