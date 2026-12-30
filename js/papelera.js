// Lo borrado hace poco, para poder recuperarlo. Sin DOM ni red: se prueba con `npm test`.
//
// Es de cada dispositivo y no se envía. Se llena comparando cómo estaba todo antes y después de cada cambio, así
// que da igual desde qué botón se borre o que lo haya borrado otra persona. Cada entrada es una de estas:
// - { tipo: 'articulo', id, cuando, lista, registro }. Si su lista ya no existe, `en` es cómo era.
// - { tipo: 'lista', id, cuando, registro, articulos, habituales }.
// - { tipo: 'plato', id, cuando, registro }.
// Lo de una lista con contraseña que aquí no está abierta no se queda a la vista: de un artículo se guarda
// `sellado`, con el `candado` que lo abre, en vez del registro; una lista, `cerrada`, como en lista.json. En los
// dos casos, `fotos` dice qué archivos son suyos.

import { cerrar, deLista, desellar, partirFoto, sellarCon } from './candado.js';
import { FUTURAS, esDeAqui, esTienda, normal } from './fusion.js';
import { PLATOS } from './menu.js';

export const DIAS = 30;
const MAXIMO = 300; // Al pasarse, se olvida lo que hace más que se borró.

/** Añade lo que estaba en `antes` y no está en `despues`. Lo comprado y las listas modelo que se cambian no cuentan. */
export function apuntar(papelera, antes, despues, ahora = Date.now()) {
  const faltan = (mapa) => Object.entries(antes[mapa]).filter(([id]) => !despues[mapa][id]);
  const oculta = (d) => Boolean(d.listas[FUTURAS]?.oculta); // Así se elimina la de «Varios».
  const eliminadas = new Set(faltan('listas').map(([id]) => id));
  const nuevas = [];

  const dias = Object.values(despues.menu).map((p) => p.dia);
  const olvidado = (p) => dias.length >= PLATOS && dias.every((dia) => p.dia <= dia); // No lo ha borrado nadie.
  for (const [id, registro] of faltan('menu')) if (!olvidado(registro)) nuevas.push({ tipo: 'plato', id, cuando: ahora, registro });

  // Si a la vez ha cambiado algo que aquí no se puede leer, lo que falta puede haberse guardado ahí para que no se vea.
  const escondido = Object.entries(despues.listas).some(([id, l]) => l.cerrada && l.cerrada !== antes.listas[id]?.cerrada);
  if (!escondido) {
    const articulos = faltan('articulos');
    if (oculta(despues) && !oculta(antes) && articulos.some(([, a]) => a.lista === FUTURAS)) eliminadas.add(FUTURAS);
    for (const id of eliminadas) {
      const registro = antes.listas[id] ?? { nombre: 'Varios', futura: true, creada: 0 };
      const suyos = Object.fromEntries(articulos.filter(([, a]) => a.lista === id));
      nuevas.push({ tipo: 'lista', id, cuando: ahora, registro, articulos: suyos, habituales: registro.candado || esDeAqui(id) ? deLista(antes.habituales, id) : {} });
    }
    for (const [id, registro] of articulos) {
      const { lista } = registro;
      if (eliminadas.has(lista) || despues.listas[lista]?.modelo || comprado(registro, antes, despues)) continue;
      nuevas.push({ tipo: 'articulo', id, cuando: ahora, lista, registro });
    }
  }
  // Lo que ya se hubiera borrado de una lista que ahora se elimina necesita saber cómo era.
  const deEliminada = (e) => e.tipo === 'articulo' && eliminadas.has(e.lista) && antes.listas[e.lista];
  return [...nuevas, ...papelera.map((e) => (deEliminada(e) ? { ...e, en: sinLoCerrado(antes.listas[e.lista]) } : e))];
}

const sinLoCerrado = ({ cerrada, ...lista }) => lista;

/** Se ha quitado porque ya se compró: aquí, o en otro dispositivo, que entonces lo ha apuntado para sugerirlo. */
function comprado({ hecho, lista, texto }, antes, despues) {
  if (!esTienda(antes, lista)) return false;
  const ultima = (d) => Math.max(0, ...Object.values(d.habituales).filter((h) => h.lista === lista && normal(h.texto) === normal(texto)).map((h) => h.comprado ?? 0));
  return Boolean(hecho) || ultima(despues) > ultima(antes);
}

