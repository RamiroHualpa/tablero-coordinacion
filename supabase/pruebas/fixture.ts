/**
 * Base de pruebas completa: migraciones, catálogo sintético, carrera ajena, usuarios extra, hechos
 * mínimos y gestión mínima. La matriz de `matriz.ts` describe lo que ve cada rol sobre estos datos.
 */

import { clienteDeCarga, crearBase, type Db } from './arnes';
import { agregarCarreraAjena, agregarUsuariosDePrueba, cargarCatalogo, leerCatalogo } from './catalogo';
import { cargarGestionMinima, cargarHechosMinimos } from './hechos-minimos';

/** Solo las migraciones y el catálogo sintético con sus usuarios (sin carrera ajena ni hechos). */
export async function crearBaseConCatalogo(): Promise<Db> {
  const db = await crearBase();
  await cargarCatalogo(clienteDeCarga(db), leerCatalogo());
  return db;
}

/** Base completa para las pruebas de lectura y escritura por rol. */
export async function crearBaseDePrueba(): Promise<Db> {
  const db = await crearBase();
  const cliente = clienteDeCarga(db);
  const catalogo = leerCatalogo();
  await cargarCatalogo(cliente, catalogo);
  await agregarCarreraAjena(cliente, catalogo);
  await agregarUsuariosDePrueba(cliente);
  await cargarHechosMinimos(cliente, catalogo);
  await cargarGestionMinima(cliente);
  return db;
}
