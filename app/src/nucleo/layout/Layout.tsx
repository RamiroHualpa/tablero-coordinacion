import { ActionIcon, AppShell, Burger, Group, Menu, NavLink, Stack, Title } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { Suspense, useEffect } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';

import { SelectorEsquema } from '../../componentes/SelectorEsquema';
import { useFrescura } from '../../datos/consultas/frescura';
import { useCliente } from '../../datos/cliente';
import { FiltrosGlobales } from '../../filtros/FiltrosGlobales';
import { sinSelecciones } from '../../filtros/serializar';
import { useChips } from '../../filtros/useChips';
import {
  ChipFrescura,
  Cargando,
  EstadoVacio,
  FiltrosActivos,
  PanelSeguro,
  ProveedorAnuncios,
  SaltarAlContenido,
  useAnunciar,
  ID_CONTENIDO_PRINCIPAL,
} from '../../ui';
import { puedeVerVista, rutaDeMenu } from '../registro';
import type { VistaRegistrada } from '../registro';
import { useSesion } from '../sesion/contexto';
import { ALTO_FRANJA_DEMO, FranjaDemo } from './FranjaDemo';

const ALTO_ENCABEZADO = 60;
const ETIQUETA_ROL: Record<string, string> = {
  admin: 'Administración',
  coordinacion_carrera: 'Coordinación de carrera',
  coordinacion_materia: 'Coordinación de materia',
  tutor: 'Tutoría',
  lectura: 'Solo lectura',
};

/** Anuncia por la región `aria-live` la cantidad de comisiones al cambiar los filtros. */
function AnuncioDeConteo({ cantidad, listo }: { cantidad: number; listo: boolean }) {
  const anunciar = useAnunciar();
  useEffect(() => {
    if (listo) anunciar(`Mostrando ${String(cantidad)} ${cantidad === 1 ? 'comisión' : 'comisiones'}`);
  }, [cantidad, listo, anunciar]);
  return null;
}

function Contenido({ vistas }: { vistas: readonly VistaRegistrada[] }) {
  const { pathname } = useLocation();
  const vistaActual = vistas.find((v) => v.ruta === pathname)?.id ?? 'general';
  const { filtros, chipsFiltros, chipsSeleccion, quitar, limpiarFiltros, limpiarSeleccion } = useChips(vistaActual);
  const { perfil, alcances } = useSesion();
  const frescura = useFrescura(filtros);
  const sinAlcance = perfil.rol !== 'admin' && alcances.length === 0;

  return (
    <Stack gap="sm">
      <AnuncioDeConteo cantidad={filtros.comisionIds.size} listo={filtros.listo} />
      {frescura.listo && (
        <Group justify="flex-end">
          <ChipFrescura
            ultimoCorte={frescura.ultimoCorte}
            desactualizadas={frescura.desactualizadas.map((d) => ({ nombre: d.nombre, ultimoCorte: d.ultimoCorte }))}
            umbralDias={frescura.umbralDias}
          />
        </Group>
      )}
      <FiltrosGlobales />
      <FiltrosActivos
        filtros={chipsFiltros}
        selecciones={chipsSeleccion}
        {...(filtros.listo ? { conteo: { cantidad: filtros.comisionIds.size, etiqueta: 'comisiones' } } : {})}
        alQuitar={quitar}
        alLimpiarSeleccion={limpiarSeleccion}
        alLimpiarFiltros={limpiarFiltros}
      />
      {sinAlcance ? (
        <EstadoVacio titulo="No tenés comisiones asignadas todavía" descripcion="Pedile a la coordinación que te asigne tu alcance." />
      ) : (
        <PanelSeguro>
          <Suspense fallback={<Cargando etiqueta="Cargando la vista" />}>
            <Outlet />
          </Suspense>
        </PanelSeguro>
      )}
    </Stack>
  );
}

/**
 * Armazón de la aplicación: barra lateral colapsable (cajón en móvil), encabezado con chip de frescura,
 * selector de tema y menú de usuario, y el área de contenido con los filtros globales. Las entradas de
 * menú salen del registro de vistas (filtradas por rol y ordenadas por `orden`).
 */
