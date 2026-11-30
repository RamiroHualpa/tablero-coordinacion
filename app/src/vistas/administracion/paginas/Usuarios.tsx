import { Alert, Badge, Button, Drawer, Group, Modal, Select, Stack, Switch, Table, Text, TextInput, Title } from '@mantine/core';
import { useMemo, useState } from 'react';

import { useCatalogo } from '../../../datos/consultas';
import type { Catalogo } from '../../../datos/consultas';
import type { Alcance, Perfil, Rol } from '../../../datos/tipos';
import { useSesion } from '../../../nucleo/sesion/contexto';
import { Cargando, EstadoError, EstadoVacio, formatearFechaHora, ModalConfirmar, TablaDatos } from '../../../ui';
import type { ColumnaTabla } from '../../../ui';
import { Aviso } from '../componentes/Aviso';
import type { MensajeDeAviso } from '../componentes/Aviso';
import { useInvitados, useUsuarios } from '../datos/consultas';
import { etiquetaDeDictado } from '../datos/etiquetas';
import type { DatosDeUsuarios, Invitado } from '../datos/consultas';
import { actualizarFila, borrarFila, insertarFila } from '../datos/escritura';
import { useEscritura } from '../datos/useEscritura';
import {
  avisosDeAlcance,
  bloqueoDeCambioDePerfil,
  esUuid,
  etiquetaDeRol,
  MENSAJES_DE_BLOQUEO,
  resumirAlcance,
  ROLES,
  textoDeResumen,
} from '../validacion/usuarios';
import type { AvisoDeAlcance, NuevoAlcance } from '../validacion/usuarios';

const SIN_ALCANCE = 'Este usuario no verá datos hasta que le agregues un alcance.';

export default function UsuariosPagina() {
  const catalogo = useCatalogo();
  const usuarios = useUsuarios();
  const invitados = useInvitados();
  if (catalogo.isPending || usuarios.isPending) return <Cargando etiqueta="Cargando los usuarios" lineas={5} />;
  if (catalogo.isError || usuarios.isError) {
    return (
      <EstadoError
        error={catalogo.error ?? usuarios.error}
        permiso={usuarios.isError && usuarios.error instanceof Error && /permiso|42501/i.test(usuarios.error.message)}
        alReintentar={() => {
          void catalogo.refetch();
          void usuarios.refetch();
        }}
      />
    );
  }
  return <ContenidoDeUsuarios catalogo={catalogo.data} datos={usuarios.data} invitados={invitados.data ?? []} errorDeInvitados={invitados.isError} />;
}

function nombreDeNodo(catalogo: Catalogo, tipo: Alcance['tipo'], id: string): string {
  if (tipo === 'carrera') {
    const c = catalogo.carreraPorId.get(id);
    return c === undefined ? 'Carrera desconocida' : `${c.codigo} · ${c.nombre}`;
  }
  if (tipo === 'dictado') return etiquetaDeDictado(catalogo, id);
  const comision = catalogo.comisionPorId.get(id);
  return comision === undefined ? 'Comisión desconocida' : `${etiquetaDeDictado(catalogo, comision.dictado_id)} · ${comision.nombre}`;
}

