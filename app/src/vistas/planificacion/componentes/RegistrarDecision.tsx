import { Alert, Anchor, Button, Group, Modal, Radio, Select, Stack, Text, Textarea } from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { useCliente } from '../../../datos/cliente';
import { useAhora } from '../../../datos/entorno';
import { useEnlaceConFiltros } from '../../../filtros';
import { useSesion } from '../../../nucleo/sesion/contexto';
import { registrarEnBitacora, RUTA_BITACORA } from '../datos/bitacora';
import type { DatosResumen } from './resumen';
import { resumenDeDecision } from './resumen';
import { fechaLarga } from './formato';

export interface PropsRegistrarDecision {
  dictadoId: string;
  carreraId: string | null;
  datos: Omit<DatosResumen, 'elegida'>;
}

/**
 * «Registrar decisión»: inserta en `bitacora` el texto elegido con el resumen automático del escenario. Solo
 * para quienes tienen `gestion_escribir`; la seguridad real la da RLS.
 */
export function RegistrarDecision({ dictadoId, carreraId, datos }: PropsRegistrarDecision) {
  const { puede, usuario, perfil, alcances } = useSesion();
  const cliente = useCliente();
  const consultas = useQueryClient();
  const ahora = useAhora();
  const enlace = useEnlaceConFiltros();
  const [abierto, setAbierto] = useState(false);
  const [elegida, setElegida] = useState(datos.fechas[0]?.fecha ?? '');
  const [texto, setTexto] = useState('');
  const [ambito, setAmbito] = useState<'dictado' | 'carrera'>('dictado');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [registrada, setRegistrada] = useState(false);

  if (!puede('gestion_escribir')) return null;

  const puedeCarrera = carreraId !== null && (perfil.rol === 'admin' || alcances.some((a) => a.tipo === 'carrera' && a.ref_id === carreraId));
  const fechaElegida = datos.fechas.some((f) => f.fecha === elegida) ? elegida : (datos.fechas[0]?.fecha ?? '');
  const resumen = resumenDeDecision({ ...datos, elegida: fechaElegida });
  const completo = `${texto.trim()}\n\n${resumen}`;

  async function registrar() {
    setGuardando(true);
    setError(null);
    const ambitoId = ambito === 'carrera' && carreraId !== null ? carreraId : dictadoId;
    const resultado = await registrarEnBitacora(cliente, consultas, { ambito, ambitoId, texto: completo, autorId: usuario.id, ahora });
    setGuardando(false);
    if (resultado !== null) {
      setError(resultado);
      return;
    }
    setRegistrada(true);
    setAbierto(false);
    setTexto('');
  }

  return (
    <Stack gap="xs">
      <Group>
        <Button
          variant="default"
          onClick={() => {
            setRegistrada(false);
            setAbierto(true);
          }}
        >
          Registrar decisión
        </Button>
      </Group>
      {registrada && (
        <Alert color="green" role="status" title="Decisión registrada">
          Quedó en la bitácora del {ambito === 'carrera' ? 'carrera' : 'dictado'}.{' '}
          <Anchor component={Link} to={enlace(RUTA_BITACORA)}>
            Ver la bitácora
          </Anchor>
        </Alert>
      )}
      <Modal
        opened={abierto}
        onClose={() => {
          setAbierto(false);
        }}
        title="Registrar la decisión en la bitácora"
        size="lg"
      >
        <Stack gap="sm">
          {datos.fechas.length > 1 && (
            <Radio.Group label="Fecha elegida" value={fechaElegida} onChange={setElegida}>
              <Stack gap={4} mt={6}>
                {datos.fechas.map((f) => (
                  <Radio key={f.fecha} value={f.fecha} label={fechaLarga(f.fecha)} />
                ))}
              </Stack>
            </Radio.Group>
          )}
          <Textarea
            label="Decisión"
            description="Escribí qué se decidió; el resumen del escenario se agrega solo."
            required
            rows={3}
            value={texto}
            onChange={(e) => {
              setTexto(e.currentTarget.value);
            }}
          />
          {puedeCarrera && (
            <Select
              label="Ámbito"
              data={[
                { value: 'dictado', label: 'Este dictado' },
                { value: 'carrera', label: 'Toda la carrera' },
              ]}
              value={ambito}
              allowDeselect={false}
              onChange={(v) => {
                setAmbito(v === 'carrera' ? 'carrera' : 'dictado');
              }}
            />
          )}
          <div>
            <Text size="sm" fw={500}>
              Resumen que se guarda
            </Text>
            <Text size="sm" c="dimmed" style={{ whiteSpace: 'pre-wrap' }}>
              {resumen}
            </Text>
          </div>
          {error !== null && (
            <Alert color="red" role="alert">
              {error}
            </Alert>
          )}
          <Group justify="flex-end">
            <Button
              variant="default"
              onClick={() => {
                setAbierto(false);
              }}
            >
              Cancelar
            </Button>
            <Button
              disabled={texto.trim() === ''}
              loading={guardando}
              onClick={() => {
                void registrar();
              }}
            >
              Registrar
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
