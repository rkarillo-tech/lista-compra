// Copias de seguridad: un archivo con todo, y qué hay en él que ahora falte. Sin DOM ni red: se prueba con `npm test`.
//
// Es un lista.json con dos apartados más: `copia`, cuándo se hizo, y `fotos`. Por eso también vale un
// lista.json descargado de GitHub. Las listas con contraseña van cifradas, igual que allí.

import { deLista } from './candado.js';
import { ErrorArchivo, FUTURAS, esDeAqui, escribirArchivo, idDeAqui, leerArchivo, limpiar, normal, partesDe, tituloDeNota, unirPorNombre } from './fusion.js';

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

/** Junta lo de dos versiones de la lista. Donde no coinciden, manda la primera. */
export function juntar(una, otra) {
  if (!otra) return una;
  const mismo = {
    articulos: (a, b) => a.lista === b.lista && normal(a.texto) === normal(b.texto),
    menu: mismoPlato,
  };
  return Object.fromEntries(['listas', 'articulos', 'habituales', 'menu'].map((parte) => {
    const suyos = Object.values(una[parte]);
    // Lo que se quitó y se volvió a poner es lo mismo, aunque tenga otro id.
    const demas = Object.entries(otra[parte]).filter(([, b]) => !suyos.some((a) => mismo[parte]?.(a, b)));
    return [parte, { ...Object.fromEntries(demas), ...una[parte] }];
  }));
}

const mismoPlato = (a, b) => a.dia === b.dia && a.momento === b.momento && normal(a.texto) === normal(b.texto);

/** De lo que falta en una lista, solo lo elegido. */
export function soloDe(grupo, ids) {
  const parte = grupo.menu ? 'menu' : 'articulos';
  const elegidos = Object.entries(grupo[parte]).filter(([id]) => ids.includes(id));
  return { ...grupo, cuantos: elegidos.length, [parte]: Object.fromEntries(elegidos) };
}

/** Si el texto o las casillas de una nota decían algo que ahora no pone. Son sus artículos, antes y ahora. */
export function seHaQuitado(antes, ahora) {
  const lineas = (articulos) => articulos.flatMap((a) => [...(a.nota ?? '').split('\n'), ...partesDe(a).map((p) => p.texto)]).map((l) => l.trim()).filter(Boolean);
  const estan = new Set(lineas(ahora));
  return lineas(antes).some((l) => !estan.has(l));
}

/**
 * Lo que está en la copia y ahora no, por listas: [{ id, nombre, tipo, eliminada, cerrada, bloqueada, cuantos,
 * conviene, lista, articulos, habituales, menu }]. Lo que sigue estando, aunque haya cambiado, no sale;
 * de una nota sí (`cambiada`), si decía algo que ya no dice.
 * - `eliminada`: la lista ya no existe. `cerrada`: tiene contraseña y no se sabe lo que lleva.
 * - `sinAbrir`: tampoco se sabe lo que lleva ahora, así que no se puede decir si le falta algo.
 * - `bloqueada`: ahora está cerrada, y no se le puede añadir nada sin abrirla. También si es la de «Varios», que al
 *   ponerle contraseña pasa a otra con su nombre: quien no la sabe no tiene que ver lo que llevaba antes.
 * - `mudada`: lo suyo ha pasado a ser solo de este dispositivo. Si se recupera, vuelven a verla todos.
 * - `conviene`: la lista no está o se ha quedado sin nada. En una tienda es lo normal, después de comprar.
 */
