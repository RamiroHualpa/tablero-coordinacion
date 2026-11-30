/**
 * Equivalente en memoria de `usuarios_sin_perfil()` para el modo demo. El demo no tiene `auth.users`, así
 * que ofrece dos invitadas ficticias (emails `@example.edu`) que dejan de aparecer cuando se les asigna
 * un perfil. Solo responde al administrador, igual que la función real. No importa el seed.
 */

import { registrarRpcDemo } from '../../../datos/rpc-demo';

export const INVITADOS_DEMO: readonly { user_id: string; email: string; ultimo_ingreso: string | null }[] = [
  { user_id: '5e0b1f0a-0001-4a00-8000-00000000a001', email: 'invitada.nueva@example.edu', ultimo_ingreso: null },
  { user_id: '5e0b1f0a-0002-4a00-8000-00000000a002', email: 'tutor.invitado@example.edu', ultimo_ingreso: '2026-11-20T13:30:00.000Z' },
];

// El build real fija `VITE_MODO` en '' y descarta este bloque (y los invitados ficticios) al compilar.
if (import.meta.env.VITE_MODO !== '') {
  registrarRpcDemo('usuarios_sin_perfil', (_argumentos, { usuarioId, tabla }) => {
    const perfiles = tabla('perfil');
    const esAdmin = perfiles.some((p) => p.user_id === usuarioId && p.activo && p.rol === 'admin');
    if (!esAdmin) return [];
    const conPerfil = new Set(perfiles.map((p) => p.user_id));
    return INVITADOS_DEMO.filter((u) => !conPerfil.has(u.user_id));
  });
}
