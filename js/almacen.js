// Datos en este dispositivo. Todo se guarda aquí primero; la sincronización va detrás.

import { FUTURAS, esFutura, fusionar, iguales, limpiar, llegados, normal, unirPorNombre, vacio } from './fusion.js';
import { recordar, sitioDe } from './habituales.js';
import { colocar, porOrden } from './orden.js';

const CLAVE = 'compra:datos';

// local: lo que se ve. base: lo último sincronizado. rev: null si nunca se ha sincronizado.
// nuevos: ids de lo que ha llegado de otro dispositivo y aquí aún no se ha visto.
const inicial = () => ({ local: vacio(), base: vacio(), rev: null, repo: null, fotosPorBorrar: {}, nuevos: [] });

let estado = cargar();
const oyentes = new Set();

function cargar() {
  try {
    const guardado = { ...inicial(), ...JSON.parse(localStorage.getItem(CLAVE)) };
    // Lo guardado por una versión anterior puede no tener todos los apartados.
    return { ...guardado, local: { ...vacio(), ...guardado.local }, base: { ...vacio(), ...guardado.base } };
  } catch {
    return inicial();
  }
}

function guardar(cambios) {
  estado = { ...estado, ...cambios };
  localStorage.setItem(CLAVE, JSON.stringify(estado));
}

function avisar(propio, ids = []) {
  for (const f of oyentes) f({ propio, llegados: ids });
}

/** `f` recibe { propio, llegados }. propio: el cambio se ha hecho aquí y hay que enviarlo. */
export const alCambiar = (f) => oyentes.add(f);

// Otra pestaña de este mismo navegador ha cambiado los datos.
addEventListener('storage', (e) => {
  if (e.key !== CLAVE) return;
  estado = cargar();
  avisar(false);
});

export const leerEstado = () => estado;
export const datos = () => estado.local;
export const hayPendientes = () => !iguales(estado.local, estado.base);

const todas = () =>
  Object.entries(estado.local.listas)
    .map(([id, l]) => ({ id, ...l }))
    .sort((a, b) => (a.creada ?? 0) - (b.creada ?? 0));

/** Las tiendas. */
export const listas = () => todas().filter((l) => !l.futura);

// La lista de Futuras que hay de entrada. No se guarda hasta que se cambia: si se le pone otro
// nombre o color o, al eliminarla, como `oculta`.
const VARIOS = { nombre: 'Varios', futura: true, creada: 0 };

/** Las listas de Futuras. Siempre hay al menos una, y ninguna con artículos se queda sin verse. */
export function futuras() {
  const propias = todas().filter((l) => l.futura && !(l.oculta && !articulosDe(l.id).length));
  const falta = !propias.length || !estado.local.listas[FUTURAS];
  return falta ? [{ id: FUTURAS, ...VARIOS }, ...propias] : propias;
}

export const buscarLista = (id) => [...listas(), ...futuras()].find((l) => l.id === id);

export const articulosDe = (lista) =>
  Object.entries(estado.local.articulos)
    .filter(([, a]) => a.lista === lista)
    .sort(porOrden)
    .map(([id, a]) => ({ id, ...a }));

function cambiar(f) {
  const local = structuredClone(estado.local);
  f(local);
  guardar({ local });
  avisar(true);
}

export const nuevoId = () =>
  Date.now().toString(36) + crypto.getRandomValues(new Uint32Array(1))[0].toString(36);

/** `futura`: es una lista de Futuras y no una tienda. Si ya hay una con ese nombre, devuelve esa. */
export function crearLista(nombre, color = '', futura = false) {
  const limpio = nombre.trim();
  const existente = (futura ? futuras() : listas()).find((l) => normal(l.nombre) === normal(limpio));
  if (existente) {
    if (color) editarLista(existente.id, { color });
    return existente.id;
  }
  const id = nuevoId();
  cambiar((d) => (d.listas[id] = limpiar({ nombre: limpio, color, futura, creada: Date.now() })));
  return id;
}

export function editarLista(id, campos) {
  const antes = estado.local.listas[id] ?? (id === FUTURAS && VARIOS);
  if (!antes) return; // La acaba de borrar otra persona.
  cambiar((d) => (d.listas[id] = limpiar({ ...antes, ...campos, oculta: false })));
}

/** Devuelve lo borrado, listo para pasárselo a `restaurar`. */
export function borrarLista(id) {
  const borrado = { listas: { [id]: estado.local.listas[id] ?? VARIOS }, articulos: {} };
  for (const [clave, a] of Object.entries(estado.local.articulos)) {
    if (a.lista === id) borrado.articulos[clave] = a;
  }
  cambiar((d) => {
    if (id === FUTURAS) d.listas[id] = { ...VARIOS, oculta: true };
    else delete d.listas[id];
    for (const clave of Object.keys(borrado.articulos)) delete d.articulos[clave];
  });
  return borrado;
}

/** Si ya estaba en la lista no lo repite: lo recupera de «Comprado» o devuelve el que hay. */
export function anadir(lista, texto, extra = {}) {
  const limpio = texto.trim();
  const repetido =
    !extra.foto && !extra.nota && articulosDe(lista).find((a) => normal(a.texto) === normal(limpio));
  if (repetido) {
    if (repetido.hecho) editar(repetido.id, { hecho: false });
    return repetido.id;
  }
  const id = nuevoId();
  cambiar((d) => (d.articulos[id] = nuevo(d, lista, limpio, extra)));
  return id;
}