export function loQueFalta(copia, datos, nuevoId) {
  const otroId = (id) => (esDeAqui(id) ? idDeAqui(nuevoId()) : nuevoId()); // Lo que era solo de un dispositivo, sigue siéndolo.
  const { listas, articulos, habituales, menu } = unirPorNombre(copia, datos);
  const cerradaAhora = ({ nombre, futura }) =>
    Object.values(datos.listas).some((l) => l.cerrada && !l.apunte && Boolean(l.futura) === futura && normal(l.nombre) === normal(nombre));
  const ids = new Set([FUTURAS, ...Object.keys(listas), ...Object.values(articulos).map((a) => a.lista)]);
  const grupos = [];
  for (const id of ids) {
    const antes = listas[id];
    const ahora = datos.listas[id];
    const { nombre = 'Varios', futura = id === FUTURAS, modelo = false, apunte = false } = ahora?.nombre ? ahora : antes ?? {};
    const grupo = { id, nombre, tipo: apunte ? 'nota' : modelo ? 'modelo' : futura ? 'futura' : 'tienda', eliminada: false, cerrada: false, bloqueada: false };

    if (antes?.cerrada) {
      if (antes.cerrada === ahora?.cerrada) continue;
      // Si ahora hay otra cosa en esa lista, no se pueden juntar: vuelve aparte.
      // `copia`: lo de dentro puede seguir estando en otra lista, así que al abrirla se le da otro id.
      const aparte = ahora && { id: otroId(id), nombre: `${antes.nombre} (copia)` };
      grupos.push({ ...grupo, ...aparte, eliminada: !ahora, cerrada: true, sinAbrir: Boolean(ahora?.cerrada), cuantos: 0, conviene: !ahora, lista: { ...antes, copia: true, nombre: aparte?.nombre ?? antes.nombre } });
      continue;
    }

    const estan = Object.values(deLista(datos.articulos, id));
    const nombres = new Set(estan.map((a) => normal(a.texto)));
    const faltan = Object.entries(deLista(articulos, id)).filter(([a, { texto }]) => !datos.articulos[a] && !nombres.has(normal(texto)));
    if (apunte) grupo.nombre = tituloDeNota(antes ?? ahora, Object.values(deLista(articulos, id)).find((a) => a.cuerpo));
    const eliminada = !ahora && (id !== FUTURAS || Boolean(antes && !antes.oculta));
    if (apunte && ahora && !ahora.cerrada && seHaQuitado(Object.values(deLista(articulos, id)), estan)) {
      // La de entonces vuelve aparte, con sus propios ids. Si ahora tiene contraseña, con ella: a la vista no puede quedar.
      const otra = otroId(id);
      const suyos = Object.fromEntries(Object.values(deLista(articulos, id)).map((a, i) => [`${otra}-n${i || ''}`, { ...a, lista: otra }]));
      const lista = limpiar({ ...antes, nombre: `${antes.nombre} (copia)`, candado: ahora.candado, fijada: false });
      grupos.push({ ...grupo, id: otra, cambiada: true, cuantos: 1, conviene: false, lista, habituales: {}, articulos: suyos });
      continue;
    }
    if (!faltan.length && !eliminada) continue;
    if (ahora?.cerrada || (!apunte && cerradaAhora({ nombre, futura }))) {
      grupos.push({ ...grupo, bloqueada: true, cuantos: faltan.length, conviene: false });
      continue;
    }
    const mudada = Object.values(datos.listas).some((l) => l.venia === id);
    grupos.push({
      ...grupo, eliminada, mudada, cuantos: faltan.length, conviene: !mudada && (eliminada || (!estan.length && grupo.tipo !== 'tienda')),
      ...(eliminada && { lista: antes ?? { nombre: 'Sin nombre', creada: 0 }, habituales: deLista(habituales, id) }),
      articulos: Object.fromEntries(faltan),
    });
  }

  const platos = Object.entries(menu).filter(([id, p]) => !datos.menu[id] && !Object.values(datos.menu).some((otro) => mismoPlato(p, otro)));
  if (platos.length) {
    grupos.push({ id: 'menu', nombre: 'Menú', tipo: 'menu', eliminada: false, cerrada: false, bloqueada: false, cuantos: platos.length, conviene: !Object.keys(datos.menu).length, menu: Object.fromEntries(platos) });
  }
  return grupos;
}
