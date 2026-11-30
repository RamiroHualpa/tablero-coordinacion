import { DndContext, KeyboardSensor, PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import type { DragEndEvent } from '@dnd-kit/core';
import { ActionIcon, Badge, Button, Group, Menu, NativeSelect, Paper, Stack, Text } from '@mantine/core';
import type { ReactNode } from 'react';

import { campoDe, dimensionesDe, medidasDe } from '../fuentes/campos';
import type { CampoDeFuente } from '../fuentes/tipos';
import { ETIQUETA_BASE, ETIQUETA_TIPO_MEDIDA, LIMITE_COLUMNAS, LIMITE_FILAS, LIMITE_MEDIDAS, TIPOS_DE_MEDIDA, medidaAplicable } from '../pivot/config';
import type { BasePorcentaje, ConfigPivot, MedidaConfig, TipoMedida } from '../pivot/config';
import {
  ETIQUETA_ZONA,
  agregarMedida,
  cambiarMedida,
  colocarCampo,
  moverCampo,
  quitarCampo,
  quitarMedida,
  reordenarCampo,
  zonasPermitidas,
} from '../pivot/operaciones';
import type { ResultadoOperacion, ZonaDeCampo } from '../pivot/operaciones';

export interface PropsZonasDeCampos {
  config: ConfigPivot;
  alCambiar: (config: ConfigPivot) => void;
  /** Mensaje de un límite o de una opción que no se pudo aplicar (`null` lo borra). */
  alAvisar: (aviso: string | null) => void;
}

const ORDEN_DE_ZONA: readonly ZonaDeCampo[] = ['filas', 'columnas', 'medidas', 'filtros'];

/** Zonas en las que está un campo, en orden de prioridad (la primera es de la que «se mueve»). */
function zonasDe(config: ConfigPivot, campoId: string): ZonaDeCampo[] {
  return ORDEN_DE_ZONA.filter((z) => {
    if (z === 'filas') return config.filas.includes(campoId);
    if (z === 'columnas') return config.columnas.includes(campoId);
    if (z === 'medidas') return config.medidas.some((m) => m.campo === campoId);
    return config.filtros.some((f) => f.campo === campoId);
  });
}

function CampoDeLista({ campo, config, alMover, alQuitar }: { campo: CampoDeFuente; config: ConfigPivot; alMover: (z: ZonaDeCampo) => void; alQuitar: (z: ZonaDeCampo) => void }) {
  const ubicaciones = zonasDe(config, campo.id);
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: `campo:${campo.id}`, data: { campo: campo.id } });
  const permitidas = zonasPermitidas(config.fuente, campo.id);
  return (
    <Group
      ref={setNodeRef}
      gap="xs"
      wrap="nowrap"
      justify="space-between"
      style={{ transform: transform === null ? undefined : `translate3d(${String(transform.x)}px, ${String(transform.y)}px, 0)`, opacity: isDragging ? 0.6 : 1 }}
      data-campo={campo.id}
    >
      <Group gap={6} wrap="nowrap" style={{ minWidth: 0 }}>
        <span
          {...attributes}
          {...listeners}
          aria-label={`Arrastrar ${campo.etiqueta}`}
          style={{ cursor: 'grab', padding: '0 4px', touchAction: 'none', userSelect: 'none' }}
        >
          ⠿
        </span>
        <Text size="sm" truncate title={campo.descripcion}>
          {campo.etiqueta}
        </Text>
        {ubicaciones.map((z) => (
          <Badge key={z} size="xs" variant="light">
            {ETIQUETA_ZONA[z]}
          </Badge>
        ))}
      </Group>
      <Menu position="bottom-end" withinPortal>
        <Menu.Target>
          <ActionIcon variant="subtle" size="sm" aria-label={`Mover ${campo.etiqueta}`}>
            ⋯
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          {(['filas', 'columnas', 'filtros', 'medidas'] as const).map((z) => {
            const permitida = permitidas.includes(z);
            if (!permitida && z === 'medidas') {
              return (
                <Menu.Item key={z} disabled>
                  Mover a medidas
                  <Text size="xs" c="dimmed">
                    Las dimensiones se cuentan, no se miden
                  </Text>
                </Menu.Item>
              );
            }
            if (!permitida) {
              return (
                <Menu.Item key={z} disabled>
                  {`Mover a ${z}`}
                  <Text size="xs" c="dimmed">
                    Es una medida numérica
                  </Text>
                </Menu.Item>
              );
            }
            return (
              <Menu.Item
                key={z}
                onClick={() => {
                  alMover(z);
                }}
              >
                {`Mover a ${z}`}
              </Menu.Item>
            );
          })}
          {ubicaciones.length > 0 && <Menu.Divider />}
          {ubicaciones.map((z) => (
            <Menu.Item
              key={`q-${z}`}
              color="red"
              onClick={() => {
                alQuitar(z);
              }}
            >
              {`Quitar de ${z}`}
            </Menu.Item>
          ))}
        </Menu.Dropdown>
      </Menu>
    </Group>
  );
}

