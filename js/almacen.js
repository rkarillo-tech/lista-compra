// Datos en este dispositivo. Todo se guarda aquí primero; la sincronización va detrás.

import { abre, abrir, cerrar, claveDe, deLista } from './candado.js';
import { FUTURAS, camposDePartes, compartido, esDeAqui, esNota, esTienda, firmar, fusionar, fusionarCampos, fusionarMapa, idDeAqui, iguales, limpiar, mismoRegistro, normal, novedades, partesDe, soloDeAqui, unirPorNombre, vacio } from './fusion.js';
import { nombreConocido, recordar, recuerdo, sitioDe } from './habituales.js';
import { PLATOS, masDias, semanaDe } from './menu.js';
import { colocar, porOrden } from './orden.js';
import * as cubo from './papelera.js';
import { enOrden } from './pasillos.js';
import { juntarCantidades } from './texto.js';

const CLAVE = 'compra:datos';

// local: lo que se ve, también lo que es solo de este dispositivo y no se envía. base: lo último sincronizado. rev: null si nunca se ha sincronizado.
// nuevos: ids de lo que ha llegado de otro dispositivo y aquí aún no se ha visto.
// claves: las de las listas con contraseña que aquí se han abierto; candado -> clave.
// sueltos: lista -> artículos cambiados aquí que esperan a que se abra, porque le han puesto otra contraseña.
// sueltosBase: lista -> esos artículos y los quitados, como estaban antes, para juntarlos con lo que haya al abrirla.
// papelera: lo borrado hace poco. Cómo es, en papelera.js.
// sello: cambia cada vez que se guarda. previos: los de antes, para notar si dos pestañas han guardado a la vez.
const inicial = () => ({ local: vacio(), base: vacio(), rev: null, repo: null, fotosPorBorrar: {}, nuevos: [], claves: {}, sueltos: {}, sueltosBase: {}, papelera: [], sello: '', previos: [] });

const RECIENTES = 30;
const recientes = new Map(); // sello -> cómo estaba `local`, de lo último que ha habido aquí.
let escrito; // El texto que hay guardado, para notar si lo ha cambiado otra pestaña.
let estado = cargar();
let yo = () => ''; // Cómo se llama quien usa este dispositivo.
export const firmarComo = (f) => (yo = f);
const oyentes = new Set();

const esMio = (e) => esDeAqui(e.tipo === 'lista' ? e.id : e.lista); // Una entrada de la papelera de algo que es solo de aquí.

/**
 * Lo que es solo de este dispositivo se guarda aparte, en `aqui`. Puede haber otra pestaña abierta con una versión
 * anterior, que no sabe distinguirlo y lo enviaría: así lo conserva, pero no lo ve.
 */
function aTexto({ local, papelera, ...resto }) {
  const mio = soloDeAqui(local);
  const claves = clavesEnUso(resto.claves, papelera.filter(esMio), mio);
  const aqui = { ...mio, papelera: papelera.filter(esMio), claves };
  return JSON.stringify({ ...resto, local: compartido(local), papelera: papelera.filter((e) => !esMio(e)), aqui });
}

function deTexto(texto) {
  const { aqui, ...guardado } = { ...inicial(), ...JSON.parse(texto) };
  // Lo guardado por una versión anterior puede no tener todos los apartados.
  const local = { ...vacio(), ...guardado.local };
  if (!aqui) return { ...guardado, local };
  for (const mapa of ['listas', 'articulos', 'habituales']) local[mapa] = { ...local[mapa], ...aqui[mapa] };
  return { ...guardado, local, papelera: [...guardado.papelera, ...aqui.papelera], claves: { ...guardado.claves, ...aqui.claves } };
}

function cargar() {
  escrito = localStorage.getItem(CLAVE);
  try {
    const guardado = deTexto(escrito);
    const { local } = guardado;
    return { ...guardado, base: { ...vacio(), ...guardado.base }, papelera: cubo.revisar(guardado.papelera, local) };
  } catch {
    return inicial();
  }
}

export class ErrorSinSitio extends Error {}

function guardar(cambios) {
  let siguiente = { ...estado, ...cambios, sello: nuevoId(), previos: [estado.sello, ...(cambios.previos ?? estado.previos)].slice(0, RECIENTES) };
  const cabe = () => {
    const texto = aTexto(siguiente);
    try {
      localStorage.setItem(CLAVE, texto);
    } catch {
      return false;
    }
    escrito = texto;
    return true;
  };
  if (!cabe()) {
    siguiente = { ...siguiente, papelera: [] }; // Es lo primero que sobra.
    if (!cabe()) throw new ErrorSinSitio('No se ha guardado: no queda sitio en este dispositivo.');
  }
  recordarPerdidas(estado, siguiente);
  estado = siguiente;
  apuntarReciente();
}

function apuntarReciente() {
  recientes.set(estado.sello, estado.local);
  if (recientes.size > RECIENTES) recientes.delete(recientes.keys().next().value);
}

// Las listas que han dejado de existir desde que se abrió la aplicación: id -> { lista, clave }. Si luego se guarda
// algo suyo, por una ficha que estaba abierta o al deshacer, la lista vuelve como era. Sobre todo, con su contraseña.
const perdidas = new Map();

function recordarPerdidas(antes, despues) {
  for (const id of Object.keys(despues.local.listas)) perdidas.delete(id);
  for (const [id, { cerrada, ...lista }] of Object.entries(antes.local.listas)) {
    if (!despues.local.listas[id]) perdidas.set(id, { lista, clave: cerrada ? undefined : antes.claves[lista.candado] });
  }
}