/** Lo que sigue teniendo sentido guardar: quita lo caducado, lo que ha vuelto y lo que ya no se podría ni debería abrir. */
export function revisar(papelera, datos, ahora = Date.now()) {
  const salida = new Map();
  const poner = (e) => {
    const clave = `${e.tipo} ${e.id}`;
    if (!salida.has(clave)) salida.set(clave, e);
  };
  for (const e of [...papelera].sort((a, b) => b.cuando - a.cuando)) {
    if (ahora - e.cuando > DIAS * 24 * 60 * 60_000) break;
    if (e.tipo === 'plato') {
      if (!datos.menu[e.id]) poner(e);
    } else if (e.tipo === 'articulo') {
      const lista = datos.listas[e.lista];
      const vale = !lista || (e.sellado ? lista.candado === e.candado : !lista.cerrada);
      if (vale && !datos.articulos[e.id]) poner(e);
    } else {
      const lista = datos.listas[e.id];
      if (!lista && e.id !== FUTURAS) poner(e);
      else if (lista?.oculta) poner(e);
      else if (!lista?.cerrada && !lista?.modelo) {
        // Ha vuelto, porque otra persona estaba cambiando algo suyo. Lo demás sigue borrado.
        for (const [id, registro] of Object.entries(e.articulos ?? {})) {
          if (!datos.articulos[id] && !(registro.hecho && esTienda(datos, e.id))) poner({ tipo: 'articulo', id, cuando: e.cuando, lista: e.id, registro });
        }
      }
    }
  }
  return [...salida.values()].slice(0, MAXIMO);
}

// --- Listas con contraseña ---

/** Si hay que cifrarla porque su lista ya no está abierta aquí: el candado con el que se hace. */
export function porSellar(e, datos) {
  if (e.tipo === 'lista') return e.registro.cerrada ? undefined : e.registro.candado;
  return e.tipo === 'articulo' && !e.sellado && !datos.listas[e.lista] ? e.en?.candado : undefined;
}

/** Cifra las entradas para las que `candadoDe` da un candado. Devuelve { papelera, fotos }: `fotos`, las que ya no pueden quedar a la vista. */
export async function sellar(papelera, claves, candadoDe) {
  const salida = [];
  const fotos = [];
  for (const e of papelera) {
    const candado = candadoDe(e);
    if (!candado) {
      salida.push(e);
      continue;
    }
    if (!claves[candado]) continue; // Sin la clave no se puede cifrar, y a la vista no puede quedar.
    const registros = e.tipo === 'lista' ? Object.values(e.articulos) : [e.registro];
    const suyas = registros.map((a) => a.foto).filter(Boolean);
    fotos.push(...suyas);
    const comun = { tipo: e.tipo, id: e.id, cuando: e.cuando, fotos: suyas.map((foto) => partirFoto(foto).archivo) };
    if (e.tipo === 'lista') {
      const { listas } = await cerrar({ listas: { [e.id]: e.registro }, articulos: e.articulos, habituales: e.habituales }, claves);
      salida.push({ ...comun, registro: listas[e.id] });
    } else salida.push({ ...comun, lista: e.lista, ...(e.en && { en: e.en }), candado, sellado: await sellarCon(e.registro, claves[candado]) });
  }
  return { papelera: salida, fotos };
}

/** Descifra lo que se borró de las listas que abre esa clave. */
export async function abrirSellados(papelera, candado, clave) {
  const salida = [];
  for (const e of papelera) {
    if (e.candado !== candado) salida.push(e);
    else {
      const registro = await desellar(e.sellado, clave).catch(() => null);
      if (registro) salida.push({ tipo: e.tipo, id: e.id, cuando: e.cuando, lista: e.lista, registro });
    }
  }
  return salida;
}

/** { ids, archivos }: las fotos que hacen falta por si se recupera algo, a la vista o cifradas. */
export function fotosDePapelera(papelera) {
  const registros = papelera.flatMap((e) => (e.tipo === 'lista' ? Object.values(e.articulos ?? {}) : [e.registro]));
  return { ids: registros.map((r) => r?.foto).filter(Boolean), archivos: papelera.flatMap((e) => e.fotos ?? []) };
}