function Zona({ id, titulo, ayuda, vacio, children }: { id: ZonaDeCampo; titulo: string; ayuda: string; vacio: boolean; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: `zona:${id}` });
  return (
    <Paper ref={setNodeRef} withBorder p="xs" role="group" aria-label={titulo} style={{ outline: isOver ? '2px solid var(--mantine-primary-color-filled)' : undefined }}>
      <Stack gap={6}>
        <Group justify="space-between">
          <Text size="sm" fw={600}>
            {titulo}
          </Text>
          <Text size="xs" c="dimmed">
            {ayuda}
          </Text>
        </Group>
        {vacio ? (
          <Text size="xs" c="dimmed">
            Arrastrá un campo hasta acá o usá el menú «Mover a {id}» de cada campo.
          </Text>
        ) : (
          children
        )}
      </Stack>
    </Paper>
  );
}

function CampoEnZona({
  etiqueta,
  zona,
  puedeSubir,
  puedeBajar,
  alReordenar,
  alQuitar,
}: {
  etiqueta: string;
  zona: 'filas' | 'columnas' | 'filtros';
  puedeSubir?: boolean;
  puedeBajar?: boolean;
  alReordenar?: (delta: -1 | 1) => void;
  alQuitar: () => void;
}) {
  return (
    <Group justify="space-between" gap="xs" wrap="nowrap">
      <Text size="sm" truncate>
        {etiqueta}
      </Text>
      <Group gap={2} wrap="nowrap">
        {alReordenar !== undefined && (
          <>
            <ActionIcon
              variant="subtle"
              size="sm"
              disabled={puedeSubir !== true}
              aria-label={`Subir ${etiqueta} en ${zona}`}
              onClick={() => {
                alReordenar(-1);
              }}
            >
              ↑
            </ActionIcon>
            <ActionIcon
              variant="subtle"
              size="sm"
              disabled={puedeBajar !== true}
              aria-label={`Bajar ${etiqueta} en ${zona}`}
              onClick={() => {
                alReordenar(1);
              }}
            >
              ↓
            </ActionIcon>
          </>
        )}
        <ActionIcon variant="subtle" size="sm" color="red" aria-label={`Quitar ${etiqueta} de ${zona}`} onClick={alQuitar}>
          ×
        </ActionIcon>
      </Group>
    </Group>
  );
}

