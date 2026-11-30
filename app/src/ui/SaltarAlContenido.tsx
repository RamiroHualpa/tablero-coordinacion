import { useState } from 'react';

export const ID_CONTENIDO_PRINCIPAL = 'contenido-principal';

/**
 * Enlace «Saltar al contenido», visible solo con foco. No cambia el hash (el `HashRouter` lo usa para
 * la ruta): mueve el foco al elemento con id `contenido-principal`.
 */
export function SaltarAlContenido() {
  const [visible, setVisible] = useState(false);
  return (
    <a
      href={`#${ID_CONTENIDO_PRINCIPAL}`}
      onFocus={() => {
        setVisible(true);
      }}
      onBlur={() => {
        setVisible(false);
      }}
      onClick={(evento) => {
        evento.preventDefault();
        const destino = document.getElementById(ID_CONTENIDO_PRINCIPAL);
        if (destino !== null) {
          if (!destino.hasAttribute('tabindex')) destino.setAttribute('tabindex', '-1');
          destino.focus();
        }
      }}
      style={{
        position: 'absolute',
        left: 8,
        top: visible ? 8 : -100,
        zIndex: 1000,
        padding: '8px 12px',
        background: '#1d2939',
        color: '#ffffff',
        borderRadius: 6,
      }}
    >
      Saltar al contenido
    </a>
  );
}