const nuevo = (d, lista, texto, extra, creado = Date.now()) =>
  limpiar({ lista, texto, orden: sitioDe(d.habituales, lista, texto), ...extra, creado });

/** Añade varios de una vez. Devuelve { ids, deshacer }; los que ya estaban por comprar no cuentan. */
export function anadirVarios(lista, textos) {
  const antes = {};
  cambiar((d) => {
    const hay = new Map(articulosDe(lista).map((a) => [normal(a.texto), a.id]));
    textos.forEach((texto, i) => {
      const id = hay.get(normal(texto)) ?? nuevoId();
      if (d.articulos[id] && !d.articulos[id].hecho) return;
      antes[id] = d.articulos[id];
      d.articulos[id] = antes[id] ? limpiar({ ...antes[id], hecho: false }) : nuevo(d, lista, texto, {}, Date.now() + i);
      hay.set(normal(texto), id);
    });
  });
  const deshacer = () =>
    cambiar((d) => {
      for (const [id, a] of Object.entries(antes)) {
        if (a) d.articulos[id] = a;
        else delete d.articulos[id];
      }
    });
  return { ids: Object.keys(antes), deshacer };
}

/** `respaldo`: el artículo como estaba, por si alguien lo ha borrado mientras se editaba. */
export function editar(id, campos, respaldo = {}) {
  estado.nuevos = estado.nuevos.filter((n) => n !== id); // Si se toca, es que se ha visto.
  cambiar((d) => {
    const antes = d.articulos[id] ?? respaldo;
    d.articulos[id] = limpiar({ ...antes, ...campos });
    // En otra lista, el sitio que tuviera en la anterior no vale.
    if (campos.lista) d.articulos[id] = limpiar({ ...d.articulos[id], orden: sitioDe(d.habituales, campos.lista, d.articulos[id].texto) });
  });
}

/** Pone un artículo justo detrás de otro, o el primero si `anterior` es null. */
export const mover = (id, anterior) => cambiar((d) => colocar(d, id, anterior));

export const esNuevo = (id) => estado.nuevos.includes(id);

/** Da por visto lo que ha llegado de otros a esa lista, o a todas. */
export function darPorVisto(lista) {
  const quedan = estado.nuevos.filter((id) => lista && estado.local.articulos[id]?.lista !== lista);
  if (quedan.length !== estado.nuevos.length) guardar({ nuevos: quedan });
}

export function borrarArticulos(ids) {
  const borrado = { listas: {}, articulos: {} };
  for (const id of ids) if (estado.local.articulos[id]) borrado.articulos[id] = estado.local.articulos[id];
  cambiar((d) => {
    for (const id of ids) delete d.articulos[id];
  });
  return borrado;
}

/** Quita lo comprado de una lista y lo recuerda, para sugerirlo la próxima vez. */
export function quitarComprado(lista) {
  const borrado = { listas: {}, articulos: {} };
  for (const [id, a] of Object.entries(estado.local.articulos)) {
    if (a.lista === lista && a.hecho) borrado.articulos[id] = a;
  }
  cambiar((d) => {
    for (const [id, a] of Object.entries(borrado.articulos)) {
      delete d.articulos[id];
      recordar(d.habituales, id, a);
    }
  });
  return borrado;
}

/** Nombres de lo ya comprado, sin repetir y por orden alfabético. */
export function habituales() {
  const nombres = new Map(Object.values(estado.local.habituales).map((h) => [normal(h.texto), h.texto]));
  return [...nombres.values()].sort((a, b) => a.localeCompare(b, 'es'));
}

/** Deja de sugerir ese nombre, en todas las listas. */
export const olvidar = (nombre) =>
  cambiar((d) => {
    for (const [id, h] of Object.entries(d.habituales)) if (normal(h.texto) === normal(nombre)) delete d.habituales[id];
  });

export const restaurar = (borrado) =>
  cambiar((d) => {
    Object.assign(d.listas, borrado.listas);
    Object.assign(d.articulos, borrado.articulos);
  });

// --- Uso exclusivo de la sincronización ---

/** Prepara los datos para trabajar con `repo`. Si es el mismo de antes, no toca nada. */
export function prepararPara(repo, veniaDeOtro) {
  if (estado.repo === repo) return;
  // La lista del repositorio anterior sigue allí: no se mezcla con la nueva.
  const local = veniaDeOtro ? vacio() : estado.local;
  guardar({ ...inicial(), local, repo });
  avisar(false);
}

export function unirConRemoto(remoto) {
  guardar({ local: unirPorNombre(estado.local, remoto) });
  return estado.local;
}

/** Da por sincronizado `fusion`, conservando lo que se haya tocado desde `inicio`. */
export function asentar(inicio, fusion, rev) {
  const local = fusionar(inicio, estado.local, fusion);
  const hayNovedades = !iguales(local, estado.local);
  // Al unirse por primera vez llega la lista entera: ahí no hay nada que resaltar.
  const ids = estado.rev === null ? [] : llegados(estado.local, local);
  const enTienda = (a) => a && !a.hecho && !esFutura(local, a.lista);
  const nuevos = [...new Set([...estado.nuevos, ...ids])].filter((id) => enTienda(local.articulos[id]));
  guardar({ local, base: fusion, rev, nuevos });
  if (hayNovedades) avisar(false, ids);
}

export const guardarFotosPorBorrar = (fotosPorBorrar) => guardar({ fotosPorBorrar });
