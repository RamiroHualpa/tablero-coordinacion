import { Alert, Badge, Button, Group, Modal, Paper, Stack, Switch, Tabs, Text, TextInput } from '@mantine/core';
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import type { VistaGuardada } from '../../../datos/tipos';
import { Cargando, EstadoError, EstadoVacio, ModalConfirmar } from '../../../ui';
import { nombreDeCopia, separarVistas, useAdministrarVistas, useVistasGuardadas, vistaConNombre } from '../vistas-guardadas/consultas';

export interface PropsSelectorDeVistas {
  abierto: boolean;
  alCerrar: () => void;
  usuarioId: string;
  /** Vista que está abierta ahora (para marcarla). */
  vistaActualId: string | null;
  alAbrir: (id: string) => void;
}

function sinAcentos(texto: string): string {
  return texto.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();
}

function mensajeDe(e: unknown): string {
  return e instanceof Error ? e.message : 'No se pudo completar la operación.';
}

/**
 * «Mis vistas» y «Compartidas conmigo»: abrir, renombrar, compartir o dejar de compartir, duplicar y borrar
 * (con confirmación). Las vistas ajenas solo se abren o se duplican a las propias.
 */
export function SelectorDeVistas({ abierto, alCerrar, usuarioId, vistaActualId, alAbrir }: PropsSelectorDeVistas) {
  const lista = useVistasGuardadas();
  const administrar = useAdministrarVistas();
  const [buscar, setBuscar] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [editando, setEditando] = useState<{ id: string; nombre: string } | null>(null);
  const [aBorrar, setABorrar] = useState<VistaGuardada | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const todas = lista.data;
  const { propias, compartidas } = useMemo(() => separarVistas(todas ?? [], usuarioId), [todas, usuarioId]);
  const filtrar = (vistas: readonly VistaGuardada[]): VistaGuardada[] => {
    const aguja = sinAcentos(buscar.trim());
    return aguja === '' ? [...vistas] : vistas.filter((v) => sinAcentos(v.nombre).includes(aguja));
  };

  async function ejecutar(operacion: () => Promise<unknown>): Promise<void> {
    setOcupado(true);
    setError(null);
    try {
      await operacion();
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setOcupado(false);
    }
  }

  const fila = (vista: VistaGuardada, propia: boolean): ReactNode => {
    const enEdicion = editando?.id === vista.id;
    return (
      <Paper key={vista.id} withBorder p="xs" component="li" style={{ listStyle: 'none' }}>
        <Group justify="space-between" wrap="wrap" gap="xs">
          {enEdicion ? (
            <Group gap="xs" align="flex-end">
              <TextInput
                label="Nuevo nombre"
                size="xs"
                value={editando.nombre}
                onChange={(e) => {
                  setEditando({ id: vista.id, nombre: e.currentTarget.value });
                }}
              />
              <Button
                size="xs"
                disabled={editando.nombre.trim() === '' || ocupado}
                onClick={() => {
                  const repetida = vistaConNombre(todas ?? [], usuarioId, editando.nombre, vista.id);
                  if (repetida !== undefined) {
                    setError(`Ya tenés una vista llamada «${repetida.nombre}».`);
                    return;
                  }
                  void ejecutar(async () => {
                    await administrar.renombrar(vista.id, editando.nombre);
                    setEditando(null);
                  });
                }}
              >
                Guardar nombre
              </Button>
              <Button
                size="xs"
                variant="default"
                onClick={() => {
                  setEditando(null);
                }}
              >
                Cancelar
              </Button>
            </Group>
          ) : (
            <Group gap="xs">
              <Button
                variant="subtle"
                size="compact-sm"
                aria-label={`Abrir ${vista.nombre}`}
                aria-current={vista.id === vistaActualId ? 'true' : undefined}
                onClick={() => {
                  alAbrir(vista.id);
                  alCerrar();
                }}
              >
                {vista.nombre}
              </Button>
              {vista.compartida && propia && (
                <Badge size="sm" variant="light" color="teal">
                  Compartida
                </Badge>
              )}
              {vista.id === vistaActualId && (
                <Badge size="sm" variant="outline">
                  Abierta
                </Badge>
              )}
            </Group>
          )}
          <Group gap="xs">
            {propia && (
              <Switch
                size="xs"
                label="Compartida"
                aria-label={`Compartir ${vista.nombre}`}
                checked={vista.compartida}
                disabled={ocupado}
                onChange={(e) => {
                  const compartida = e.currentTarget.checked;
                  void ejecutar(() => administrar.compartir(vista.id, compartida));
                }}
              />
            )}
            {propia && !enEdicion && (
              <Button
                size="compact-xs"
                variant="default"
                onClick={() => {
                  setEditando({ id: vista.id, nombre: vista.nombre });
                }}
              >
                {`Renombrar ${vista.nombre}`}
              </Button>
            )}
            <Button
              size="compact-xs"
              variant="default"
              disabled={ocupado}
              onClick={() => {
                void ejecutar(() => administrar.duplicar(vista, nombreDeCopia(todas ?? [], usuarioId, vista.nombre)));
              }}
            >
              {propia ? `Duplicar ${vista.nombre}` : `Duplicar a mis vistas: ${vista.nombre}`}
            </Button>
            {propia && (
              <Button
                size="compact-xs"
                color="red"
                variant="light"
                disabled={ocupado}
                onClick={() => {
                  setABorrar(vista);
                }}
              >
                {`Borrar ${vista.nombre}`}
              </Button>
            )}
          </Group>
        </Group>
      </Paper>
    );
  };

  const panel = (vistas: readonly VistaGuardada[], propia: boolean) => {
    const visibles = filtrar(vistas);
    if (visibles.length === 0) {
      return (
        <EstadoVacio
          titulo={buscar.trim() === '' ? (propia ? 'Todavía no guardaste vistas' : 'Nadie compartió vistas con vos') : 'Ninguna vista coincide con la búsqueda'}
          descripcion={propia ? 'Armá una tabla y usá «Guardar vista» para conservarla.' : 'Cuando alguien comparta una vista, la vas a ver acá.'}
        />
      );
    }
    return (
      <Stack gap="xs" component="ul" p={0} m={0}>
        {visibles.map((v) => fila(v, propia))}
      </Stack>
    );
  };

  return (
    <>
      <Modal opened={abierto} onClose={alCerrar} title="Vistas guardadas" size="xl">
        <Stack gap="sm">
          <TextInput label="Buscar por nombre" value={buscar} onChange={(e) => { setBuscar(e.currentTarget.value); }} />
          {error !== null && (
            <Alert color="red" role="alert" withCloseButton closeButtonLabel="Cerrar aviso" onClose={() => { setError(null); }}>
              {error}
            </Alert>
          )}
          {lista.isPending ? (
            <Cargando etiqueta="Cargando las vistas" />
          ) : lista.isError ? (
            <EstadoError error={lista.error} alReintentar={() => void lista.refetch()} />
          ) : (
            <Tabs defaultValue="propias" keepMounted={false}>
              <Tabs.List>
                <Tabs.Tab value="propias">{`Mis vistas (${String(propias.length)})`}</Tabs.Tab>
                <Tabs.Tab value="compartidas">{`Compartidas conmigo (${String(compartidas.length)})`}</Tabs.Tab>
              </Tabs.List>
              <Tabs.Panel value="propias" pt="sm">
                {panel(propias, true)}
              </Tabs.Panel>
              <Tabs.Panel value="compartidas" pt="sm">
                {panel(compartidas, false)}
              </Tabs.Panel>
            </Tabs>
          )}
          <Text size="xs" c="dimmed">
            Una vista compartida se calcula con los datos del alcance de quien la abre. Solo quien la creó puede modificarla o borrarla; las demás personas pueden duplicarla.
          </Text>
        </Stack>
      </Modal>
      <ModalConfirmar
        abierto={aBorrar !== null}
        titulo="Borrar vista"
        mensaje={
          aBorrar === null
            ? ''
            : `Se va a borrar «${aBorrar.nombre}».${aBorrar.compartida ? ' Está compartida: deja de estar disponible para todos y los enlaces que la usaban van a mostrar «Esta vista ya no existe». ' : ' '}No se puede deshacer.`
        }
        etiquetaConfirmar="Borrar"
        peligro
        alCancelar={() => {
          setABorrar(null);
        }}
        alConfirmar={() => {
          const vista = aBorrar;
          setABorrar(null);
          if (vista !== null) void ejecutar(() => administrar.borrar(vista.id));
        }}
      />
    </>
  );
}
