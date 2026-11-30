import { Alert, Anchor, Button, Paper, PasswordInput, Stack, Text, TextInput, Title } from '@mantine/core';
import { useState } from 'react';
import type { SyntheticEvent } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';

import { rutaSegura } from '../rutaSegura';
import { useEstadoSesion } from '../sesion/contexto';

export function Acceso() {
  const { acciones } = useEstadoSesion();
  const [email, setEmail] = useState('');
  const [clave, setClave] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function alEnviar(evento: SyntheticEvent) {
    evento.preventDefault();
    setError(null);
    setEnviando(true);
    const resultado = await acciones.ingresar(email, clave);
    setEnviando(false);
    if (resultado.error !== null) {
      // El formulario conserva el email; se vacía solo la contraseña.
      setClave('');
      setError(resultado.error);
      return;
    }
    // Al quedar la sesión activa, el enrutador redirige desde /acceso a la ruta pedida (`RedirigirDesdeAcceso`).
  }

  return (
    <Stack maw={420} mx="auto" mt="xl" px="md">
      <Title order={1}>Tablero de coordinación</Title>
      <Paper withBorder p="lg">
        <form onSubmit={(e) => void alEnviar(e)} noValidate>
          <Stack gap="sm">
            <Title order={2} size="h3">
              Ingresar
            </Title>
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
            <PasswordInput
              label="Contraseña"
              autoComplete="current-password"
              value={clave}
              onChange={(e) => {
                setClave(e.currentTarget.value);
              }}
              required
            />
            {error !== null && (
              <Alert color="red" variant="light" role="alert">
                {error}
              </Alert>
            )}
            <Button type="submit" loading={enviando} disabled={email === '' || clave === ''}>
              Ingresar
            </Button>
            <Anchor component={Link} to="/olvide" size="sm">
              Olvidé mi contraseña
            </Anchor>
          </Stack>
        </form>
      </Paper>
      <Text size="sm" c="dimmed">
        Las cuentas las da la coordinación: no hay registro propio. Si todavía no tenés una, pedísela a quien coordina tu
        carrera.
      </Text>
    </Stack>
  );
}

/** Con sesión activa, `/acceso` lleva a la ruta que se pidió antes de ingresar (o al inicio). */
export function RedirigirDesdeAcceso() {
  const [parametros] = useSearchParams();
  return <Navigate to={rutaSegura(parametros.get('volver'))} replace />;
}
