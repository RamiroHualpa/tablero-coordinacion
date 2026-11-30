/** Piezas de presentación compartidas por las vistas Comisión y Alumno. */

import { Alert, Anchor, Badge, Text } from '@mantine/core';
import { useContext } from 'react';
import { Link } from 'react-router-dom';

import { ContextoSesion } from '../../nucleo/sesion/contexto';
import { useEnlaceConFiltros } from '../../filtros';
import type { EtiquetaClasificacion } from '../../datos/clasificacion';
import type { ResultadoEvaluarCondiciones } from '../../datos/evaluarCondiciones';
import { TEXTO_ETIQUETA } from './datos/armarComision';
import type { CeldaEntrega } from './datos/armarComision';

const SIMBOLO_ETIQUETA: Record<EtiquetaClasificacion, string> = {
  activo: '✓',
  en_riesgo: '▲',
  inactivo: '■',
  baja: '–',
  sin_clasificar: '?',
  sin_dato_de_acceso: '?',
};

const COLOR_ETIQUETA: Record<EtiquetaClasificacion, string> = {
  activo: 'teal',
  en_riesgo: 'orange',
  inactivo: 'red',
  baja: 'gray',
  sin_clasificar: 'gray',
  sin_dato_de_acceso: 'gray',
};

/** Estado del alumno con símbolo y texto (nunca solo color). */
export function InsigniaEstado({ etiqueta }: { etiqueta: EtiquetaClasificacion }) {
  return (
    <Badge color={COLOR_ETIQUETA[etiqueta]} variant="light" radius="sm" style={{ textTransform: 'none' }}>
      <span aria-hidden="true">{SIMBOLO_ETIQUETA[etiqueta]} </span>
      {TEXTO_ETIQUETA[etiqueta]}
    </Badge>
  );
}

/** Celda de la matriz: símbolo decorativo y texto accesible. */
export function CeldaDeEntrega({ celda }: { celda: CeldaEntrega }) {
  return (
    <span style={{ whiteSpace: 'nowrap' }}>
      <span aria-hidden="true">{celda.simbolo} </span>
      {celda.texto}
    </span>
  );
}

/**
 * Aviso cuando el dictado no tiene reglas utilizables. Con la capacidad de escribir catálogo ofrece el
 * enlace a Administración (lee el contexto sin exigir sesión para poder usarse también en pruebas).
 */
export function AvisoDeReglas({ estado, hallazgos }: Pick<ResultadoEvaluarCondiciones, 'estado' | 'hallazgos'>) {
  const sesion = useContext(ContextoSesion);
  const enlace = useEnlaceConFiltros();
  if (estado === 'ok') return null;
  const puedeAdministrar = sesion?.estado.tipo === 'activa' && sesion.estado.capacidades.includes('catalogo_escribir');
  return (
    <Alert color="yellow" title="Este dictado no tiene reglas válidas" role="status">
      <Text size="sm">
        {estado === 'sin_reglas'
          ? 'El dictado no define reglas académicas, así que no se calculan condiciones. El resto de la vista funciona igual.'
          : 'Las reglas del dictado tienen errores: no se calculan condiciones. El resto de la vista funciona igual.'}
      </Text>
      {estado === 'invalidas' && hallazgos.length > 0 && (
        <Text size="sm" mt={4}>
          {`Hallazgos: ${String(hallazgos.length)}.`}
        </Text>
      )}
      {puedeAdministrar && (
        <Anchor component={Link} to={enlace('/administracion')} size="sm">
          Ir a Administración
        </Anchor>
      )}
    </Alert>
  );
}