/** Dónde está ahora una lista que se compartía y ha pasado a ser solo de aquí. */
const mudadaDe = (d, id) => (d.listas[id] ? undefined : Object.keys(d.listas).find((l) => d.listas[l].venia === id));

/** Devuelve las claves que hacen falta además de las que hay. */
function revivirListas(d) {
  const claves = {};
  for (const [id, a] of Object.entries(d.articulos)) {
    // Una ficha abierta en otra pestaña, o al deshacer: que no vuelva a compartirse.
    const mudada = a.lista !== FUTURAS && mudadaDe(d, a.lista);
    if (mudada) {
      d.articulos[id] = { ...a, lista: mudada };
      continue;
    }
    const perdida = perdidas.get(a.lista);
    if (a.lista === FUTURAS || d.listas[a.lista] || !perdida) continue;
    if (perdida.lista.candado && !perdida.clave) delete d.articulos[id]; // No se puede cifrar, y a la vista no puede quedar.
    else d.listas[a.lista] = perdida.lista;
  }
  for (const [id, { candado, cerrada }] of Object.entries(d.listas)) {
    if (candado && !cerrada && !estado.claves[candado] && perdidas.get(id)?.clave) claves[candado] = perdidas.get(id).clave;
  }
  return claves;
}

/** También las de listas recién eliminadas: si otra persona las hace volver, aquí siguen abiertas. */
export const clavesConocidas = () => ({
  ...Object.fromEntries([...perdidas.values()].filter(({ clave }) => clave).map(({ lista, clave }) => [lista.candado, clave])), ...estado.claves,
});

/** Si esa lista tiene contraseña, aunque la acaben de eliminar. */
export const tieneCandado = (id) => Boolean((estado.local.listas[id] ?? perdidas.get(id)?.lista)?.candado);

/** Las claves de las listas que hay, y de lo que falta por cifrar en la papelera. Las de contraseñas anteriores no se quedan en el dispositivo. */
function clavesEnUso(claves, papelera, ...partes) {
  const usadas = new Set(partes.flatMap((d) => Object.values(d.listas).filter((l) => !l.cerrada).map((l) => l.candado)));
  for (const e of papelera) usadas.add(cubo.porSellar(e, partes[0]));
  return Object.fromEntries(Object.entries(claves).filter(([candado]) => usadas.has(candado)));
}

function avisar(propio, deOtros = []) {
  for (const f of oyentes) f({ propio, deOtros });
}

/** `f` recibe { propio, deOtros }. propio: el cambio se ha hecho aquí y hay que enviarlo. deOtros: como `novedades`. */
export const alCambiar = (f) => oyentes.add(f);

// Otra pestaña de este mismo navegador ha cambiado los datos.
addEventListener('storage', (e) => {
  if (e.key !== CLAVE && e.key !== null) return;
  avisar(releer(localStorage.getItem(CLAVE)));
});

/** El aviso de que otra pestaña ha guardado puede llegar tarde: antes de guardar nada se mira, para no pisar lo suyo. */
export function ponerAlDia() {
  const guardado = localStorage.getItem(CLAVE);
  if (guardado !== null) releer(guardado); // Si el navegador lo ha borrado, vale lo que hay aquí y se vuelve a guardar.
}

/** Devuelve si ha habido que juntarlo con lo que había aquí. */
function releer(guardado) {
  if (guardado === escrito) return false;
  const antes = estado;
  estado = cargar();
  const cambios = juntarPestanas(antes, estado);
  if (antes.repo === estado.repo) recordarPerdidas(antes, estado);
  else perdidas.clear();
  apuntarReciente();
  if (cambios) guardar(cambios);
  return Boolean(cambios);
}

/**
 * Si la otra pestaña ha guardado sin haber visto lo último de esta, lo que hay que guardar para que no se pierda
 * nada de ninguna de las dos. Si lo suyo ya cuenta con lo de aquí, que es lo normal, null.
 */
function juntarPestanas(mio, suyo) {
  if (!mio.sello || mio.repo !== suyo.repo || mio.sello === suyo.sello || suyo.previos.includes(mio.sello)) return null;
  const comun = suyo.previos.find((sello) => recientes.has(sello));
  const cerradas = (d) => JSON.stringify(Object.entries(d.local.listas).filter(([, l]) => l.cerrada).map(([id, l]) => id + l.candado).sort());
  if (!comun || cerradas(mio) !== cerradas(suyo)) return null; // Una acaba de abrir o cerrar una lista: vale lo último.
  const local = fusionar(recientes.get(comun), mio.local, suyo.local);
  if (iguales(local, suyo.local)) return null;
  const { base, rev } = (mio.rev ?? -1) > (suyo.rev ?? -1) ? mio : suyo;
  return {
    local, base, rev,
    papelera: cubo.revisar([...mio.papelera, ...suyo.papelera], local),
    nuevos: [...new Set([...mio.nuevos, ...suyo.nuevos])].filter((id) => local.articulos[id]),
    claves: { ...mio.claves, ...suyo.claves },
    fotosPorBorrar: { ...mio.fotosPorBorrar, ...suyo.fotosPorBorrar },
    previos: [mio.sello, ...suyo.previos],
  };
}

export const leerEstado = () => estado;
export const datos = () => estado.local;
/** Lo que hay sin lo que es solo de este dispositivo: es lo único que puede salir de él. */
export const datosCompartidos = () => compartido(estado.local);
export const hayPendientes = () => !iguales(datosCompartidos(), estado.base);

