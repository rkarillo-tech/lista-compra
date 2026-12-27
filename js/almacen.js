// Datos en este dispositivo. Todo se guarda aquí primero; la sincronización va detrás.

import { FUTURAS, esTienda, firmar, fusionar, fusionarCampos, iguales, limpiar, mismoRegistro, normal, novedades, unirPorNombre, vacio } from './fusion.js';
import { nombreConocido, recordar, recuerdo, sitioDe } from './habituales.js';
import { masDias, semanaDe } from './menu.js';
import { colocar, porOrden } from './orden.js';
import { enOrden } from './pasillos.js';
import { juntarCantidades } from './texto.js';

const CLAVE = 'compra:datos';
const PLATOS = 500; // Los que se guardan: más de medio año. Al pasarse, se olvidan los más antiguos.

// local: lo que se ve. base: lo último sincronizado. rev: null si nunca se ha sincronizado.
// nuevos: ids de lo que ha llegado de otro dispositivo y aquí aún no se ha visto.
const inicial = () => ({ local: vacio(), base: vacio(), rev: null, repo: null, fotosPorBorrar: {}, nuevos: [] });

let estado = cargar();
let yo = () => ''; // Cómo se llama quien usa este dispositivo.
export const firmarComo = (f) => (yo = f);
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
  const siguiente = { ...estado, ...cambios };
  localStorage.setItem(CLAVE, JSON.stringify(siguiente));
  estado = siguiente;
}

function avisar(propio, deOtros = []) {
  for (const f of oyentes) f({ propio, deOtros });
}

/** `f` recibe { propio, deOtros }. propio: el cambio se ha hecho aquí y hay que enviarlo. deOtros: como `novedades`. */
export const alCambiar = (f) => oyentes.add(f);

