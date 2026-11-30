import { Alert, Anchor, Button, List, Stack, Text, Title } from '@mantine/core';
import { Link } from 'react-router-dom';

import { EstadoError } from '../../ui/Estados';
import { useEstadoSesion } from '../sesion/contexto';

/** Autenticado pero sin perfil activo: ninguna consulta de datos se dispara. */
export function AccesoPendiente() {
  const { estado, acciones } = useEstadoSesion();
  const desactivado = estado.tipo === 'sin_perfil' && estado.motivo === 'desactivado';
  return (
    <Stack maw={480} mx="auto" mt="xl" px="md">
      <Title order={1}>Acceso pendiente</Title>
      <Alert color="yellow" variant="light" role="status">
        {desactivado
          ? 'Tu usuario fue desactivado. Pedile a la coordinación que lo vuelva a activar.'
          : 'Tu usuario todavía no tiene un perfil asignado, pedíselo a la coordinación'}
      </Alert>
      <Button
        variant="light"
        onClick={() => {
          if (desactivado) acciones.reintentar();
          else void acciones.cerrarSesion();
        }}
      >
        {desactivado ? 'Volver a ingresar' : 'Cerrar sesión'}
      </Button>
    </Stack>
  );
}

/** No se pudo leer el perfil (red caída, proyecto pausado). */
export function ErrorDeSesion() {
  const { estado, acciones } = useEstadoSesion();
  const red = estado.tipo === 'error' && estado.esRed;
  return (
    <Stack maw={520} mx="auto" mt="xl" px="md">
      <Title order={1}>No se pudo ingresar</Title>
      <EstadoError error={new Error(estado.tipo === 'error' ? estado.mensaje : 'Error')} alReintentar={acciones.reintentar} />
      {red && (
        <Text size="sm" c="dimmed">
          Si el proyecto estuvo inactivo, puede estar reactivándose: esperá un minuto y reintentá.
        </Text>
      )}
    </Stack>
  );
}

/** Build real sin las variables de Supabase: no cae en modo demo. */
export function ConfiguracionIncompleta({ faltantes }: { faltantes: readonly string[] }) {
  return (
    <Stack maw={520} mx="auto" mt="xl" px="md">
      <Title order={1}>Configuración incompleta</Title>
      <Alert color="red" variant="light" role="alert">
        Esta compilación necesita variables de entorno que no están definidas.
      </Alert>
      <List size="sm" aria-label="Variables faltantes">
        {faltantes.map((nombre) => (
          <List.Item key={nombre}>
            <code>{nombre}</code>
          </List.Item>
        ))}
      </List>
      <Text size="sm" c="dimmed">
        Para ver datos de ejemplo hay que compilar el modo demostración (<code>npm run build:demo</code>).
      </Text>
    </Stack>
  );
}

export function SinAcceso() {
  return (
    <Stack>
      <Title order={1}>Sin acceso</Title>
      <Text>No tenés acceso a esta vista.</Text>
      <Anchor component={Link} to="/">
        Volver al Panorama
      </Anchor>
    </Stack>
  );
}

export function NoEncontrada() {
  return (
    <Stack gap="xs">
      <Title order={1}>No encontrada</Title>
      <Text>La página que buscás no existe.</Text>
      <Anchor component={Link} to="/">
        Volver al Panorama
      </Anchor>
    </Stack>
  );
}

export function SinVistas() {
  return (
    <Stack gap="xs">
      <Title order={1}>Todavía no hay vistas</Title>
      <Text>No hay vistas registradas para tu perfil.</Text>
    </Stack>
  );
}
