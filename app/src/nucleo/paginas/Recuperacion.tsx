import { Alert, Anchor, Button, Paper, PasswordInput, Stack, Text, TextInput, Title } from '@mantine/core';
import { useState } from 'react';
import type { SyntheticEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { useEstadoSesion } from '../sesion/contexto';

const MINIMO_CLAVE = 8;

/** «Olvidé mi contraseña»: siempre el mismo mensaje, exista o no la cuenta. */
export function Olvide() {
  const { acciones } = useEstadoSesion();
  const [email, setEmail] = useState('');
  const [enviado, setEnviado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function alEnviar(evento: SyntheticEvent) {
    evento.preventDefault();
    setError(null);
    const { error: falla } = await acciones.pedirRecuperacion(email);
    if (falla !== null) setError(falla);
    else setEnviado(true);
  }

  return (
    <Stack maw={420} mx="auto" mt="xl" px="md">
      <Title order={1}>Recuperar contraseña</Title>
      <Paper withBorder p="lg">
        {enviado ? (
          <Alert color="green" variant="light" role="status">
            Si el email corresponde a una cuenta, te enviamos un correo con el enlace para elegir una contraseña nueva.
          </Alert>
        ) : (
          <form onSubmit={(e) => void alEnviar(e)} noValidate>
            <Stack gap="sm">
              <TextInput
                label="Email"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => {
                  setEmail(e.currentTarget.value);
                }}
                required
              />
              {error !== null && (
                <Alert color="red" variant="light" role="alert">
                  {error}
                </Alert>
              )}
              <Button type="submit" disabled={email === ''}>
                Enviar enlace
              </Button>
            </Stack>
          </form>
        )}
      </Paper>
      <Anchor component={Link} to="/acceso" size="sm">
        Volver a ingresar
      </Anchor>
    </Stack>
  );
}

/** «Nueva contraseña»: se muestra tras canjear el código del correo de recuperación. */
export function NuevaClave() {
  const { acciones } = useEstadoSesion();
  const navegar = useNavigate();
  const [clave, setClave] = useState('');
  const [repetida, setRepetida] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function alEnviar(evento: SyntheticEvent) {
    evento.preventDefault();
    if (clave.length < MINIMO_CLAVE) {
      setError(`La contraseña necesita al menos ${String(MINIMO_CLAVE)} caracteres.`);
      return;
    }
    if (clave !== repetida) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    const { error: falla } = await acciones.cambiarClave(clave);
    if (falla !== null) {
      setError(falla);
      return;
    }
    void navegar('/', { replace: true });
  }

  return (
    <Stack maw={420} mx="auto" mt="xl" px="md">
      <Title order={1}>Nueva contraseña</Title>
      <Paper withBorder p="lg">
        <form onSubmit={(e) => void alEnviar(e)} noValidate>
          <Stack gap="sm">
            <PasswordInput
              label="Contraseña nueva"
              autoComplete="new-password"
              value={clave}
              onChange={(e) => {
                setClave(e.currentTarget.value);
              }}
              required
            />
            <PasswordInput
              label="Repetí la contraseña"
              autoComplete="new-password"
              value={repetida}
              onChange={(e) => {
                setRepetida(e.currentTarget.value);
              }}
              required
            />
            {error !== null && (
              <Alert color="red" variant="light" role="alert">
                {error}
              </Alert>
            )}
            <Button type="submit">Guardar contraseña</Button>
          </Stack>
        </form>
      </Paper>
    </Stack>
  );
}

/** El código del correo venció o ya se usó. */
export function CodigoInvalido() {
  const { acciones } = useEstadoSesion();
  const navegar = useNavigate();
  return (
    <Stack maw={420} mx="auto" mt="xl" px="md">
      <Title order={1}>El enlace no sirve</Title>
      <Alert color="red" variant="light" role="alert">
        El enlace de recuperación venció o ya se usó.
      </Alert>
      <Button
        onClick={() => {
          acciones.reintentar();
          void navegar('/olvide', { replace: true });
        }}
      >
        Pedir otro correo
      </Button>
      <Text size="sm" c="dimmed">
        Los enlaces de recuperación duran poco tiempo y sirven una sola vez.
      </Text>
    </Stack>
  );
}
