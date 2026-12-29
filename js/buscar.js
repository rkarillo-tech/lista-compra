// Buscar en todas las listas a la vez. Sin DOM ni red: se prueba con `npm test`.

import { partesDe } from './fusion.js';
import { enSingular, sinTildes } from './habituales.js';

const palabras = (texto) => sinTildes(texto).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/**
 * Los artículos que tienen todas las palabras escritas, aunque estén a medias, sin tildes o en otro número:
 * [{ lista, articulos }]. `listas`: [{ …, articulos }]. Se mira el nombre, la nota y lo que incluye; primero, lo
 * que coincide por el nombre y está por comprar.
 */
export function buscar(listas, escrito) {
  const buscadas = palabras(escrito);
  if (!buscadas.length) return [];
  const coincide = (texto) => {
    const suyas = palabras(texto);
    return buscadas.every((b) => suyas.some((p) => p.startsWith(b) || (b.length > 3 && enSingular(p) === enSingular(b))));
  };
  return listas.map((lista) => {
    const articulos = lista.articulos.map((a) => {
      const porNombre = coincide(a.texto);
      const valor = porNombre || coincide([a.texto, a.nota ?? '', ...partesDe(a).map((p) => p.texto)].join(' '));
      return valor && { a, puesto: (porNombre ? 0 : 2) + (a.hecho ? 1 : 0) };
    }).filter(Boolean).sort((x, y) => x.puesto - y.puesto).map(({ a }) => a);
    return { lista, articulos };
  }).filter(({ articulos }) => articulos.length);
}