/** Cuántas cosas se han cambiado aquí y aún no se han enviado: artículos, listas y platos. */
export function porEnviar() {
  const { base } = estado;
  const local = datosCompartidos();
  const distintos = (mapa) => [...new Set([...Object.keys(local[mapa]), ...Object.keys(base[mapa])])]
    .filter((id) => !local[mapa][id] || !base[mapa][id] || !mismoRegistro(local[mapa][id], base[mapa][id]));
  // Una nota se guarda en dos sitios, y es una sola cosa.
  const lista = (id) => (local.articulos[id] ?? base.articulos[id]).lista;
  const suma = ['articulos', 'listas', 'menu'].reduce((total, mapa) => total + distintos(mapa).length, 0);
  const repetidas = distintos('articulos').filter((id) => (local.articulos[id] ?? base.articulos[id]).cuerpo && distintos('listas').includes(lista(id))).length;
  return suma - repetidas || (hayPendientes() ? 1 : 0); // Solo han cambiado las sugerencias.
}

/** Lo cambiado aquí que no se puede enviar hasta escribir la contraseña nueva de su lista: [{ id, nombre, cuantos }]. */
export function retenidos() {
  const { sueltos, sueltosBase, local } = estado;
  return Object.keys({ ...sueltos, ...sueltosBase })
    .map((id) => ({ id, nombre: local.listas[id]?.nombre ?? 'Sin nombre', cuantos: Object.keys({ ...sueltos[id], ...sueltosBase[id] }).length }))
    .filter(({ cuantos }) => cuantos);
}

const todas = () =>
  Object.entries(estado.local.listas)
    .map(([id, l]) => ({ id, ...l, cerrada: Boolean(l.cerrada) }))
    .sort((a, b) => (a.creada ?? 0) - (b.creada ?? 0));

/** Las tiendas. `cerrada`: tiene contraseña y aquí no se ha abierto. */
export const listas = () => todas().filter((l) => !l.futura && !l.modelo);

/** Las listas modelo: lo que se compra siempre junto, para añadirlo de una vez a otra lista. */
export const modelos = () => todas().filter((l) => l.modelo);

// La lista de Futuras que hay de entrada. No se guarda hasta que se cambia: si se le pone otro
// nombre o color o, al eliminarla, como `oculta`.
const VARIOS = { nombre: 'Varios', futura: true, creada: 0 };

/** Las listas de Futuras. Siempre hay al menos una abierta, y ninguna con artículos se queda sin verse. */
export function futuras() {
  const propias = todas().filter((l) => l.futura && !l.apunte && !(l.oculta && !articulosDe(l.id).length));
  const falta = propias.every((l) => l.cerrada) || !estado.local.listas[FUTURAS];
  return falta ? [{ id: FUTURAS, ...VARIOS, cerrada: false }, ...propias] : propias;
}

/** Una tienda, una de Futuras o una nota. */
export const buscarLista = (id) => [...listas(), ...futuras(), ...todas().filter((l) => l.apunte)].find((l) => l.id === id);

/** Los de una lista cerrada no se saben: lo que haya añadido ahí una versión anterior, a la vista, tampoco cuenta. */
export const articulosDe = (lista) =>
  estado.local.listas[lista]?.cerrada ? [] : Object.entries(estado.local.articulos)
    .filter(([, a]) => a.lista === lista)
    .sort(porOrden)
    .map(([id, a]) => ({ id, ...a }));

/** `sinPapelera`: lo que desaparezca no se guarda en ella, porque solo se deshace algo recién añadido. */
function cambiar(f, otros, sinPapelera) {
  ponerAlDia();
  const local = structuredClone(estado.local);
  f(local);
  const claves = { ...estado.claves, ...otros?.claves, ...revivirListas(local) };
  firmar(estado.local, local, estado.base, yo());
  const papelera = cubo.revisar(sinPapelera ? estado.papelera : cubo.apuntar(estado.papelera, estado.local, local), local);
  guardar({ local, papelera, ...otros, claves });
  avisar(true);
}

/**
 * Como `cambiar`, pero devuelve una función que deja como estaba lo que haya tocado, y nada más.
 * `aPapelera`: lo que se quite al deshacer vuelve a la papelera, porque de ahí venía.
 */
