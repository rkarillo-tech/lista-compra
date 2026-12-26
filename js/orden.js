// En qué orden se ven los artículos de una lista. Sin DOM ni red: se prueba con `npm test`.
//
// Mientras nadie los mueve, van según se añaden (`creado`). Al mover uno, todos los de su lista
// pasan a tener `orden`, un número en la misma escala que `creado`: así, lo que se añada después
// queda al final. Lo habitual de la lista también lo guarda, y al volver a añadirlo va a su sitio.

import { normal } from './fusion.js';

const HUECO = 1_000_000;

const puesto = (a) => a.orden ?? a.creado ?? 0;

/** Para ordenar entradas [id, artículo]. */
export const porOrden = ([idA, a], [idB, b]) =>
  puesto(a) - puesto(b) || (a.creado ?? 0) - (b.creado ?? 0) || (idA < idB ? -1 : 1);

/** Pone el artículo `id` justo detrás de `anterior`, o el primero si es null. Cambia `datos`. */
export function colocar(datos, id, anterior) {
  const movido = datos.articulos[id];
  if (!movido) return;
  const enLista = Object.entries(datos.articulos).filter(([, a]) => a.lista === movido.lista);
  for (const [, a] of enLista) a.orden ??= a.creado;

  // Los huecos se buscan contando también con lo habitual que ahora no está en la lista.
  const habituales = Object.entries(datos.habituales).filter(([, h]) => h.lista === movido.lista);
  const porNombre = new Map(enLista.map(([, a]) => [normal(a.texto), a]));
  const ausentes = habituales.filter(([, h]) => h.orden !== undefined && !porNombre.has(normal(h.texto)));
  const fila = [...enLista.filter(([, a]) => a !== movido), ...ausentes].sort(porOrden);
  // Se compara el artículo y no su id: lo habitual conserva el id del artículo del que salió.
  const i = fila.findIndex(([, a]) => a === datos.articulos[anterior]) + 1;
  fila.splice(i, 0, [id, movido]);

  const antes = fila[i - 1]?.[1].orden;
  const despues = fila[i + 1]?.[1].orden;
  const medio = (antes + despues) / 2;
  if (antes === undefined && despues === undefined) return;
  if (antes === undefined) movido.orden = despues - HUECO;
  else if (despues === undefined) movido.orden = antes + 1;
  else if (antes < medio && medio < despues) movido.orden = medio;
  else {
    // Ya no cabe nada entre los dos: se reparten todos de nuevo, sin pasar del último.
    const ultimo = Math.max(...fila.map(([, a]) => a.orden));
    fila.forEach(([, a], n) => (a.orden = ultimo - (fila.length - 1 - n) * HUECO));
  }
  for (const [, h] of habituales) h.orden = porNombre.get(normal(h.texto))?.orden ?? h.orden;
}
