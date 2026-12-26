// Datos en este dispositivo. Todo se guarda aquí primero; la sincronización va detrás.

import { fusionar, iguales, limpiar, normal, unirPorNombre, vacio } from './fusion.js';
import { recordar } from './habituales.js';

const CLAVE = 'compra:datos';

// local: lo que se ve. base: lo último sincronizado. rev: null si nunca se ha sincronizado.
const inicial = () => ({ local: vacio(), base: vacio(), rev: null, repo: null, fotosPorBorrar: {} });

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

function avisar(propio) {
  for (const f of oyentes) f({ propio });
}

/** `f` recibe { propio }: true si el cambio se ha hecho aquí y hay que enviarlo. */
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

export const listas = () =>
  Object.entries(estado.local.listas)
    .map(([id, l]) => ({ id, ...l }))
    .sort((a, b) => (a.creada ?? 0) - (b.creada ?? 0));

export const articulosDe = (lista) =>
  Object.entries(estado.local.articulos)
    .filter(([, a]) => a.lista === lista)
    .map(([id, a]) => ({ id, ...a }))
    .sort((a, b) => (a.creado ?? 0) - (b.creado ?? 0));

function cambiar(f) {
  const local = structuredClone(estado.local);
  f(local);
  guardar({ local });
  avisar(true);
}

export const nuevoId = () =>
  Date.now().toString(36) + crypto.getRandomValues(new Uint32Array(1))[0].toString(36);

export function crearLista(nombre) {
  const limpio = nombre.trim();
  const existente = listas().find((l) => normal(l.nombre) === normal(limpio));
  if (existente) return existente.id;
  const id = nuevoId();
  cambiar((d) => (d.listas[id] = { nombre: limpio, creada: Date.now() }));
  return id;
}

export const renombrarLista = (id, nombre) =>
  cambiar((d) => (d.listas[id] = { ...d.listas[id], nombre: nombre.trim() }));

/** Devuelve lo borrado, listo para pasárselo a `restaurar`. */
export function borrarLista(id) {
  const borrado = { listas: { [id]: estado.local.listas[id] }, articulos: {} };
  for (const [clave, a] of Object.entries(estado.local.articulos)) {
    if (a.lista === id) borrado.articulos[clave] = a;
  }
  cambiar((d) => {
    delete d.listas[id];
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
  cambiar((d) => (d.articulos[id] = limpiar({ lista, texto: limpio, ...extra, creado: Date.now() })));
  return id;
}

/** `respaldo`: el artículo como estaba, por si alguien lo ha borrado mientras se editaba. */
export const editar = (id, campos, respaldo = {}) =>
  cambiar((d) => (d.articulos[id] = limpiar({ ...(d.articulos[id] ?? respaldo), ...campos })));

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
  guardar({ local, base: fusion, rev });
  if (hayNovedades) avisar(false);
}

export const guardarFotosPorBorrar = (fotosPorBorrar) => guardar({ fotosPorBorrar });