// Otra pestaña de este mismo navegador ha cambiado los datos.
addEventListener('storage', (e) => {
  if (e.key !== CLAVE && e.key !== null) return;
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
export const listas = () => todas().filter((l) => !l.futura && !l.modelo);

/** Las listas modelo: lo que se compra siempre junto, para añadirlo de una vez a otra lista. */
export const modelos = () => todas().filter((l) => l.modelo);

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

function cambiar(f, nuevos = estado.nuevos) {
  const local = structuredClone(estado.local);
  f(local);
  firmar(estado.local, local, estado.base, yo());
  guardar({ local, nuevos });
  avisar(true);
}

/** Como `cambiar`, pero devuelve una función que deja como estaba lo que haya tocado, y nada más. */
function cambiarConVuelta(f) {
  const antes = estado.local;
  cambiar(f);
  const despues = estado.local;
  return () => cambiar((d) => {
    for (const mapa of ['articulos', 'listas', 'menu']) {
      for (const id of new Set([...Object.keys(antes[mapa]), ...Object.keys(despues[mapa])])) {
        const previo = antes[mapa][id];
        const aplicado = despues[mapa][id];
        const actual = d[mapa][id];
        if (mismoRegistro(previo ?? {}, aplicado ?? {})) continue;
        // Conserva las ediciones y los borrados posteriores, también los de otro dispositivo.
        if (previo && aplicado && actual) d[mapa][id] = fusionarCampos(aplicado, actual, previo);
        else if (previo && !aplicado && !actual) d[mapa][id] = previo;
        else if (!previo && actual && mismoRegistro(actual, aplicado)) {
          if (mapa === 'listas' && Object.values(d.articulos).some((a) => a.lista === id)) continue;
          delete d[mapa][id];
        }
      }
    }
  });
}

export const nuevoId = () =>
  Date.now().toString(36) + crypto.getRandomValues(new Uint32Array(1))[0].toString(36);

/** `futura`: es una lista de Futuras y no una tienda. Si ya hay una con ese nombre, devuelve esa. */
export function crearLista(nombre, color = '', futura = false, agrupar = false) {
  const limpio = nombre.trim();
  const existente = (futura ? futuras() : listas()).find((l) => normal(l.nombre) === normal(limpio));
  if (existente) {
    if (color || agrupar) editarLista(existente.id, limpiar({ color, agrupar }));
    return existente.id;
  }
  const id = nuevoId();
  cambiar((d) => (d.listas[id] = limpiar({ nombre: limpio, color, futura, agrupar, creada: Date.now() })));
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

/** Pone un pasillo justo detrás de otro en el recorrido de una tienda, o el primero si `anterior` es null. */
export function moverPasillo(lista, pasillo, anterior) {
  const orden = enOrden(estado.local.listas[lista]?.pasillos).filter((p) => p !== pasillo);
  orden.splice(orden.indexOf(anterior) + 1, 0, pasillo);
  editarLista(lista, { pasillos: orden.join() });
}

/** Si ya estaba en la lista no lo repite: lo recupera de «Comprado» o devuelve el que hay, con la cantidad nueva. */
export function anadir(lista, texto, extra = {}) {
  const limpio = texto.trim();
  const repetido =
    !extra.foto && !extra.nota && articulosDe(lista).find((a) => normal(a.texto) === normal(limpio));
  if (repetido) {
    const cantidad = extra.cantidad || repetido.cantidad;
    if (repetido.hecho || cantidad !== repetido.cantidad) editar(repetido.id, { hecho: false, cantidad });
    return repetido.id;
  }
  const id = nuevoId();
  cambiar((d) => (d.articulos[id] = nuevo(d, lista, limpio, extra)));
  return id;
}

const nuevo = (d, lista, texto, extra, creado = Date.now()) =>
  limpiar({ lista, texto, ...recuerdo(d.habituales, lista, texto), ...extra, creado });

/** Añade varios de una vez, cada uno con su `texto` y lo demás que lleve. Devuelve { ids, deshacer }; los que ya estaban por comprar no cuentan. */
export function anadirVarios(lista, elementos) {
  const ids = [];
  const deshacer = cambiarConVuelta((d) => {
    const hay = new Map(articulosDe(lista).map((a) => [normal(a.texto), a.id]));
    elementos.map(limpiar).forEach(({ texto, ...extra }, i) => {
      const id = hay.get(normal(texto)) ?? nuevoId();
      const antes = d.articulos[id];
      if (antes && !antes.hecho) return;
      ids.push(id);
      d.articulos[id] = antes ? limpiar({ ...antes, ...extra, hecho: false }) : nuevo(d, lista, texto, extra, Date.now() + i);
      hay.set(normal(texto), id);
    });
  });
  return { ids, deshacer };
}

// La foto no: ocuparía sitio otra vez.
const paraRepetir = ({ texto, cantidad, nota, precio, pasillo }) => ({ texto, cantidad, nota, precio, pasillo });

/** Añade a una lista lo de un modelo, con el último precio pagado en ella si se conoce. */
export const usarModelo = (modelo, lista) =>
  anadirVarios(lista, articulosDe(modelo).map((a) => ({ ...paraRepetir(a), precio: recuerdo(estado.local.habituales, lista, a.texto).precio ?? a.precio })));

/** Guarda como modelo todo lo que hay en una lista. Si ya hay uno con ese nombre, lo cambia. Devuelve cómo deshacerlo. */
export function guardarModelo(nombre, lista) {
  const limpio = nombre.trim();
  const id = modelos().find((m) => normal(m.nombre) === normal(limpio))?.id ?? nuevoId();
  return cambiarConVuelta((d) => {
    d.listas[id] ??= { nombre: limpio, modelo: true, creada: Date.now() };
    for (const a of articulosDe(id)) delete d.articulos[a.id];
    articulosDe(lista).forEach((a, i) => (d.articulos[nuevoId()] = limpiar({ lista: id, ...paraRepetir(a), creado: Date.now() + i })));
  });
}

// --- Menú ---

export const platos = () =>
  Object.entries(estado.local.menu)
    .map(([id, p]) => ({ id, ...p }))
    .sort((a, b) => (a.creado ?? 0) - (b.creado ?? 0) || (a.id < b.id ? -1 : 1));

/** Sin `id`, es uno nuevo. `respaldo`: como estaba, por si alguien lo ha quitado mientras se editaba. Devuelve cómo deshacerlo. */
export const ponerPlato = (id, campos, respaldo = {}) => cambiarConVuelta((d) => {
  d.menu[id ?? nuevoId()] = limpiar({ creado: Date.now(), ...(d.menu[id] ?? respaldo), ...campos });
  olvidarPlatos(d.menu);
});

function olvidarPlatos(menu) {
  const deReciente = Object.keys(menu).sort((a, b) => (menu[a].dia < menu[b].dia ? 1 : -1));
  for (const sobra of deReciente.slice(PLATOS)) delete menu[sobra];
}

/** Devuelve cómo deshacerlo. */
export const quitarPlato = (id) => cambiarConVuelta((d) => delete d.menu[id]);

/** Repite en la semana que empieza ese lunes lo de la anterior. Devuelve cómo deshacerlo. */
export const repetirSemana = (lunes) => cambiarConVuelta((d) => {
  const anterior = new Set(semanaDe(masDias(lunes, -7)));
  platos().filter((p) => anterior.has(p.dia)).forEach(({ id, repasado, ...p }, i) => {
    d.menu[nuevoId()] = { ...p, dia: masDias(p.dia, 7), creado: Date.now() + i };
  });
  olvidarPlatos(d.menu);
});

/**
 * Añade ingredientes a una tienda, sumando la cantidad si ya estaban por comprar, y apunta que los de
 * esos platos ya están repasados. Devuelve cómo deshacerlo.
 */
export const pasarALaCompra = (lista, ingredientes, idsPlatos) =>
  cambiarConVuelta((d) => {
    const hay = new Map();
    for (const a of articulosDe(lista)) {
      if (!a.hecho || !hay.has(normal(a.texto))) hay.set(normal(a.texto), a.id);
    }
    ingredientes.forEach(({ texto, cantidad }, i) => {
      const nombre = nombreConocido(d, lista, texto);
      // Puede estar en los pendientes y también entre los ya repasados que se han vuelto a marcar.
      const id = hay.get(normal(nombre)) ?? nuevoId();
      hay.set(normal(nombre), id);
      const antes = d.articulos[id];
      if (!antes) d.articulos[id] = nuevo(d, lista, nombre, { cantidad }, Date.now() + i);
      else {
        // En la lista, una unidad se muestra sin cantidad. No se convierte en un kilo o un litro.
        const unidades = [antes.cantidad, cantidad].every((c) => !c || /^\d+$/.test(c));
        if (!antes.hecho) cantidad = unidades
          ? juntarCantidades(antes.cantidad || '1', cantidad || '1')
          : juntarCantidades(antes.cantidad, cantidad);
        d.articulos[id] = limpiar({ ...antes, hecho: false, cantidad });
      }
    });
    for (const id of idsPlatos) if (d.menu[id]) d.menu[id].repasado = d.menu[id].ingredientes;
  });

// --- Cambios en artículos ---

/** `respaldo`: el artículo como estaba, por si alguien lo ha borrado mientras se editaba. */
export function editar(id, campos, respaldo = {}) {
  const nuevos = estado.nuevos.filter((n) => n !== id); // Si se toca, es que se ha visto.
  cambiar((d) => {
    const antes = d.articulos[id] ?? respaldo;
    d.articulos[id] = limpiar({ ...antes, ...campos });
    // En otra lista, el sitio que tuviera en la anterior no vale.
    if (campos.lista) d.articulos[id] = limpiar({ ...d.articulos[id], orden: sitioDe(d.habituales, campos.lista, d.articulos[id].texto) });
  }, nuevos);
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

/** Quita lo comprado de una lista. Si es de una tienda lo recuerda, para sugerirlo la próxima vez. */
export function quitarComprado(lista) {
  const borrado = { listas: {}, articulos: {} };
  for (const [id, a] of Object.entries(estado.local.articulos)) {
    if (a.lista === lista && a.hecho) borrado.articulos[id] = a;
  }
  cambiar((d) => {
    for (const [id, a] of Object.entries(borrado.articulos)) {
      delete d.articulos[id];
      if (esTienda(d, lista)) recordar(d.habituales, id, a);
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

/** Da por sincronizado `fusion`, conservando lo que se haya tocado desde `inicio`. */
export function asentar(inicio, fusion, rev, primeraDescarga) {
  // Hasta que se guarda con éxito, la tienda local conserva su nombre y su identificador.
  const actual = primeraDescarga ? unirPorNombre(estado.local, primeraDescarga) : estado.local;
  const local = fusionar(inicio, actual, fusion);
  const hayNovedades = !iguales(local, estado.local);
  // Al unirse por primera vez llega la lista entera: ahí no hay nada que resaltar. Y lo que viene
  // firmado con el mismo nombre lo ha hecho la misma persona, en otro de sus dispositivos.
  const deOtros = estado.rev === null ? [] : novedades(estado.local, local).filter(({ de }) => !de || normal(de) !== normal(yo() ?? ''));
  const llegados = deOtros.filter((n) => n.nuevo && !n.plato).map((n) => n.id);
  const enTienda = (a) => a && !a.hecho && esTienda(local, a.lista);
  const nuevos = [...new Set([...estado.nuevos, ...llegados])].filter((id) => enTienda(local.articulos[id]));
  guardar({ local, base: fusion, rev, nuevos });
  if (hayNovedades) avisar(false, deOtros);
}

export const guardarFotosPorBorrar = (fotosPorBorrar) => guardar({ fotosPorBorrar });
