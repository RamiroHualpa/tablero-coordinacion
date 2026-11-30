import { Alert, Anchor, CloseButton, Group, Portal, Text } from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';

import { clavesConsulta } from '../../../datos/consultas';
import type { Catalogo } from '../../../datos/consultas/catalogo';
import { useEntorno } from '../../../datos/entorno';
import { useSesion } from '../../../nucleo/sesion/contexto';
import { nombreDeAmbito } from '../contexto/ambitos';
import { tituloDeTipo } from '../contexto/tipos';
import { rutaDeBandeja } from '../datos/parametros';
import type { AlertaGestion } from '../datos/tipos';
import { almacenLocal, AUSENCIA_PARA_AVISAR_MS, claveDeVisita, evaluarAviso, guardarVisita, leerVisita } from '../datos/visita';
import type { AvisoNuevas as DatosAviso } from '../datos/visita';

// La insignia se dibuja dos veces con la barra lateral colapsada (menú y encabezado): solo la primera
// instancia montada muestra el aviso, para no duplicarlo.
const montadas: symbol[] = [];
const oyentes = new Set<() => void>();
const avisar = (): void => {
  oyentes.forEach((cb) => {
    cb();
  });
};

function useEsPrimera(): boolean {
  const [yo] = useState(() => Symbol('aviso'));
  useEffect(() => {
    montadas.push(yo);
    avisar();
    return () => {
      montadas.splice(montadas.indexOf(yo), 1);
      avisar();
    };
  }, [yo]);
  const primera = useSyncExternalStore(
    (cb) => {
      oyentes.add(cb);
      return () => oyentes.delete(cb);
    },
    () => montadas[0],
  );
  return primera === yo;
}

function texto(aviso: DatosAviso, catalogo: Catalogo | undefined): string {
  const cuantas = `${String(aviso.cantidad)} ${aviso.cantidad === 1 ? 'alerta nueva' : 'alertas nuevas'} desde tu última visita`;
  if (aviso.critica === null) return `${cuantas}.`;
  const donde = catalogo === undefined ? '' : ` en ${nombreDeAmbito(aviso.critica.ambito, aviso.critica.ambito_id, catalogo)}`;
  return `${cuantas}. La crítica más reciente es de ${tituloDeTipo(aviso.critica.tipo)}${donde}.`;
}

/**
 * Aviso discreto «N alertas nuevas desde tu última visita». Se evalúa al ingresar y al volver a la pestaña
 * tras más de una hora; la primera vez en un navegador solo registra la visita. Sin almacenamiento, no se muestra.
 */
export function AvisoNuevas({ vivas, catalogo }: { vivas: readonly AlertaGestion[] | undefined; catalogo: Catalogo | undefined }) {
  const { usuario } = useSesion();
  const { ahora, prefijo } = useEntorno();
  const consultas = useQueryClient();
  const esPrimera = useEsPrimera();
  const [aviso, setAviso] = useState<DatosAviso | null>(null);
  const clave = claveDeVisita(prefijo, usuario.id);
  const inicial = useRef(false);
  const pendiente = useRef(false);

  // Primera evaluación, cuando llegan las alertas.
  useEffect(() => {
    if (!esPrimera || vivas === undefined || inicial.current) return;
    inicial.current = true;
    const almacen = almacenLocal();
    setAviso(evaluarAviso(leerVisita(almacen, clave), vivas));
    guardarVisita(almacen, clave, ahora());
  }, [esPrimera, vivas, clave, ahora]);

  // Al volver tras más de una hora se recargan las alertas y se evalúa con lo recién leído.
  useEffect(() => {
    if (!esPrimera) return;
    const alCambiar = (): void => {
      const almacen = almacenLocal();
      if (document.visibilityState === 'hidden') {
        guardarVisita(almacen, clave, ahora());
        return;
      }
      const ultima = leerVisita(almacen, clave);
      if (ultima !== null && ahora().getTime() - new Date(ultima).getTime() > AUSENCIA_PARA_AVISAR_MS) {
        pendiente.current = true;
        void consultas.invalidateQueries({ queryKey: clavesConsulta.alertas() });
      }
    };
    document.addEventListener('visibilitychange', alCambiar);
    return () => {
      document.removeEventListener('visibilitychange', alCambiar);
    };
  }, [esPrimera, clave, ahora, consultas]);

  useEffect(() => {
    if (!pendiente.current || vivas === undefined) return;
    pendiente.current = false;
    const almacen = almacenLocal();
    setAviso(evaluarAviso(leerVisita(almacen, clave), vivas));
    guardarVisita(almacen, clave, ahora());
  }, [vivas, clave, ahora]);

  if (!esPrimera || aviso === null) return null;
  return (
    <Portal>
      <div
        style={{ position: 'fixed', right: 16, bottom: 16, zIndex: 400, maxWidth: 'min(24rem, calc(100vw - 32px))' }}
        onClick={(e) => {
          // El portal sigue dentro del enlace del menú para React: que sus clics no lo activen.
          e.stopPropagation();
        }}
      >
        <Alert color="blue" role="status" title="Alertas nuevas">
          <Group justify="space-between" align="flex-start" wrap="nowrap" gap="xs">
            <Text size="sm">
              {texto(aviso, catalogo)}{' '}
              <Anchor component={Link} to={rutaDeBandeja({ desde: aviso.desde })} size="sm">
                Ver en la bandeja
              </Anchor>
            </Text>
            <CloseButton
              aria-label="Cerrar el aviso"
              onClick={() => {
                setAviso(null);
              }}
            />
          </Group>
        </Alert>
      </div>
    </Portal>
  );
}
