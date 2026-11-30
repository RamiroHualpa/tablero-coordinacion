import { Alert, Button, Checkbox, Group, Modal, Stack, Switch, Text, TextInput } from '@mantine/core';
import { useState } from 'react';

import type { VistaGuardada } from '../../../datos/tipos';
import { PERIODO_ACTUAL } from '../pivot/config';
import type { ConfigPivot, GlobalesGuardados } from '../pivot/config';
import { nombreDeCopia, useAdministrarVistas, useVistasGuardadas, vistaConNombre } from '../vistas-guardadas/consultas';

export interface PropsDialogoGuardar {
  abierto: boolean;
  alCerrar: () => void;
  config: ConfigPivot;
  usuarioId: string;
  /** Vista abierta (o `null` si la tabla todavía no se guardó). */
  vista: VistaGuardada | null;
  /** Captura de los filtros globales y la selección actuales, con o sin periodo relativo. */
  capturarGlobales: (periodoRelativo: boolean) => GlobalesGuardados;
  /** `true` si el periodo del encabezado es el vigente (se puede guardar como relativo). */
  periodoEsVigente: boolean;
  alGuardada: (vista: VistaGuardada) => void;
}

function mensajeDe(e: unknown): string {
  return e instanceof Error ? e.message : 'No se pudo guardar la vista.';
}

/** Guardar la configuración actual como vista propia (nueva o reemplazando la abierta). */
export function DialogoGuardar({ abierto, alCerrar, config, usuarioId, vista, capturarGlobales, periodoEsVigente, alGuardada }: PropsDialogoGuardar) {
  const lista = useVistasGuardadas();
  const administrar = useAdministrarVistas();
  const propia = vista !== null && vista.usuario_id === usuarioId;
  const ajena = vista !== null && !propia;
  const [nombre, setNombre] = useState(propia ? vista.nombre : '');
  const [incluirGlobales, setIncluirGlobales] = useState(config.globales !== null);
  const [relativo, setRelativo] = useState(config.globales?.filtros.periodo.includes(PERIODO_ACTUAL) ?? periodoEsVigente);
  const [compartida, setCompartida] = useState(propia ? vista.compartida : false);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const todas = lista.data ?? [];

  const limpio = nombre.trim();
  const repetida = limpio === '' ? undefined : vistaConNombre(todas, usuarioId, limpio, propia ? vista.id : undefined);
  const definicion = (): ConfigPivot => ({ ...config, globales: incluirGlobales ? capturarGlobales(relativo && periodoEsVigente) : null });

  async function ejecutar(operacion: () => Promise<VistaGuardada>): Promise<void> {
    setOcupado(true);
    setError(null);
    try {
      alGuardada(await operacion());
      alCerrar();
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Modal opened={abierto} onClose={alCerrar} title="Guardar vista">
      <Stack gap="sm">
        {ajena && (
          <Alert color="blue" role="status">
            Esta vista es de otra persona: solo quien la creó puede modificarla. Podés duplicarla a tus vistas y editar tu copia.
          </Alert>
        )}
        <TextInput
          label="Nombre de la vista"
          value={nombre}
          disabled={ajena}
          data-autofocus
          onChange={(e) => {
            setNombre(e.currentTarget.value);
          }}
        />
        {repetida !== undefined && !ajena && (
          <Alert color="yellow" role="alert" title="Ya tenés una vista con ese nombre">
            <Group gap="xs">
              <Button
                size="xs"
                color="yellow"
                disabled={ocupado}
                onClick={() => {
                  void ejecutar(() => administrar.guardar(repetida.id, { definicion: definicion(), compartida }));
                }}
              >
                Reemplazarla
              </Button>
              <Text size="sm">o elegí otro nombre.</Text>
            </Group>
          </Alert>
        )}
        <Switch
          label="Incluir filtros globales"
          description="Si lo desmarcás, la vista no fija carrera, periodo ni materia y toma los filtros del encabezado al abrirse."
          checked={incluirGlobales}
          disabled={ajena}
          onChange={(e) => {
            setIncluirGlobales(e.currentTarget.checked);
          }}
        />
        {incluirGlobales && periodoEsVigente && (
          <Checkbox
            label="Usar siempre el periodo vigente"
            description="Al abrirla en otro periodo, muestra los datos del periodo que esté vigente ese día."
            checked={relativo}
            disabled={ajena}
            onChange={(e) => {
              setRelativo(e.currentTarget.checked);
            }}
          />
        )}
        <Switch
          label="Compartir con otras personas"
          description="Quienes tengan un perfil activo la van a ver en «Compartidas conmigo», con los datos de su propio alcance. Solo vos podés modificarla."
          checked={compartida}
          disabled={ajena}
          onChange={(e) => {
            setCompartida(e.currentTarget.checked);
          }}
        />
        {error !== null && (
          <Alert color="red" role="alert">
            {error}
          </Alert>
        )}
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={alCerrar}>
            Cancelar
          </Button>
          {ajena && (
            <Button
              loading={ocupado}
              onClick={() => {
                void ejecutar(() =>
                  administrar.crear({ nombre: nombreDeCopia(todas, usuarioId, vista.nombre), definicion: { ...config, globales: config.globales }, compartida: false }),
                );
              }}
            >
              Duplicar a mis vistas
            </Button>
          )}
          {!ajena && propia && (
            <Button
              variant="light"
              disabled={limpio === '' || repetida !== undefined}
              loading={ocupado}
              onClick={() => {
                void ejecutar(() => administrar.crear({ nombre: limpio, definicion: definicion(), compartida }));
              }}
            >
              Guardar como nueva
            </Button>
          )}
          {!ajena && (
            <Button
              disabled={limpio === '' || (!propia && repetida !== undefined)}
              loading={ocupado}
              onClick={() => {
                void ejecutar(() =>
                  propia
                    ? administrar.guardar(vista.id, { nombre: limpio, definicion: definicion(), compartida })
                    : administrar.crear({ nombre: limpio, definicion: definicion(), compartida }),
                );
              }}
            >
              {propia ? 'Guardar cambios' : 'Guardar'}
            </Button>
          )}
        </Group>
      </Stack>
    </Modal>
  );
}
