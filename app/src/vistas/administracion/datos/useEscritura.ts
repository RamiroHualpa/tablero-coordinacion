import { useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useCliente } from '../../../datos/cliente';
import type { ClienteDatos } from '../../../datos/cliente';
import { useDatos } from '../../../datos/contexto';
import { clavesConsulta } from '../../../datos/consultas';
import { useEntorno } from '../../../datos/entorno';
import type { AmbitoAlerta } from '../../../datos/tipos';
import { useSesion } from '../../../nucleo/sesion/contexto';
import { clavesAdmin } from './consultas';
import { registrarEnBitacora } from './escritura';
import type { ResultadoEscritura } from './errores';

export interface ContextoDeEscritura {
  cliente: ClienteDatos;
  usuarioId: string;
  invalidarCatalogo: () => void;
  invalidarActividades: (dictadoId: string) => void;
  invalidarUsuarios: () => void;
  /** Entrada automática en la bitácora del ámbito, a nombre del usuario actual. */
  bitacora: (ambito: AmbitoAlerta, ambitoId: string, texto: string) => Promise<ResultadoEscritura>;
}

/** Cliente, usuario e invalidaciones que necesitan las escrituras de Administración. */
export function useEscritura(): ContextoDeEscritura {
  const cliente = useCliente();
  const consultas = useQueryClient();
  const datos = useDatos();
  const entorno = useEntorno();
  const { usuario } = useSesion();
  return useMemo(
    () => ({
      cliente,
      usuarioId: usuario.id,
      invalidarCatalogo: () => {
        void consultas.invalidateQueries({ queryKey: clavesConsulta.catalogo() });
      },
      invalidarActividades: (dictadoId) => {
        void consultas.invalidateQueries({ queryKey: clavesAdmin.actividades(dictadoId) });
        datos.invalidarDetalle(dictadoId);
      },
      invalidarUsuarios: () => {
        void consultas.invalidateQueries({ queryKey: clavesAdmin.usuarios() });
        void consultas.invalidateQueries({ queryKey: clavesAdmin.invitados() });
        void consultas.invalidateQueries({ queryKey: clavesConsulta.perfiles() });
      },
      bitacora: (ambito, ambitoId, texto) =>
        registrarEnBitacora(cliente, { ambito, ambitoId, texto, autorId: usuario.id, ahora: entorno.ahora() }),
    }),
    [cliente, consultas, datos, entorno, usuario.id],
  );
}
