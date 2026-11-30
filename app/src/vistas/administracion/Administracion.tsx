import { Alert, Anchor, Button, Group, Stack, Title } from '@mantine/core';
import { lazy, Suspense } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';

import { useEnlaceConFiltros } from '../../filtros';
import { useSesion } from '../../nucleo/sesion/contexto';
import { Cargando, PanelSeguro } from '../../ui';

const Catalogo = lazy(() => import('./paginas/Catalogo'));
const Actividades = lazy(() => import('./paginas/Actividades'));
const Reglas = lazy(() => import('./paginas/Reglas'));
const Usuarios = lazy(() => import('./paginas/Usuarios'));

type Pagina = 'catalogo' | 'actividades' | 'reglas' | 'usuarios';

const PAGINAS: readonly { id: Pagina; titulo: string }[] = [
  { id: 'catalogo', titulo: 'Catálogo' },
  { id: 'actividades', titulo: 'Actividades' },
  { id: 'reglas', titulo: 'Reglas y umbrales' },
  { id: 'usuarios', titulo: 'Usuarios' },
];

function esPagina(valor: string | undefined): valor is Pagina {
  return PAGINAS.some((p) => p.id === valor);
}

/** Administración: barra de páginas (Usuarios solo con la capacidad de administrar usuarios) y la página elegida. */
export default function Administracion() {
  const { pagina } = useParams<{ pagina?: string }>();
  const { puede } = useSesion();
  const enlace = useEnlaceConFiltros();
  const puedeUsuarios = puede('usuarios_administrar');
  const visibles = PAGINAS.filter((p) => p.id !== 'usuarios' || puedeUsuarios);

  if (pagina === undefined) return <Navigate to={enlace('/administracion/catalogo')} replace />;
  if (!esPagina(pagina)) return <Navigate to={enlace('/administracion/catalogo')} replace />;

  return (
    <Stack gap="md">
      <Title order={1} size="h2">
        Administración
      </Title>
      <Group component="nav" aria-label="Páginas de administración" gap="xs">
        {visibles.map((p) => (
          <Button
            key={p.id}
            component={Link}
            to={enlace(`/administracion/${p.id}`)}
            variant={p.id === pagina ? 'filled' : 'light'}
            aria-current={p.id === pagina ? 'page' : undefined}
          >
            {p.titulo}
          </Button>
        ))}
      </Group>

      {pagina === 'usuarios' && !puedeUsuarios ? (
        <Alert color="red" title="Sin acceso" role="alert">
          No tenés acceso a esta sección.{' '}
          <Anchor component={Link} to={enlace('/administracion/catalogo')}>
            Volver al catálogo
          </Anchor>
        </Alert>
      ) : (
        <PanelSeguro titulo={PAGINAS.find((p) => p.id === pagina)?.titulo ?? 'Administración'}>
          <Suspense fallback={<Cargando etiqueta="Cargando la página" />}>
            {pagina === 'catalogo' && <Catalogo />}
            {pagina === 'actividades' && <Actividades />}
            {pagina === 'reglas' && <Reglas />}
            {pagina === 'usuarios' && <Usuarios />}
          </Suspense>
        </PanelSeguro>
      )}
    </Stack>
  );
}