export function Layout({ vistas }: { vistas: readonly VistaRegistrada[] }) {
  const [abiertoMovil, { toggle: alternarMovil, close: cerrarMovil }] = useDisclosure(false);
  const [abiertoEscritorio, { toggle: alternarEscritorio }] = useDisclosure(true);
  const { perfil, usuario, cerrarSesion } = useSesion();
  const cliente = useCliente();
  const { pathname, search } = useLocation();
  const demo = cliente.modo === 'demo';
  const altoEncabezado = ALTO_ENCABEZADO + (demo ? ALTO_FRANJA_DEMO : 0);
  const visibles = vistas.filter((v) => puedeVerVista(v, perfil.rol) && rutaDeMenu(v) !== null);

  // Los enlaces del menú conservan los filtros globales y descartan las selecciones `x.*`.
  const sufijo = sinSelecciones(search);

  return (
    <ProveedorAnuncios>
      <SaltarAlContenido />
      <AppShell
        header={{ height: altoEncabezado }}
        navbar={{
          width: 240,
          breakpoint: 'sm',
          collapsed: { mobile: !abiertoMovil, desktop: !abiertoEscritorio },
        }}
        padding="md"
      >
        <AppShell.Header>
          {demo && <FranjaDemo />}
          <Group h={ALTO_ENCABEZADO} px="md" justify="space-between" wrap="nowrap">
            <Group wrap="nowrap" gap="xs">
              <Burger opened={abiertoMovil} onClick={alternarMovil} hiddenFrom="sm" size="sm" aria-label="Abrir el menú" />
              <Burger
                opened={abiertoEscritorio}
                onClick={alternarEscritorio}
                visibleFrom="sm"
                size="sm"
                aria-label="Mostrar u ocultar la barra lateral"
              />
              <Title order={1} size="h4">
                Tablero de coordinación
              </Title>
              {!abiertoEscritorio &&
                visibles.map((v) =>
                  v.insignia === undefined ? null : (
                    <span key={v.id}>
                      <v.insignia />
                    </span>
                  ),
                )}
            </Group>
            <Group wrap="nowrap" gap="xs">
              <SelectorEsquema />
              <Menu position="bottom-end" withinPortal>
                <Menu.Target>
                  <ActionIcon variant="light" size="lg" aria-label={`Menú de usuario de ${perfil.nombre}`}>
                    {perfil.nombre.slice(0, 1).toUpperCase()}
                  </ActionIcon>
                </Menu.Target>
                <Menu.Dropdown>
                  <Menu.Label>{perfil.nombre}</Menu.Label>
                  <Menu.Label>{ETIQUETA_ROL[perfil.rol] ?? perfil.rol}</Menu.Label>
                  {usuario.email !== null && <Menu.Label>{usuario.email}</Menu.Label>}
                  {!demo && (
                    <Menu.Item
                      onClick={() => {
                        void cerrarSesion();
                      }}
                    >
                      Cerrar sesión
                    </Menu.Item>
                  )}
                </Menu.Dropdown>
              </Menu>
            </Group>
          </Group>
        </AppShell.Header>

        <AppShell.Navbar p="xs" aria-label="Navegación principal">
          <nav aria-label="Vistas">
            {visibles.map((v) => {
              const ruta = rutaDeMenu(v) ?? '/';
              const activa = pathname === ruta || (ruta !== '/' && pathname.startsWith(`${ruta}/`));
              return (
                <NavLink
                  key={v.id}
                  component={Link}
                  to={`${ruta}${sufijo}`}
                  label={v.titulo}
                  leftSection={v.icono}
                  rightSection={v.insignia === undefined ? undefined : <v.insignia />}
                  active={activa}
                  aria-current={activa ? 'page' : undefined}
                  onClick={cerrarMovil}
                />
              );
            })}
          </nav>
        </AppShell.Navbar>

        <AppShell.Main id={ID_CONTENIDO_PRINCIPAL} tabIndex={-1} style={{ outline: 'none' }}>
          <Contenido vistas={vistas} />
        </AppShell.Main>
      </AppShell>
    </ProveedorAnuncios>
  );
}