function EditorDeMedida({ indice, medida, config, alCambiar, alAvisar }: { indice: number; medida: MedidaConfig; config: ConfigPivot; alCambiar: (c: ConfigPivot) => void; alAvisar: (a: string | null) => void }) {
  const numericos = medidasDe(config.fuente);
  const necesitaCampo = !['conteo', 'distintos', 'porcentaje'].includes(medida.tipo);
  const n = String(indice + 1);
  const aplicar = (r: ResultadoOperacion): void => {
    alAvisar(r.aviso);
    alCambiar(r.config);
  };
  return (
    <Group gap={6} wrap="wrap" align="flex-end">
      <NativeSelect
        size="xs"
        aria-label={`Tipo de la medida ${n}`}
        data={TIPOS_DE_MEDIDA.map((t) => ({
          value: t,
          label: ETIQUETA_TIPO_MEDIDA[t],
          disabled: !medidaAplicable(t, config.fuente, t === 'conteo' || t === 'porcentaje' || t === 'distintos' ? undefined : (medida.campo ?? numericos[0]?.id)).ok,
        }))}
        value={medida.tipo}
        onChange={(e) => {
          const tipo = e.currentTarget.value as TipoMedida;
          const campo = tipo === 'conteo' || tipo === 'distintos' || tipo === 'porcentaje' ? undefined : (medida.campo ?? numericos[0]?.id);
          aplicar(cambiarMedida(config, indice, { tipo, ...(campo === undefined ? {} : { campo }), ...(tipo === 'porcentaje' ? { base: medida.base ?? 'fila' } : {}) }));
        }}
      />
      {necesitaCampo && (
        <NativeSelect
          size="xs"
          aria-label={`Campo de la medida ${n}`}
          data={numericos.map((c) => ({ value: c.id, label: c.etiqueta }))}
          value={medida.campo ?? ''}
          onChange={(e) => {
            aplicar(cambiarMedida(config, indice, { tipo: medida.tipo, campo: e.currentTarget.value }));
          }}
        />
      )}
      {medida.tipo === 'porcentaje' && (
        <NativeSelect
          size="xs"
          aria-label={`Base del porcentaje ${n}`}
          data={(['fila', 'columna', 'general'] as const).map((b) => ({ value: b, label: ETIQUETA_BASE[b] }))}
          value={medida.base ?? 'fila'}
          onChange={(e) => {
            aplicar(cambiarMedida(config, indice, { tipo: 'porcentaje', base: e.currentTarget.value as BasePorcentaje }));
          }}
        />
      )}
      <ActionIcon
        variant="subtle"
        size="sm"
        color="red"
        aria-label={`Quitar la medida ${n}`}
        disabled={config.medidas.length === 1 && medida.tipo === 'conteo'}
        onClick={() => {
          alCambiar(quitarMedida(config, indice));
          alAvisar(null);
        }}
      >
        ×
      </ActionIcon>
    </Group>
  );
}

/**
 * Lista de campos de la fuente y las cuatro zonas (filas, columnas, medidas y filtros). Los campos se
 * arrastran con puntero o teclado (`@dnd-kit/core`) o se mueven con el menú «Mover a…» de cada campo, que no
 * depende de gestos.
 */