function opcionesDeNodo(catalogo: Catalogo, tipo: Alcance['tipo']): { value: string; label: string }[] {
  const lista =
    tipo === 'carrera'
      ? catalogo.carreras.map((c) => c.id)
      : tipo === 'dictado'
        ? catalogo.dictados.map((d) => d.id)
        : catalogo.comisiones.map((c) => c.id);
  return lista
    .map((id) => ({ value: id, label: nombreDeNodo(catalogo, tipo, id) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es', { numeric: true }));
}

interface PropsContenido {
  catalogo: Catalogo;
  datos: DatosDeUsuarios;
  invitados: Invitado[];
  errorDeInvitados: boolean;
}

function ContenidoDeUsuarios({ catalogo, datos, invitados, errorDeInvitados }: PropsContenido) {
  const sesion = useSesion();
  const ctx = useEscritura();
  const [mensaje, setMensaje] = useState<MensajeDeAviso | null>(null);
  const [asignando, setAsignando] = useState<{ user_id: string; etiqueta: string } | null>(null);
  const [editando, setEditando] = useState<Perfil | null>(null);
  const [conAlcances, setConAlcances] = useState<string | null>(null);

  const alcancesDe = (id: string): Alcance[] => datos.alcances.filter((a) => a.user_id === id);

  const columnas = useMemo<ColumnaTabla<Perfil>[]>(
    () => [
      { id: 'nombre', titulo: 'Nombre', valor: (p) => p.nombre, render: (p) => (p.user_id === sesion.usuario.id ? `${p.nombre} (vos)` : p.nombre) },
      { id: 'rol', titulo: 'Rol', valor: (p) => etiquetaDeRol(p.rol) },
      { id: 'activo', titulo: 'Estado', valor: (p) => (p.activo ? 'activo' : 'inactivo'), render: (p) => <Badge color={p.activo ? 'green' : 'gray'} variant="light">{p.activo ? 'Activo' : 'Inactivo'}</Badge> },
      {
        id: 'alcance',
        titulo: 'Alcance',
        valor: (p) => {
          const lista = alcancesDe(p.user_id);
          return p.rol === 'admin' ? 'Todo (administración)' : lista.length === 0 ? 'Sin alcance' : textoDeResumen(resumirAlcance(lista, catalogo));
        },
      },
      {
        id: 'acciones',
        titulo: 'Acciones',
        valor: () => null,
        filtrable: false,
        ordenable: false,
        render: (p) => (
          <Group gap="xs" wrap="nowrap">
            <Button size="compact-xs" variant="light" aria-label={`Editar el perfil de ${p.nombre}`} onClick={() => { setEditando(p); }}>
              Editar
            </Button>
            <Button size="compact-xs" variant="light" aria-label={`Alcances de ${p.nombre}`} onClick={() => { setConAlcances(p.user_id); }}>
              Alcances
            </Button>
          </Group>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [datos.alcances, catalogo, sesion.usuario.id],
  );

  return (
    <Stack gap="lg">
      <Stack gap={4}>
        <Title order={2} size="h3">
          Usuarios y alcances
        </Title>
        <Text size="sm" c="dimmed">
          Las cuentas se invitan desde el panel de Supabase (Authentication → Users → Invite user); acá se les da un perfil, un rol y los alcances que pueden ver. Solo administración ve esta página.
        </Text>
      </Stack>
      <Aviso
        mensaje={mensaje}
        alCerrar={() => {
          setMensaje(null);
        }}
      />

      <Stack gap="xs">
        <Title order={3} size="h4">
          Invitados sin perfil
        </Title>
        {errorDeInvitados && <Alert color="yellow" role="status">No se pudo leer la lista de invitados. Podés crear el perfil con el identificador pegado, más abajo.</Alert>}
        {invitados.length === 0 && !errorDeInvitados ? (
          <Text size="sm" c="dimmed">No hay invitados esperando un perfil.</Text>
        ) : (
          <Table withTableBorder aria-label="Invitados sin perfil">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Email</Table.Th>
                <Table.Th>Último ingreso</Table.Th>
                <Table.Th>Acción</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {invitados.map((i) => (
                <Table.Tr key={i.user_id}>
                  <Table.Td>{i.email}</Table.Td>
                  <Table.Td>{i.ultimo_ingreso === null ? 'Nunca ingresó' : formatearFechaHora(i.ultimo_ingreso)}</Table.Td>
                  <Table.Td>
                    <Button size="compact-xs" onClick={() => { setAsignando({ user_id: i.user_id, etiqueta: i.email }); }} aria-label={`Asignar perfil a ${i.email}`}>
                      Asignar perfil
                    </Button>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
        <AltaManual
          alElegir={(id) => {
            setAsignando({ user_id: id, etiqueta: id });
          }}
        />
      </Stack>

      <Stack gap="xs">
        <Title order={3} size="h4">
          Perfiles
        </Title>
        {datos.perfiles.length === 0 ? (
          <EstadoVacio titulo="Todavía no hay perfiles" />
        ) : (
          <TablaDatos etiqueta="Perfiles" columnas={columnas} filas={datos.perfiles} idFila={(p) => p.user_id} alto={340} />
        )}
      </Stack>

      {asignando !== null && (
        <FormularioDePerfil
          key={asignando.user_id}
          perfil={null}
          etiqueta={asignando.etiqueta}
          userId={asignando.user_id}
          alCerrar={() => {
            setAsignando(null);
          }}
          alGuardar={async (valores) => {
            const r = await insertarFila(ctx.cliente, 'perfil', { user_id: asignando.user_id, ...valores }, 'perfil');
            if (!r.ok) return r.mensaje;
            ctx.invalidarUsuarios();
            setAsignando(null);
            setMensaje({
              tipo: 'ok',
              texto: `Se creó el perfil de ${valores.nombre} (${etiquetaDeRol(valores.rol)}).${valores.rol === 'admin' ? '' : ` ${SIN_ALCANCE}`}`,
            });
            if (valores.rol !== 'admin') setConAlcances(asignando.user_id);
            return null;
          }}
        />
      )}

      {editando !== null && (
        <FormularioDePerfil
          key={editando.user_id}
          perfil={editando}
          etiqueta={editando.nombre}
          userId={editando.user_id}
          propio={editando.user_id === sesion.usuario.id}
          bloqueo={(cambio) => bloqueoDeCambioDePerfil(sesion.usuario.id, editando, cambio, datos.perfiles)}
          alCerrar={() => {
            setEditando(null);
          }}
          alGuardar={async (valores) => {
            const r = await actualizarFila(ctx.cliente, 'perfil', 'user_id', editando.user_id, valores, 'perfil');
            if (!r.ok) return r.mensaje;
            ctx.invalidarUsuarios();
            setEditando(null);
            setMensaje({
              tipo: 'ok',
              texto: `Se actualizó el perfil de ${valores.nombre}.${valores.activo ? '' : ' Deja de ver datos en su próxima consulta y el tablero cierra su sesión al detectarlo.'}`,
            });
            return null;
          }}
        />
      )}

      {conAlcances !== null && (
        <AdministradorDeAlcances
          key={conAlcances}
          catalogo={catalogo}
          perfil={datos.perfiles.find((p) => p.user_id === conAlcances) ?? null}
          alcances={alcancesDe(conAlcances)}
          alCerrar={() => {
            setConAlcances(null);
          }}
          alCambiar={(texto) => {
            ctx.invalidarUsuarios();
            setMensaje({ tipo: 'ok', texto });
          }}
        />
      )}
    </Stack>
  );
}

// --- Alta por UUID ----------------------------------------------------------------------------

function AltaManual({ alElegir }: { alElegir: (userId: string) => void }) {
  const [uuid, setUuid] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <Group align="flex-end" gap="xs">
      <TextInput
        label="Alta manual por identificador (UUID)"
        description="Se copia de Authentication → Users en el panel de Supabase"
        value={uuid}
        error={error}
        w={420}
        onChange={(e) => {
          setUuid(e.currentTarget.value);
          setError(null);
        }}
      />
      <Button
        variant="light"
        onClick={() => {
          if (!esUuid(uuid)) {
            setError('El identificador debe tener el formato de un UUID');
            return;
          }
          alElegir(uuid.trim().toLowerCase());
          setUuid('');
        }}
      >
        Continuar
      </Button>
    </Group>
  );
}

// --- Formulario de perfil ---------------------------------------------------------------------

interface ValoresDePerfil {
  nombre: string;
  rol: Rol;
  activo: boolean;
}

function FormularioDePerfil({
  perfil,
  etiqueta,
  userId,
  propio = false,
  bloqueo,
  alCerrar,
  alGuardar,
}: {
  perfil: Perfil | null;
  etiqueta: string;
  userId: string;
  propio?: boolean;
  bloqueo?: (cambio: { rol: Rol; activo: boolean }) => ReturnType<typeof bloqueoDeCambioDePerfil>;
  alCerrar: () => void;
  alGuardar: (valores: ValoresDePerfil) => Promise<string | null>;
}) {
  const [nombre, setNombre] = useState(perfil?.nombre ?? '');
  const [rol, setRol] = useState<Rol>(perfil?.rol ?? 'tutor');
  const [activo, setActivo] = useState(perfil?.activo ?? true);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [confirmar, setConfirmar] = useState(false);

  const bloqueado = bloqueo?.({ rol, activo }) ?? null;
  const errorDeNombre = nombre.trim() === '' ? 'El nombre es obligatorio' : null;
  const pideConfirmacion = perfil !== null && (rol !== perfil.rol || (!activo && perfil.activo));

  const enviar = async (): Promise<void> => {
    setConfirmar(false);
    setEnviando(true);
    const mensaje = await alGuardar({ nombre: nombre.trim(), rol, activo });
    setEnviando(false);
    setError(mensaje);
  };

  return (
    <Drawer opened onClose={alCerrar} position="right" title={perfil === null ? `Asignar perfil a ${etiqueta}` : `Perfil de ${etiqueta}`} transitionProps={{ duration: 0 }}>
      <Stack gap="sm">
        {perfil === null && <Text size="xs" c="dimmed">{`Identificador: ${userId}`}</Text>}
        <TextInput label="Nombre" required value={nombre} error={errorDeNombre} onChange={(e) => { setNombre(e.currentTarget.value); }} />
        <Select
          label="Rol"
          data={ROLES.map((r) => ({ value: r.valor, label: r.etiqueta }))}
          value={rol}
          allowDeselect={false}
          disabled={propio}
          onChange={(v) => {
            if (v !== null) setRol(v);
          }}
        />
        <Switch label="Activo" checked={activo} disabled={propio} onChange={(e) => { setActivo(e.currentTarget.checked); }} />
        {propio && (
          <Alert color="blue" role="status">
            No podés cambiar tu propio rol ni desactivarte: otro administrador debe hacerlo.
          </Alert>
        )}
        {!propio && bloqueado !== null && (
          <Alert color="red" role="alert">
            {MENSAJES_DE_BLOQUEO[bloqueado]}
          </Alert>
        )}
        {error !== null && (
          <Alert color="red" role="alert">
            {error}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={alCerrar}>
            Cancelar
          </Button>
          <Button
            loading={enviando}
            disabled={errorDeNombre !== null || (bloqueado !== null && !propio)}
            onClick={() => {
              if (pideConfirmacion) setConfirmar(true);
              else void enviar();
            }}
          >
            {perfil === null ? 'Crear perfil' : 'Guardar cambios'}
          </Button>
        </Group>
      </Stack>
      <ModalConfirmar
        abierto={confirmar}
        titulo="Confirmar el cambio de perfil"
        mensaje={
          !activo && perfil?.activo === true
            ? `${nombre} dejará de ver datos en su próxima consulta y el tablero cerrará su sesión.`
            : `Vas a cambiar el rol de ${nombre} de ${etiquetaDeRol(perfil?.rol ?? rol)} a ${etiquetaDeRol(rol)}. Cambia lo que puede hacer en el tablero.`
        }
        etiquetaConfirmar="Confirmar"
        peligro={!activo && perfil?.activo === true}
        alConfirmar={() => {
          void enviar();
        }}
        alCancelar={() => {
          setConfirmar(false);
        }}
      />
    </Drawer>
  );
}

// --- Alcances ---------------------------------------------------------------------------------

function AdministradorDeAlcances({
  catalogo,
  perfil,
  alcances,
  alCerrar,
  alCambiar,
}: {
  catalogo: Catalogo;
  perfil: Perfil | null;
  alcances: Alcance[];
  alCerrar: () => void;
  alCambiar: (texto: string) => void;
}) {
  const ctx = useEscritura();
  const [tipo, setTipo] = useState<Alcance['tipo']>('comision');
  const [nodo, setNodo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [avisos, setAvisos] = useState<{ nuevo: NuevoAlcance; avisos: AvisoDeAlcance[] } | null>(null);
  const [quitar, setQuitar] = useState<Alcance | null>(null);
  const opciones = useMemo(() => opcionesDeNodo(catalogo, tipo), [catalogo, tipo]);

  if (perfil === null) return null;
  const resumen = resumirAlcance(alcances, catalogo);

  const agregar = async (nuevo: NuevoAlcance): Promise<void> => {
    setAvisos(null);
    setError(null);
    const r = await insertarFila(ctx.cliente, 'alcance', { user_id: perfil.user_id, tipo: nuevo.tipo, ref_id: nuevo.ref_id }, 'alcance');
    if (!r.ok) {
      setError(r.mensaje);
      return;
    }
    const nombre = nombreDeNodo(catalogo, nuevo.tipo, nuevo.ref_id);
    const registro = await ctx.bitacora(nuevo.tipo, nuevo.ref_id, `Alcance de ${nuevo.tipo} agregado a ${perfil.nombre} (${etiquetaDeRol(perfil.rol)})`);
    setNodo(null);
    alCambiar(`Se agregó el alcance «${nombre}» a ${perfil.nombre}.${registro.ok ? '' : ` La entrada de bitácora no se pudo registrar: ${registro.mensaje}`}`);
  };

  const intentar = (): void => {
    if (nodo === null) {
      setError('Elegí el nodo del catálogo');
      return;
    }
    const nuevo: NuevoAlcance = { tipo, ref_id: nodo };
    const lista = avisosDeAlcance(perfil.rol, alcances, nuevo, catalogo);
    if (lista.some((a) => a.tipo === 'repetido')) {
      setError('Esa persona ya tiene ese alcance.');
      return;
    }
    if (lista.length > 0) setAvisos({ nuevo, avisos: lista });
    else void agregar(nuevo);
  };

  const confirmarQuitar = async (): Promise<void> => {
    if (quitar === null) return;
    const a = quitar;
    setQuitar(null);
    const r = await borrarFila(ctx.cliente, 'alcance', a.id, 'alcance');
    if (!r.ok) {
      setError(r.mensaje);
      return;
    }
    const registro = await ctx.bitacora(a.tipo, a.ref_id, `Alcance de ${a.tipo} quitado a ${perfil.nombre} (${etiquetaDeRol(perfil.rol)})`);
    alCambiar(`Se quitó el alcance «${nombreDeNodo(catalogo, a.tipo, a.ref_id)}» a ${perfil.nombre}.${registro.ok ? '' : ` La entrada de bitácora no se pudo registrar: ${registro.mensaje}`}`);
  };

  return (
    <Drawer opened onClose={alCerrar} position="right" size="lg" title={`Alcances de ${perfil.nombre}`} transitionProps={{ duration: 0 }}>
      <Stack gap="sm">
        <Text size="sm">
          {perfil.rol === 'admin'
            ? 'Administración ve todo el catálogo sin necesitar alcances.'
            : alcances.length === 0
              ? SIN_ALCANCE
              : `Alcance efectivo: ${textoDeResumen(resumen)}.`}
        </Text>
        {alcances.length > 0 && (
          <Table withTableBorder aria-label={`Alcances de ${perfil.nombre}`}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Tipo</Table.Th>
                <Table.Th>Nodo</Table.Th>
                <Table.Th>Acción</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {alcances.map((a) => (
                <Table.Tr key={a.id}>
                  <Table.Td>{a.tipo}</Table.Td>
                  <Table.Td>{nombreDeNodo(catalogo, a.tipo, a.ref_id)}</Table.Td>
                  <Table.Td>
                    <Button size="compact-xs" color="red" variant="light" aria-label={`Quitar el alcance ${nombreDeNodo(catalogo, a.tipo, a.ref_id)}`} onClick={() => { setQuitar(a); }}>
                      Quitar
                    </Button>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
        <Title order={4} size="h5">
          Agregar un alcance
        </Title>
        <Select
          label="Tipo de alcance"
          data={[
            { value: 'carrera', label: 'Carrera' },
            { value: 'dictado', label: 'Dictado' },
            { value: 'comision', label: 'Comisión' },
          ]}
          value={tipo}
          allowDeselect={false}
          onChange={(v) => {
            if (v !== null) {
              setTipo(v);
              setNodo(null);
            }
          }}
        />
        <Select label="Nodo del catálogo" placeholder="Buscá por nombre" data={opciones} value={nodo} onChange={setNodo} searchable nothingFoundMessage="Sin coincidencias" />
        {error !== null && (
          <Alert color="red" role="alert">
            {error}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button onClick={intentar}>Agregar alcance</Button>
        </Group>
      </Stack>

      <Modal opened={avisos !== null} onClose={() => { setAvisos(null); }} title="Revisá antes de agregar" transitionProps={{ duration: 0 }} centered>
        <Stack>
          {avisos?.avisos.map((a, i) => (
            <Alert key={`${a.tipo}-${String(i)}`} color="yellow" role="status">
              {a.tipo === 'redundante'
                ? `Este alcance ya está cubierto por un alcance de ${a.cubiertoPor} de la misma persona: es redundante.`
                : a.tipo === 'amplio'
                  ? a.texto
                  : a.tipo === 'admin'
                    ? 'Administración ya ve todo: este alcance no cambia nada.'
                    : 'Esa persona ya tiene ese alcance.'}
            </Alert>
          ))}
          <Group justify="flex-end">
            <Button variant="default" onClick={() => { setAvisos(null); }}>
              Cancelar
            </Button>
            <Button
              onClick={() => {
                if (avisos !== null) void agregar(avisos.nuevo);
              }}
            >
              Agregar igual
            </Button>
          </Group>
        </Stack>
      </Modal>
      <ModalConfirmar
        abierto={quitar !== null}
        titulo="Quitar el alcance"
        mensaje={quitar === null ? '' : `${perfil.nombre} dejará de ver los datos de «${nombreDeNodo(catalogo, quitar.tipo, quitar.ref_id)}».`}
        etiquetaConfirmar="Quitar"
        peligro
        alConfirmar={() => {
          void confirmarQuitar();
        }}
        alCancelar={() => {
          setQuitar(null);
        }}
      />
    </Drawer>
  );
}
