// Lo que ya se ha comprado otras veces, para sugerirlo al escribir. Sin DOM ni red: se prueba con `npm test`.

import { FUTURAS, normal } from './fusion.js';

const MAXIMO = 300; // Al pasarse, se olvida lo que hace más tiempo que no se compra.

/** Apunta un artículo comprado. Si ya se conocía, actualiza cuándo y dónde fue la última vez. */
export function recordar(habituales, id, { texto, lista }, ahora = Date.now()) {
  const conocido = Object.keys(habituales).find((h) => normal(habituales[h].texto) === normal(texto));
  delete habituales[id]; // Si es el mismo artículo con otro nombre, el anterior estaba mal escrito.
  habituales[conocido ?? id] = { texto, lista, comprado: ahora };
  const deReciente = Object.keys(habituales).sort((a, b) => habituales[b].comprado - habituales[a].comprado);
  for (const sobra of deReciente.slice(MAXIMO)) delete habituales[sobra];
}

/**
 * Nombres ya comprados con alguna palabra que empieza por lo escrito, sin mirar tildes ni mayúsculas.
 * Primero lo de esta lista, luego lo que empieza justo así y luego lo más reciente.
 */
export function sugerir(datos, lista, escrito, cuantos = 4) {
  const busca = sinTildes(escrito);
  if (!busca) return [];
  const articulos = Object.values(datos.articulos);
  const comprados = articulos
    .filter((a) => a.hecho && a.lista !== FUTURAS)
    .map((a) => ({ ...a, comprado: a.creado }));
  const orden = (h) => [h.lista === lista, sinTildes(h.texto).startsWith(busca), h.comprado].map(Number);

  const nombres = new Map();
  for (const { texto } of [...Object.values(datos.habituales), ...comprados]
    .filter((h) => ` ${sinTildes(h.texto)}`.includes(` ${busca}`))
    .map((h) => ({ texto: h.texto, orden: orden(h) }))
    .sort((a, b) => b.orden[0] - a.orden[0] || b.orden[1] - a.orden[1] || b.orden[2] - a.orden[2])) {
    if (!nombres.has(normal(texto))) nombres.set(normal(texto), texto);
  }
  // Lo que ya está por comprar en esta lista no hace falta sugerirlo.
  for (const a of articulos) if (a.lista === lista && !a.hecho) nombres.delete(normal(a.texto));
  return [...nombres.values()].slice(0, cuantos);
}

const sinTildes = (texto) => normal(texto).normalize('NFD').replace(/\p{M}/gu, '');
