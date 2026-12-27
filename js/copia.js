// Copias de seguridad: un archivo con todo, y qué hay en él que ahora falte. Sin DOM ni red: se prueba con `npm test`.
//
// Es un lista.json con dos apartados más: `copia`, cuándo se hizo, y `fotos`. Por eso también vale un
// lista.json descargado de GitHub. Las listas con contraseña van cifradas, igual que allí.

import { deLista } from './candado.js';
import { ErrorArchivo, FUTURAS, escribirArchivo, leerArchivo, normal, unirPorNombre } from './fusion.js';

/** En trozos, para no juntar todas las fotos en un solo texto. `fotos`: archivo -> base64. `datos`, con las listas ya cerradas. */
export function escribirCopia(datos, fotos, ahora = new Date()) {
  const texto = escribirArchivo(datos, 0).trimEnd().slice(0, -1).trimEnd();
  return [
    `${texto},\n  "copia": "${ahora.toISOString()}",\n  "fotos": {`,
    ...Object.entries(fotos).map(([archivo, contenido], i) => `${i ? ',' : ''}\n    "${archivo}": "${contenido}"`),
    '\n  }\n}\n',
  ];
}

export function leerCopia(texto) {
  try {
    const { datos } = leerArchivo(texto);
    const { copia, fotos } = JSON.parse(texto);
    const validas = Object.entries(fotos ?? {}).filter(([archivo, contenido]) => /^[\da-z]+$/.test(archivo) && typeof contenido === 'string');
    return { datos: { ...datos, habituales: datos.habituales ?? {} }, fecha: Date.parse(copia) || null, fotos: Object.fromEntries(validas) };
  } catch {
    throw new ErrorArchivo('Ese archivo no es una copia de esta aplicación.');
  }
}

/**
 * Lo que está en la copia y ahora no, por listas: [{ id, nombre, tipo, eliminada, cerrada, bloqueada, cuantos,
 * conviene, lista, articulos, habituales, menu }]. Lo que sigue estando, aunque haya cambiado, no sale.
 * - `eliminada`: la lista ya no existe. `cerrada`: tiene contraseña y no se sabe lo que lleva.
 * - `bloqueada`: ahora está cerrada, y no se le puede añadir nada sin abrirla.
 * - `conviene`: la lista no está o se ha quedado sin nada. En una tienda es lo normal, después de comprar.
 */
export function loQueFalta(copia, datos, nuevoId) {
  const { listas, articulos, habituales, menu } = unirPorNombre(copia, datos);
  const ids = new Set([FUTURAS, ...Object.keys(listas), ...Object.values(articulos).map((a) => a.lista)]);
  const grupos = [];
  for (const id of ids) {
    const antes = listas[id];
    const ahora = datos.listas[id];
    const { nombre = 'Varios', futura = id === FUTURAS, modelo = false } = ahora?.nombre ? ahora : antes ?? {};
    const grupo = { id, nombre, tipo: modelo ? 'modelo' : futura ? 'futura' : 'tienda', eliminada: false, cerrada: false, bloqueada: false };

    if (antes?.cerrada) {
      if (antes.cerrada === ahora?.cerrada) continue;
      // Si ahora hay otra cosa en esa lista, no se pueden juntar: vuelve aparte.
      const aparte = ahora && { id: nuevoId(), nombre: `${antes.nombre} (copia)` };
      grupos.push({ ...grupo, ...aparte, eliminada: !ahora, cerrada: true, cuantos: 0, conviene: !ahora, lista: { ...antes, nombre: aparte?.nombre ?? antes.nombre } });
      continue;
    }

    const estan = Object.values(deLista(datos.articulos, id));
    const nombres = new Set(estan.map((a) => normal(a.texto)));
    const faltan = Object.entries(deLista(articulos, id)).filter(([a, { texto }]) => !datos.articulos[a] && !nombres.has(normal(texto)));
    const eliminada = !ahora && (id !== FUTURAS || Boolean(antes && !antes.oculta));
    if (!faltan.length && !eliminada) continue;
    if (ahora?.cerrada) {
      grupos.push({ ...grupo, bloqueada: true, cuantos: faltan.length, conviene: false });
      continue;
    }
    grupos.push({
      ...grupo, eliminada, cuantos: faltan.length, conviene: eliminada || (!estan.length && grupo.tipo !== 'tienda'),
      ...(eliminada && { lista: antes ?? { nombre: 'Sin nombre', creada: 0 }, habituales: deLista(habituales, id) }),
      articulos: Object.fromEntries(faltan),
    });
  }

  const mismo = (a, b) => a.dia === b.dia && a.momento === b.momento && normal(a.texto) === normal(b.texto);
  const platos = Object.entries(menu).filter(([id, p]) => !datos.menu[id] && !Object.values(datos.menu).some((otro) => mismo(p, otro)));
  if (platos.length) {
    grupos.push({ id: 'menu', nombre: 'Menú', tipo: 'menu', eliminada: false, cerrada: false, bloqueada: false, cuantos: platos.length, conviene: !Object.keys(datos.menu).length, menu: Object.fromEntries(platos) });
  }
  return grupos;
}