export function ZonasDeCampos({ config, alCambiar, alAvisar }: PropsZonasDeCampos) {
  const sensores = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor));
  const etiquetaDe = (id: string): string => campoDe(config.fuente, id)?.etiqueta ?? id;

  const aplicar = (r: ResultadoOperacion): void => {
    alAvisar(r.aviso);
    if (r.config !== config) alCambiar(r.config);
  };
  const mover = (campoId: string, hasta: ZonaDeCampo): void => {
    const origen = zonasDe(config, campoId)[0];
    if (origen === undefined) aplicar(colocarCampo(config, campoId, hasta));
    else if (origen === hasta) alAvisar(null);
    else aplicar(moverCampo(config, campoId, origen, hasta));
  };
  const alSoltar = (e: DragEndEvent): void => {
    const campo = (e.active.data.current as { campo?: string } | undefined)?.campo;
    const destino = e.over === null ? '' : String(e.over.id);
    if (campo === undefined || !destino.startsWith('zona:')) return;
    mover(campo, destino.slice(5) as ZonaDeCampo);
  };

  const dimensiones = dimensionesDe(config.fuente);
  const medidas = medidasDe(config.fuente);
  const lista = (campos: readonly CampoDeFuente[], titulo: string) => (
    <Stack gap={4} role="group" aria-label={titulo}>
      <Text size="xs" fw={700} c="dimmed" tt="uppercase">
        {titulo}
      </Text>
      {campos.map((c) => (
        <CampoDeLista
          key={c.id}
          campo={c}
          config={config}
          alMover={(z) => {
            mover(c.id, z);
          }}
          alQuitar={(z) => {
            alAvisar(null);
            alCambiar(quitarCampo(config, c.id, z));
          }}
        />
      ))}
    </Stack>
  );

  return (
    <DndContext sensors={sensores} onDragEnd={alSoltar}>
      <Stack gap="sm">
        <Stack gap="xs">
          <Zona id="filas" titulo="Filas" ayuda={`hasta ${String(LIMITE_FILAS)}`} vacio={config.filas.length === 0}>
            {config.filas.map((id, i) => (
              <CampoEnZona
                key={id}
                etiqueta={etiquetaDe(id)}
                zona="filas"
                puedeSubir={i > 0}
                puedeBajar={i < config.filas.length - 1}
                alReordenar={(d) => {
                  alCambiar(reordenarCampo(config, id, 'filas', d));
                }}
                alQuitar={() => {
                  alAvisar(null);
                  alCambiar(quitarCampo(config, id, 'filas'));
                }}
              />
            ))}
          </Zona>
          <Zona id="columnas" titulo="Columnas" ayuda={`hasta ${String(LIMITE_COLUMNAS)}`} vacio={config.columnas.length === 0}>
            {config.columnas.map((id, i) => (
              <CampoEnZona
                key={id}
                etiqueta={etiquetaDe(id)}
                zona="columnas"
                puedeSubir={i > 0}
                puedeBajar={i < config.columnas.length - 1}
                alReordenar={(d) => {
                  alCambiar(reordenarCampo(config, id, 'columnas', d));
                }}
                alQuitar={() => {
                  alAvisar(null);
                  alCambiar(quitarCampo(config, id, 'columnas'));
                }}
              />
            ))}
          </Zona>
          <Zona id="medidas" titulo="Medidas" ayuda={`hasta ${String(LIMITE_MEDIDAS)}`} vacio={false}>
            {config.medidas.map((m, i) => (
              <EditorDeMedida key={`${String(i)}-${m.tipo}-${m.campo ?? ''}-${m.base ?? ''}`} indice={i} medida={m} config={config} alCambiar={alCambiar} alAvisar={alAvisar} />
            ))}
            <Menu position="bottom-start" withinPortal>
              <Menu.Target>
                <Button size="compact-xs" variant="light" style={{ alignSelf: 'flex-start' }}>
                  Agregar medida
                </Button>
              </Menu.Target>
              <Menu.Dropdown>
                {TIPOS_DE_MEDIDA.map((t) => {
                  const campo = t === 'conteo' || t === 'porcentaje' || t === 'distintos' ? undefined : medidasDe(config.fuente)[0]?.id;
                  const ok = medidaAplicable(t, config.fuente, campo);
                  return (
                    <Menu.Item
                      key={t}
                      disabled={!ok.ok}
                      onClick={() => {
                        aplicar(agregarMedida(config, { tipo: t, ...(campo === undefined ? {} : { campo }), ...(t === 'porcentaje' ? { base: 'fila' as const } : {}) }));
                      }}
                    >
                      {ETIQUETA_TIPO_MEDIDA[t]}
                      {!ok.ok && ok.motivo !== undefined && (
                        <Text size="xs" c="dimmed">
                          {ok.motivo}
                        </Text>
                      )}
                    </Menu.Item>
                  );
                })}
              </Menu.Dropdown>
            </Menu>
          </Zona>
          <Zona id="filtros" titulo="Filtros" ayuda="se editan abajo" vacio={config.filtros.length === 0}>
            {config.filtros.map((f) => (
              <CampoEnZona
                key={f.campo}
                etiqueta={etiquetaDe(f.campo)}
                zona="filtros"
                alQuitar={() => {
                  alAvisar(null);
                  alCambiar(quitarCampo(config, f.campo, 'filtros'));
                }}
              />
            ))}
          </Zona>
        </Stack>
        <Paper withBorder p="xs">
          <Stack gap="sm">
            {lista(dimensiones, 'Dimensiones')}
            {lista(medidas, 'Medidas numéricas')}
          </Stack>
        </Paper>
      </Stack>
    </DndContext>
  );
}
