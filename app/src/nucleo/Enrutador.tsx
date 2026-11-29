import { Route, Routes } from 'react-router-dom';

import { PaginaNoEncontrada } from './paginas/PaginaNoEncontrada';
import { rutas } from './rutas';

export function Enrutador() {
  return (
    <Routes>
      {rutas.map(({ ruta, elemento: Elemento }) => (
        <Route key={ruta} path={ruta} element={<Elemento />} />
      ))}
      <Route path="*" element={<PaginaNoEncontrada />} />
    </Routes>
  );
}