function cambiarConVuelta(f, aPapelera = false) {
  ponerAlDia();
  const antes = estado.local;
  cambiar(f);
  const despues = estado.local;
  return () => cambiar((d) => {
    for (const mapa of ['articulos', 'listas', 'habituales', 'menu']) {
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
  }, undefined, !aPapelera);
}

export const nuevoId = (ahora = Date.now()) =>
  ahora.toString(36) + crypto.getRandomValues(new Uint32Array(1))[0].toString(36);

/** Para una lista o una nota. `aqui`: es solo de este dispositivo. */
export const nuevoIdDeLista = (aqui) => (aqui ? idDeAqui(nuevoId()) : nuevoId());

/** `futura`: es una lista de Futuras y no una tienda. Si ya hay una con ese nombre, devuelve esa; una que se comparte y otra que no, son dos. */
export function crearLista(nombre, color = '', futura = false, agrupar = false, aqui = false) {
  const limpio = nombre.trim();
  const existente = (futura ? futuras() : listas()).find((l) => !l.cerrada && esDeAqui(l.id) === aqui && normal(l.nombre) === normal(limpio));
  if (existente) {
    if (color || agrupar) editarLista(existente.id, limpiar({ color, agrupar }));
    return existente.id;
  }
  const id = nuevoIdDeLista(aqui);
  cambiar((d) => (d.listas[id] = limpiar({ nombre: limpio, color, futura, agrupar, creada: Date.now() })));
  return id;
}

/** Una lista que tiene contraseña desde el principio. Nunca existe sin ella. */
export function crearConCandado({ nombre, color = '', futura = false, agrupar = false, apunte = false, sinTitulo = false, aqui = false }, candado, clave) {
  const id = nuevoIdDeLista(aqui);
  cambiar((d) => (d.listas[id] = limpiar({ nombre: nombre.trim(), color, futura, agrupar, apunte, sinTitulo, creada: Date.now(), candado })), { claves: { ...estado.claves, [candado]: clave } });
  return id;
}

/**
 * Crea otra lista con lo mismo que hay en esa, todo por comprar. Si tiene contraseña, la nueva también, y la misma.
 * `fotosNuevas`: las fotos que tienen que ser otras -> cuáles. Devuelve { id, deshacer }.
 */
export function duplicarLista(id, fotosNuevas = {}) {
  const { cerrada, copia, venia, ...lista } = estado.local.listas[id] ?? VARIOS;
  const nueva = nuevoIdDeLista(esDeAqui(id));
  const hay = new Set(Object.values(estado.local.listas).map((l) => normal(l.nombre)));
  const nombre = (n) => {
    const final = n > 1 ? ` (copia ${n})` : ' (copia)';
    return lista.nombre.slice(0, 40 - final.length).trimEnd() + final;
  };
  let n = 1;
  while (hay.has(normal(nombre(n)))) n += 1;
  const deshacer = cambiarConVuelta((d) => {
    d.listas[nueva] = limpiar({ ...lista, nombre: nombre(n), creada: Date.now(), oculta: false });
    articulosDe(id).forEach(({ id: _, de, tocado, hecho, ...a }, i) => {
      const partes = camposDePartes(partesDe(a).map((p) => ({ ...p, hecha: false })));
      d.articulos[nuevoId()] = limpiar({ ...a, ...partes, lista: nueva, foto: fotosNuevas[a.foto] ?? a.foto, creado: Date.now() + i });
    });
  });
  return { id: nueva, deshacer };
}

/**
 * Una lista o una nota que se comparte pasa a ser solo de este dispositivo, o al revés (`aqui`). Todo cambia de id:
 * para los demás es como si se eliminara, y si a la vez alguien la estaba cambiando, lo suyo no se pierde.
 * `destino`: su id nuevo. `fotosNuevas`: cada foto -> una copia, porque la de antes se borra de GitHub. Devuelve si se ha podido.
 */
export function mudarLista(id, destino, fotosNuevas = {}) {
  ponerAlDia();
  const { venia, ...lista } = estado.local.listas[id] ?? (id === FUTURAS ? VARIOS : {});
  const suyos = articulosDe(id);
  if (!lista.nombre || lista.cerrada || suyos.some((a) => a.foto && !fotosNuevas[a.foto])) return false;
  const papelera = estado.papelera.map((e) => (e.tipo === 'articulo' && e.lista === id && !e.sellado ? { ...e, id: nuevoId(), lista: destino, registro: { ...e.registro, lista: destino } } : e));
  cambiar((d) => {
    if (id === FUTURAS) d.listas[id] = { ...VARIOS, oculta: true };
    else delete d.listas[id];
    d.listas[destino] = limpiar({ ...lista, creada: lista.creada || Date.now(), oculta: false, venia: esDeAqui(destino) && id });
    const cuerpo = suyos.find((a) => a.cuerpo);
    for (const a of suyos) {
      const { id: antes, ...registro } = a;
      delete d.articulos[antes];
      d.articulos[a === cuerpo ? `${destino}-n` : nuevoId()] = limpiar({ ...registro, lista: destino, foto: fotosNuevas[a.foto] });
    }
    // Al compartirla solo sale lo que se ve en ella: lo que se compró antes y ya no está, no.
    for (const [h, registro] of Object.entries(deLista(d.habituales, id))) {
      delete d.habituales[h];
      if (esDeAqui(destino)) d.habituales[nuevoId()] = { ...registro, lista: destino };
    }
  }, { papelera });
  return true;
}

export function editarLista(id, campos) {
  const antes = estado.local.listas[id] ?? (id === FUTURAS && VARIOS);
  if (!antes) return; // La acaba de borrar otra persona.
  cambiar((d) => (d.listas[id] = limpiar({ ...antes, ...campos, oculta: false })));
}

/** Devuelve lo borrado, listo para pasárselo a `restaurar`. */
export function borrarLista(id) {
  ponerAlDia();
  const borrado = { listas: { [id]: estado.local.listas[id] ?? VARIOS }, articulos: {} };
  for (const [clave, a] of Object.entries(estado.local.articulos)) {
    if (a.lista === id) borrado.articulos[clave] = a;
  }
  // De una tienda eliminada se siguen sugiriendo sus cosas en las demás; de una con contraseña, no: las verían todos. De una que es solo de aquí, tampoco.
  if (borrado.listas[id].candado || esDeAqui(id)) borrado.habituales = deLista(estado.local.habituales, id);
  cambiar((d) => {
    for (const clave of Object.keys(borrado.habituales ?? {})) delete d.habituales[clave];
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
    !extra.foto && !extra.nota && !partesDe(extra).length && articulosDe(lista).find((a) => normal(a.texto) === normal(limpio));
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
const paraRepetir = ({ texto, cantidad, nota, precio, pasillo, ...resto }) =>
  ({ texto, cantidad, nota, precio, pasillo, ...camposDePartes(partesDe(resto).map((p) => ({ ...p, hecha: false }))) });

/** Añade a una lista lo de un modelo, con el último precio pagado en ella si se conoce. */
export const usarModelo = (modelo, lista) =>
  anadirVarios(lista, articulosDe(modelo).map((a) => ({ ...paraRepetir(a), precio: recuerdo(estado.local.habituales, lista, a.texto).precio ?? a.precio })));

/** El modelo que se cambiaría al guardar uno con ese nombre desde esa lista: el de una que es solo de aquí, también es solo de aquí. */
export const modeloDe = (nombre, lista) => modelos().find((m) => esDeAqui(m.id) === esDeAqui(lista) && normal(m.nombre) === normal(nombre));

/** Guarda como modelo todo lo que hay en una lista. Si ya hay uno con ese nombre, lo cambia. Devuelve cómo deshacerlo. */
export function guardarModelo(nombre, lista) {
  const limpio = nombre.trim();
  const id = modeloDe(limpio, lista)?.id ?? nuevoIdDeLista(esDeAqui(lista));
  return cambiarConVuelta((d) => {
    d.listas[id] ??= { nombre: limpio, modelo: true, creada: Date.now() };
    for (const a of articulosDe(id)) delete d.articulos[a.id];
    articulosDe(lista).forEach((a, i) => (d.articulos[nuevoId()] = limpiar({ lista: id, ...paraRepetir(a), creado: Date.now() + i })));
  });
}

// --- Notas ---

export const NOTA = { nombre: 'Nota', futura: true, apunte: true, sinTitulo: true }; // Como se guarda una que aún no tiene título.

/**
 * { id, titulo, texto, foto, partes, fijada, candado, cerrada, creada, lista, cuerpo, demas }, o undefined si no existe.
 * Los tres últimos son como está guardada, para `guardarNota`. De una cerrada solo se sabe el título.
 */
export function leerNota(id) {
  if (!esNota(estado.local, id)) return undefined;
  const { cerrada, ...lista } = estado.local.listas[id];
  const suyos = articulosDe(id);
  const cuerpo = suyos.find((a) => a.cuerpo);
  // Una versión anterior enseña la nota como una lista de Futuras: lo que añada ahí se ve al final del texto.
  const demas = suyos.filter((a) => a !== cuerpo);
  const enTexto = (a) => (a.cuerpo ? a.nota : [a.texto, a.nota].filter(Boolean).join(': '));
  return {
    id, lista, cuerpo, demas: demas.map((a) => a.id),
    titulo: lista.sinTitulo ? '' : lista.nombre,
    texto: [cuerpo?.nota, ...demas.map(enTexto)].filter(Boolean).join('\n'),
    foto: cuerpo?.foto ?? demas.find((a) => a.foto)?.foto,
    partes: partesDe(cuerpo ?? {}),
    fijada: Boolean(lista.fijada), candado: lista.candado, cerrada: Boolean(cerrada), creada: lista.creada ?? 0,
  };
}

/** Primero las fijadas; de cada grupo, de la última a la primera. */
export const notas = () => Object.keys(estado.local.listas).map(leerNota).filter(Boolean)
  .sort((a, b) => b.fijada - a.fijada || b.creada - a.creada);

/**
 * Guarda una nota, nueva o no. `antes` es lo que dio `leerNota` al abrirla: solo se cambia lo que sea distinto, y si
 * entretanto otra persona ha escrito en ella, se junta. Devuelve si se ha podido: no, si ya no se podría cifrar.
 */
export function guardarNota(id, antes, { titulo, texto, foto, partes, fijada }) {
  ponerAlDia();
  const mudada = antes && mudadaDe(estado.local, id); // En otra pestaña ha pasado a ser solo de aquí.
  if (mudada) return guardarNota(mudada, { ...antes, cuerpo: antes.cuerpo && { ...antes.cuerpo, id: `${mudada}-n`, lista: mudada }, demas: [] }, { titulo, texto, foto, partes, fijada });
  const { id: idCuerpo = `${id}-n`, ...cuerpo } = antes?.cuerpo ?? {};
  const { sueltosBase } = estado;
  const candado = !estado.local.listas[id] && antes?.lista.candado;
  if (candado && !clavesConocidas()[candado]) return false;
  // Le han cambiado la contraseña con la nota abierta. Como en `editar`.
  const espera = !estado.local.articulos[idCuerpo] && estado.local.listas[id]?.cerrada;
  cambiar((d) => {
    const lista = antes?.lista ?? { ...NOTA, creada: Date.now() };
    const conCambios = limpiar({ ...lista, nombre: titulo || NOTA.nombre, sinTitulo: !titulo, fijada });
    d.listas[id] = d.listas[id] ? fusionarCampos(lista, conCambios, d.listas[id]) : conCambios;
    const sinPartes = Object.fromEntries(Object.entries(cuerpo).filter(([campo]) => !campo.startsWith('parte:')));
    const nuevoCuerpo = limpiar({ creado: Date.now(), ...sinPartes, lista: id, texto: NOTA.nombre, cuerpo: true, nota: texto, foto, ...camposDePartes(partes) });
    const actual = d.articulos[idCuerpo];
    d.articulos[idCuerpo] = actual ? fusionarCampos(cuerpo, nuevoCuerpo, actual) : nuevoCuerpo;
    for (const otro of antes?.demas ?? []) delete d.articulos[otro]; // Ya van en el texto.
  }, espera ? { sueltosBase: { ...sueltosBase, [id]: { [idCuerpo]: cuerpo, ...sueltosBase[id] } } } : undefined);
  return true;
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

function olvidarPlatos(menu, caben = PLATOS) {
  const deReciente = Object.keys(menu).sort((a, b) => (menu[a].dia < menu[b].dia ? 1 : -1));
  for (const sobra of deReciente.slice(Math.max(0, caben))) delete menu[sobra];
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
  ponerAlDia();
  const nuevos = estado.nuevos.filter((n) => n !== id); // Si se toca, es que se ha visto.
  // Le han cambiado la contraseña a su lista con la ficha abierta: para juntarlo luego hace falta saber cómo estaba.
  const { id: _, ...previo } = respaldo;
  const { sueltosBase } = estado;
  const espera = !estado.local.articulos[id] && estado.local.listas[previo.lista]?.cerrada;
  cambiar((d) => {
    const antes = d.articulos[id] ?? previo;
    d.articulos[id] = limpiar({ ...antes, ...campos });
    // En otra lista, el sitio que tuviera en la anterior no vale.
    if (campos.lista) d.articulos[id] = limpiar({ ...d.articulos[id], orden: sitioDe(d.habituales, campos.lista, d.articulos[id].texto) });
  }, { nuevos, ...(espera && { sueltosBase: { ...sueltosBase, [previo.lista]: { [id]: previo, ...sueltosBase[previo.lista] } } }) });
}

/** Marca una de las cosas que incluye un artículo, o la desmarca. */
export const marcarParte = ({ id, ...articulo }, parte, hecha) => editar(id, camposDePartes([{ ...parte, hecha }]), articulo);

/** Pone un artículo justo detrás de otro, o el primero si `anterior` es null. */
export const mover = (id, anterior) => cambiar((d) => colocar(d, id, anterior));

export const esNuevo = (id) => estado.nuevos.includes(id);

/** Da por visto lo que ha llegado de otros a esa lista, o a todas. */
export function darPorVisto(lista) {
  ponerAlDia();
  const quedan = estado.nuevos.filter((id) => lista && estado.local.articulos[id]?.lista !== lista);
  if (quedan.length !== estado.nuevos.length) guardar({ nuevos: quedan });
}

export function borrarArticulos(ids) {
  ponerAlDia();
  const borrado = { listas: {}, articulos: {} };
  for (const id of ids) if (estado.local.articulos[id]) borrado.articulos[id] = estado.local.articulos[id];
  cambiar((d) => {
    for (const id of ids) delete d.articulos[id];
  });
  return borrado;
}

/** Quita lo comprado de una lista. Si es de una tienda lo recuerda, para sugerirlo la próxima vez. */
export function quitarComprado(lista) {
  ponerAlDia();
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

/** Vuelve a poner lo borrado. Lo que ya haya vuelto, porque otra persona lo estaba cambiando, se queda como está. */
export const restaurar = (borrado) =>
  cambiar((d) => {
    for (const [id, lista] of Object.entries(borrado.listas)) if (!d.listas[id] || d.listas[id].oculta) d.listas[id] = lista;
    for (const mapa of ['articulos', 'habituales']) {
      for (const [id, registro] of Object.entries(borrado[mapa] ?? {})) d[mapa][id] ??= registro;
    }
  });

// --- Listas con contraseña ---

/**
 * Se la pone a una lista, o se la cambia. `fotosNuevas`: cada foto que ya tenía -> la misma, cifrada. Si falta
 * alguna no hace nada y devuelve null; si no, el id de la lista.
 */
export function ponerCandado(id, candado, clave, fotosNuevas = {}) {
  const lista = estado.local.listas[id] ?? VARIOS;
  const sinCifrar = (a) => !lista.candado && a.foto;
  if (articulosDe(id).some((a) => sinCifrar(a) && !fotosNuevas[a.foto])) return null;
  // La de Futuras que hay siempre no puede quedarse cerrada: lo suyo pasa a otra con el mismo nombre.
  const destino = id === FUTURAS ? nuevoId() : id;
  // Lo que ya se hubiera borrado de ella también se esconde cuando se cierre.
  const papelera = estado.papelera.map((e) => (e.tipo === 'articulo' && e.lista === id ? { ...e, lista: destino, registro: { ...e.registro, lista: destino } } : e));
  cambiar((d) => {
    if (id === FUTURAS) d.listas[id] = { ...VARIOS, oculta: true };
    d.listas[destino] = limpiar({ ...lista, creada: lista.creada || Date.now(), candado, oculta: false });
    for (const a of Object.values(d.articulos)) {
      if (a.lista !== id) continue;
      a.lista = destino;
      if (sinCifrar(a)) a.foto = fotosNuevas[a.foto];
    }
  }, { papelera, claves: { ...estado.claves, [candado]: clave } });
  return destino;
}

/** Deja de tener contraseña: vuelven a verla todos. Tiene que estar abierta: sin la contraseña no se puede leer. */
export function quitarCandado(id) {
  if (!buscarLista(id)?.cerrada) cambiar((d) => delete d.listas[id]?.candado);
}

/** Cambia cómo están guardados `local`, `base` y `papelera`, no lo que dicen. Si entretanto cambian, vuelve a empezar. */
async function rehacer(f) {
  for (;;) {
    ponerAlDia();
    const { local, base, papelera } = estado;
    const cambios = await f(local, base, papelera);
    ponerAlDia();
    if (local !== estado.local || base !== estado.base || papelera !== estado.papelera) continue;
    if (cambios) guardar(cambios);
    return Boolean(cambios);
  }
}

/** Abre una lista en este dispositivo. Devuelve si la contraseña es la suya. */
export async function abrirLista(id, contrasena) {
  const { candado, cerrada } = estado.local.listas[id] ?? {};
  if (!cerrada) return true; // Entretanto la han borrado, o le han quitado la contraseña.
  const clave = await claveDe(candado, contrasena);
  if (!(await abre({ cerrada }, clave))) return false;
  await rehacer(async (local, base, papelera) => {
    const claves = { ...estado.claves, [candado]: clave };
    const [{ datos: abierto }, { datos: baseAbierta }] = [await abrir(local, claves, local), await abrir(base, claves, base)];
    ponerSueltos(abierto.articulos, id, abierto.articulos);
    return { local: abierto, base: baseAbierta, papelera: cubo.revisar(await cubo.abrirSellados(papelera, candado, clave), abierto), claves, ...sinSueltos(id) };
  });
  avisar(true);
  return true;
}

/** Junta en `destino` lo que esperaba a que se abriera esa lista con lo que hay ahora en ella, `actuales`. */
function ponerSueltos(destino, lista, actuales) {
  const [suyos, antes] = [estado.sueltos[lista] ?? {}, estado.sueltosBase[lista] ?? {}];
  const ids = Object.keys({ ...suyos, ...antes });
  const ahora = Object.fromEntries(ids.filter((id) => actuales[id]?.lista === lista).map((id) => [id, actuales[id]]));
  const juntos = fusionarMapa(antes, suyos, ahora);
  for (const id of ids) {
    if (juntos[id]) destino[id] = juntos[id];
    else if (destino[id]?.lista === lista) delete destino[id];
  }
  return ahora;
}

function sinSueltos(lista) {
  const [{ [lista]: _, ...sueltos }, { [lista]: __, ...sueltosBase }] = [estado.sueltos, estado.sueltosBase];
  return { sueltos, sueltosBase };
}

/** La cierra en este dispositivo: para verla habrá que escribir la contraseña. Devuelve sus fotos o, si no lo hace porque tiene cambios sin enviar, null. */
export async function cerrarLista(id) {
  const { candado } = estado.local.listas[id];
  let fotos;
  const hecho = await rehacer(async (local, base, papelera) => {
    const suyas = Object.keys(local.listas).filter((l) => local.listas[l].candado === candado);
    fotos = Object.values(local.articulos).filter((a) => a.foto && suyas.includes(a.lista)).map((a) => a.foto);
    const cambiada = (l) => {
      const [aqui, enviado] = [local, base].map((d) => (
        { ...vacio(), listas: { l: { candado: d.listas[l]?.candado } }, articulos: deLista(d.articulos, l), habituales: deLista(d.habituales, l) }));
      return !iguales(aqui, enviado);
    };
    if (estado.rev !== null && suyas.some((l) => !esDeAqui(l) && cambiada(l))) return null;
    const { [candado]: _, ...claves } = estado.claves;
    const [cerrado, baseCerrada] = [await cerrar(local, estado.claves, suyas), await cerrar(base, estado.claves, suyas)];
    const tirado = await cubo.sellar(papelera, estado.claves, (e) => (e.tipo === 'articulo' && !e.sellado && suyas.includes(e.lista) ? candado : cubo.porSellar(e, local)));
    fotos = [...new Set([...fotos, ...tirado.fotos])];
    return { local: cerrado, base: baseCerrada, papelera: tirado.papelera, claves: clavesEnUso(claves, [], cerrado, baseCerrada), nuevos: estado.nuevos.filter((n) => cerrado.articulos[n]) };
  });
  if (!hecho) return null;
  for (const [perdida, { lista }] of perdidas) if (lista.candado === candado) perdidas.delete(perdida);
  avisar(false);
  return fotos;
}

/**
 * Cifra lo que haya en la papelera de listas con contraseña que ya no existen: sin ellas, no puede quedar a la
 * vista. Devuelve sus fotos, para que tampoco queden.
 */
export async function sellarPapelera() {
  let fotos = [];
  const falta = () => estado.papelera.some((e) => cubo.porSellar(e, estado.local));
  if (!falta()) return fotos;
  await rehacer(async (local, base, papelera) => {
    const tirado = await cubo.sellar(papelera, clavesConocidas(), (e) => cubo.porSellar(e, local));
    ({ fotos } = tirado);
    return { papelera: tirado.papelera, claves: clavesEnUso(estado.claves, [], local, base) };
  });
  return fotos;
}

// --- Papelera ---

/** Lo que se puede recuperar, de lo último a lo primero, y cuántas cosas son de listas que aquí están cerradas. */
export function papelera() {
  const cerradas = estado.papelera.filter((e) => e.sellado && estado.local.listas[e.lista]);
  return {
    entradas: estado.papelera.filter((e) => !e.sellado),
    cerradas: [...new Set(cerradas.map((e) => e.lista))].map((id) => ({ id, nombre: estado.local.listas[id].nombre, cuantos: cerradas.filter((e) => e.lista === id).length })),
  };
}

export const fotosDePapelera = () => cubo.fotosDePapelera(estado.papelera);

export const vaciarPapelera = () => {
  ponerAlDia();
  guardar({ papelera: [] });
  avisar(false);
};

/** Vuelve a poner lo de una entrada de la papelera. Devuelve cómo deshacerlo. */
export const sacarDePapelera = ({ tipo, id, lista, registro, en, articulos = {}, habituales = {} }) => cambiarConVuelta((d) => {
  if (tipo === 'plato') d.menu[id] ??= registro;
  else if (tipo === 'articulo') {
    if (lista !== FUTURAS) d.listas[lista] ??= en ?? { nombre: 'Sin nombre', creada: Date.now() };
    d.articulos[id] ??= registro;
  } else {
    // Lo de dentro de una cerrada puede seguir en otra lista: con `copia`, al abrirla se le da otro id.
    if (!d.listas[id] || d.listas[id].oculta) d.listas[id] = registro.cerrada ? { ...registro, copia: true } : registro;
    for (const [a, suyo] of Object.entries(articulos)) d.articulos[a] ??= suyo;
    for (const [h, suyo] of Object.entries(habituales)) d.habituales[h] ??= suyo;
  }
}, true);

// --- Copias de seguridad ---

/** Pone lo elegido de una copia, sin tocar lo que haya; `grupos`, como `loQueFalta` de copia.js. Devuelve cómo deshacerlo. */
export const recuperar = (grupos) => cambiarConVuelta((d) => {
  for (const { id, lista, ...mapas } of grupos) {
    if (lista) d.listas[id] ??= lista;
    for (const mapa of ['articulos', 'habituales', 'menu']) {
      for (const [clave, registro] of Object.entries(mapas[mapa] ?? {})) d[mapa][clave] ??= registro;
    }
  }
  // Si no caben todos los platos, los que se quedan fuera son de los recuperados, y no de los que ya estaban.
  const vuelven = Object.fromEntries(Object.entries(d.menu).filter(([id]) => !estado.local.menu[id]));
  olvidarPlatos(vuelven, PLATOS - (Object.keys(d.menu).length - Object.keys(vuelven).length));
  for (const id of Object.keys(d.menu)) if (!estado.local.menu[id] && !vuelven[id]) delete d.menu[id];
});

// --- Uso exclusivo de la sincronización ---

/** Prepara los datos para trabajar con `repo`. Si es el mismo de antes, no toca nada. */
export function prepararPara(repo, veniaDeOtro) {
  if (estado.repo === repo) return;
  // La lista del repositorio anterior sigue allí: no se mezcla con la nueva. Lo que es solo de este dispositivo, sí se queda.
  const local = veniaDeOtro ? soloDeAqui(estado.local) : estado.local;
  const { sueltos, sueltosBase } = estado;
  const tirado = estado.papelera.filter((e) => !veniaDeOtro || esDeAqui(e.tipo === 'lista' ? e.id : e.lista));
  const claves = veniaDeOtro ? clavesEnUso(estado.claves, tirado, local) : estado.claves;
  guardar({ ...inicial(), local, repo, claves, papelera: tirado, ...(!veniaDeOtro && { sueltos, sueltosBase }) });
  perdidas.clear();
  avisar(false);
}

/**
 * Cierra también aquí las listas que en `remoto` están cerradas porque les acaban de poner contraseña o de
 * cambiarla. Lo que aquí se hubiera cambiado sin enviarlo pasa a `sueltos`: ni sale sin cifrar ni se pierde.
 * `remoto` es null si no hay archivo.
 */
export function cerrarComo(remoto) {
  const { local, base } = estado;
  const partes = [local, base].map((d) => ({ ...d, listas: { ...d.listas }, articulos: { ...d.articulos }, habituales: { ...d.habituales } }));
  const sueltos = { ...estado.sueltos };
  const sueltosBase = { ...estado.sueltosBase };
  let hay = false;
  const soltar = (id) => {
    delete sueltos[id];
    delete sueltosBase[id];
    hay = true;
  };
  // La han eliminado para todos: lo que esperaba a abrirla ya no tiene dónde ir.
  if (remoto) for (const { id } of retenidos()) if (!remoto.listas[id] && !local.listas[id]) soltar(id);
  // Las cerradas que aquí hay y allí ya no, también: si se ha tocado algo suyo, no puede salir sin cifrar.
  const cerradas = Object.entries(local.listas).filter(([id, l]) => l.cerrada && !remoto?.listas[id]);
  for (const [id, { candado, cerrada }] of [...Object.entries(remoto?.listas ?? {}), ...cerradas]) {
    if (!cerrada) {
      if (!sueltos[id] && !sueltosBase[id]) continue;
      Object.assign(partes[1].articulos, ponerSueltos(partes[0].articulos, id, remoto.articulos)); // Ya no tiene contraseña.
      soltar(id);
      continue;
    }
    const cambiados = Object.entries(deLista(local.articulos, id)).filter(([a, r]) => !base.articulos[a] || !mismoRegistro(base.articulos[a], r));
    const quitados = local.listas[id] ? Object.keys(deLista(base.articulos, id)).filter((a) => !local.articulos[a]) : [];
    if (!cambiados.length && ![local, base].some((d) => d.listas[id] && !d.listas[id].cerrada)) continue;
    hay = true;
    const [suyos, antes] = [{ ...sueltos[id] }, { ...sueltosBase[id] }];
    for (const [a, r] of cambiados) {
      if (base.articulos[a]) antes[a] ??= base.articulos[a];
      suyos[a] = suyos[a] ? fusionarCampos(antes[a] ?? {}, r, suyos[a]) : r;
    }
    for (const a of quitados) {
      antes[a] ??= base.articulos[a];
      delete suyos[a];
    }
    if (Object.keys(suyos).length) sueltos[id] = suyos;
    if (Object.keys(antes).length) sueltosBase[id] = antes;
    for (const d of partes) {
      if (local.listas[id] && d.listas[id]) d.listas[id] = { ...d.listas[id], candado, cerrada };
      for (const mapa of ['articulos', 'habituales']) for (const r of Object.keys(deLista(d[mapa], id))) delete d[mapa][r];
    }
  }
  if (!hay) return;
  guardar({ local: partes[0], base: partes[1], sueltos, sueltosBase, papelera: cubo.revisar(estado.papelera, partes[0]) });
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
  // La primera vez, lo que cambia es que las tiendas de aquí se juntan con las de allí: no se borra nada.
  const papelera = cubo.revisar(estado.rev === null ? estado.papelera : cubo.apuntar(estado.papelera, estado.local, local), local);
  guardar({ local, base: fusion, rev, nuevos, papelera, claves: clavesEnUso(clavesConocidas(), papelera, local, fusion) });
  if (hayNovedades) avisar(false, deOtros);
}

export const guardarFotosPorBorrar = (fotosPorBorrar) => {
  ponerAlDia();
  guardar({ fotosPorBorrar });
};
