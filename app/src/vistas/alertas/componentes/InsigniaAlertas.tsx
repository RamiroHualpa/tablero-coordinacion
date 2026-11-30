import { Badge } from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';

import { clavesConsulta, useAlertasAbiertas, useCatalogo } from '../../../datos/consultas';
import { rutaDeBandeja } from '../datos/parametros';
import { cuentaDeAlertas, etiquetaDeInsignia } from '../datos/visita';
import { AvisoNuevas } from './AvisoNuevas';

/** Cada cuánto se vuelve a leer el conteo mientras la pestaña está abierta. */
export const INTERVALO_DE_ACTUALIZACION_MS = 5 * 60 * 1000;

const VACIO: ReadonlySet<string> = new Set();

/**
 * Insignia del menú: alertas abiertas y en revisión de todo el alcance (los filtros globales no la afectan),
 * con énfasis en las críticas. Comparte la consulta con el Panorama y se actualiza al volver el foco a la
 * pestaña y cada 5 minutos. Con cero alertas no dibuja nada.
 */
export function InsigniaAlertas() {
  const catalogo = useCatalogo();
  const navegar = useNavigate();
  const consultas = useQueryClient();
  const datos = catalogo.data;
  const filtros = useMemo(
    () =>
      datos === undefined
        ? { comisionIds: VACIO, dictadoIds: VACIO, carreraIds: VACIO }
        : {
            comisionIds: new Set(datos.comisiones.map((c) => c.id)),
            dictadoIds: new Set(datos.dictados.map((d) => d.id)),
            carreraIds: new Set(datos.carreras.map((c) => c.id)),
          },
    [datos],
  );
  const alertas = useAlertasAbiertas(filtros);

  useEffect(() => {
    const refrescar = (): void => {
      void consultas.invalidateQueries({ queryKey: clavesConsulta.alertas() });
    };
    const alVolver = (): void => {
      if (document.visibilityState === 'visible') refrescar();
    };
    document.addEventListener('visibilitychange', alVolver);
    window.addEventListener('focus', refrescar);
    const temporizador = setInterval(refrescar, INTERVALO_DE_ACTUALIZACION_MS);
    return () => {
      document.removeEventListener('visibilitychange', alVolver);
      window.removeEventListener('focus', refrescar);
      clearInterval(temporizador);
    };
  }, [consultas]);

  const vivas = alertas.data;
  const cuenta = cuentaDeAlertas(vivas ?? []);
  return (
    <>
      <AvisoNuevas vivas={vivas} catalogo={datos} />
      {cuenta.total > 0 && (
        <Badge
          role="img"
          aria-label={etiquetaDeInsignia(cuenta)}
          color={cuenta.criticas > 0 ? 'red' : 'gray'}
          variant={cuenta.criticas > 0 ? 'filled' : 'light'}
          size="sm"
          onClick={
            cuenta.criticas > 0
              ? (e) => {
                  // Dentro del enlace del menú: va a la bandeja ya filtrada por críticas, no a la bandeja sola.
                  e.preventDefault();
                  e.stopPropagation();
                  void navegar(rutaDeBandeja({ nivel: 'critica' }));
                }
              : undefined
          }
          style={cuenta.criticas > 0 ? { cursor: 'pointer' } : undefined}
        >
          {cuenta.criticas > 0 && <span aria-hidden="true">■ </span>}
          {String(cuenta.total)}
        </Badge>
      )}
    </>
  );
}
