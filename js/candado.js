// Listas con contraseña: lo de dentro se guarda cifrado. Sin DOM ni red: se prueba con `npm test`.
//
// En lista.json, la lista lleva `candado`, que con la contraseña da la clave, y `cerrada`: sus artículos y
// sugerencias, cifrados. En un dispositivo que tiene la clave está abierta: no lleva `cerrada`, y sus
// artículos están con los demás. En uno que no la tiene, pasa tal cual y solo se ve su nombre.

import { leerContenido } from './fusion.js';

const VERSION = 'c1'; // PBKDF2 con SHA-256 y estas vueltas, y AES-GCM.
const VUELTAS = 600_000; // Que probar contraseñas a ciegas sea lento.
const { subtle } = crypto;

const azar = (cuantos) => crypto.getRandomValues(new Uint8Array(cuantos));
const aBytes = (texto) => Uint8Array.from(atob(texto.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
const aTexto = (bytes) => {
  let binario = '';
  for (const byte of new Uint8Array(bytes)) binario += String.fromCharCode(byte);
  return btoa(binario).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
};

const MINIMO = 8;
const SOLO_CIFRAS = 12; // Con menos se prueban todas en poco tiempo, por lento que sea probar cada una.
const SEGUIDAS = ['abcdefghijklmnñopqrstuvwxyz', 'abcdefghijklmnopqrstuvwxyz', 'qwertyuiopasdfghjklñzxcvbnm', 'qwertyuiopasdfghjklzxcvbnm', '01234567890123456789'];
const CORRIENTES = ['contraseña', 'contrasena', 'password', 'passw0rd', 'secreta', 'secreto', 'tequiero', 'iloveyou', 'hola', 'lista', 'listacompra', 'compra', 'familia', 'casa', 'admin', 'qwerty'];

/** Por qué no vale esa contraseña, o null si vale. Las que ya están puestas siguen sirviendo para abrir. */
export function pegaDe(contrasena) {
  const escrita = contrasena.trim().normalize('NFC').toLowerCase();
  if (escrita.length < MINIMO) return `Que tenga al menos ${MINIMO} letras o números.`;
  if (/^\d+$/.test(escrita) && escrita.length < SOLO_CIFRAS) return 'Solo con números es fácil de adivinar. Añade alguna palabra.';
  const reves = [...escrita].reverse().join('');
  const sinAdornos = escrita.replace(/[^a-zñ0]+/g, '');
  const facil = new Set(escrita).size < 5 || SEGUIDAS.some((s) => s.includes(escrita) || s.includes(reves))
    || CORRIENTES.includes(escrita) || CORRIENTES.includes(sinAdornos) || CORRIENTES.includes(sinAdornos.replace(/0+$/, ''));
  return facil ? 'Es fácil de adivinar. Mejor varias palabras que no tengan que ver.' : null;
}

export const nuevoCandado = () => `${VERSION}.${aTexto(azar(16))}`;

export async function claveDe(candado, contrasena) {
  const [version, sal] = candado.split('.');
  if (version !== VERSION) throw new Error('Esta lista necesita una versión más nueva de la aplicación.');
  const escrita = new TextEncoder().encode(contrasena.trim().normalize('NFC'));
  const base = await subtle.importKey('raw', escrita, 'PBKDF2', false, ['deriveBits']);
  return aTexto(await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: aBytes(sal), iterations: VUELTAS }, base, 256));
}

const importar = (clave) => subtle.importKey('raw', aBytes(clave), 'AES-GCM', false, ['encrypt', 'decrypt']);

async function cifrar(datos, clave) {
  const iv = azar(12);
  const cifrado = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, await importar(clave), datos));
  const salida = new Uint8Array(iv.length + cifrado.length);
  salida.set(iv);
  salida.set(cifrado, iv.length);
  return salida;
}

/** Falla si la clave no es la suya o si se ha cambiado algo. */
const descifrar = async (datos, clave) =>
  subtle.decrypt({ name: 'AES-GCM', iv: datos.subarray(0, 12) }, await importar(clave), datos.subarray(12));

// --- Listas ---

// Lo último cifrado de cada lista. Si no ha cambiado se vuelve a mandar igual: cifrado de nuevo, parecería otra cosa.
const hechas = new Map(); // id -> { clave, claro, cerrada }

async function leer(id, cerrada, clave, esLaDeAhora) {
  const hecha = hechas.get(id);
  if (hecha?.cerrada === cerrada && hecha.clave === clave) return hecha.claro;
  const claro = new TextDecoder().decode(await descifrar(aBytes(cerrada), clave));
  if (esLaDeAhora) hechas.set(id, { clave, claro, cerrada });
  return claro;
}

export const abre = ({ cerrada }, clave) => descifrar(aBytes(cerrada), clave).then(() => true, () => false);

/** Una copia con las mismas partes, para cambiarla sin tocar los datos de los que sale. */
const copiar = (datos) => Object.fromEntries(Object.entries(datos).map(([parte, mapa]) => [parte, mapa && { ...mapa }]));

/**
 * Abre las listas de las que hay clave (`claves`: candado -> clave). Devuelve { datos, sinCerrar }.
 * `sinCerrar`: el archivo trae algo a la vista que debería ir cifrado, como lo que añade una versión que no
 * conoce las contraseñas. `respaldo` es de donde se toma lo que en `datos` esté estropeado; no lo hay cuando
 * `datos` son los de una copia o de otro día.
 */
export async function abrir(datos, claves, respaldo) {
  // Lo recuperado de una copia lleva los mismos ids que lo que sigue en la lista de ahora. En todos los
  // dispositivos salen los mismos ids nuevos.
  const conOtroId = (id, lista) => `${id}-${lista}`.slice(-60);
  const salida = copiar(datos);
  let sinCerrar = false;
  for (const [id, lista] of Object.entries(datos.listas)) {
    const { candado, cerrada, copia, ...resto } = lista;
    if (!cerrada || !claves[candado]) continue;
    const sueltos = Object.entries(datos.articulos).filter(([, a]) => a.lista === id);
    sinCerrar ||= sueltos.length > 0;
    let dentro;
    try {
      const leido = leerContenido(await leer(id, cerrada, claves[candado], Boolean(respaldo)), id);
      dentro = { articulos: {}, habituales: {} };
      for (const parte of ['articulos', 'habituales']) {
        for (const [clave, registro] of Object.entries(leido[parte])) {
          const otro = salida[parte]?.[clave];
          const repetido = otro && otro.lista !== id;
          if (copia || repetido) sinCerrar = true;
          // Está a la vista en otra lista: se movió allí mientras esta estaba cerrada.
          if (!copia && repetido && !datos.listas[otro.lista]?.candado) continue;
          dentro[parte][copia || repetido ? conOtroId(clave, id) : clave] = registro;
        }
      }
      sinCerrar ||= Boolean(copia);
    } catch {
      if (respaldo?.listas[id]?.candado !== candado || respaldo.listas[id].cerrada) continue;
      dentro = { articulos: deLista(respaldo.articulos, id), habituales: deLista(respaldo.habituales, id) };
      sinCerrar = true;
    }
    salida.listas[id] = { ...resto, candado };
    Object.assign(salida.articulos, dentro.articulos);
    for (const [clave, a] of sueltos) salida.articulos[clave] = { ...a, ...(dentro.articulos[clave]?.foto && { foto: dentro.articulos[clave].foto }) };
    if (salida.habituales) Object.assign(salida.habituales, dentro.habituales);
  }
  return { datos: salida, sinCerrar };
}

export const deLista = (mapa = {}, lista) => Object.fromEntries(Object.entries(mapa).filter(([, r]) => r.lista === lista));

/** Lo contrario: deja cifradas las que tienen contraseña, o solo las de `cuales`. Nunca deja una a la vista. */
export async function cerrar(datos, claves, cuales = Object.keys(datos.listas)) {
  const salida = copiar(datos);
  for (const id of cuales) {
    const lista = datos.listas[id];
    if (!lista?.candado || lista.cerrada) continue;
    const clave = claves[lista.candado];
    if (!clave) throw new Error(`Falta la contraseña de «${lista.nombre}».`);
    const claro = JSON.stringify({ articulos: sacar(salida.articulos, id), habituales: sacar(salida.habituales, id) });
    let hecha = hechas.get(id);
    if (hecha?.claro !== claro || hecha.clave !== clave) {
      hecha = { clave, claro, cerrada: aTexto(await cifrar(new TextEncoder().encode(claro), clave)) };
      hechas.set(id, hecha);
    }
    salida.listas[id] = { ...lista, cerrada: hecha.cerrada };
  }
  return salida;
}

/** Quita de `mapa` lo de esa lista y lo devuelve siempre en el mismo orden, para poder compararlo. */
function sacar(mapa = {}, lista) {
  const ordenar = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
  const suyos = deLista(mapa, lista);
  for (const id of Object.keys(suyos)) {
    const { lista: _, ...registro } = suyos[id];
    delete mapa[id];
    suyos[id] = ordenar(registro);
  }
  return ordenar(suyos);
}

// --- Textos sueltos, como una invitación ---

/** Con la clave de una lista que ya se tiene, y no con la contraseña. */
export const sellarCon = async (registro, clave) => aTexto(await cifrar(new TextEncoder().encode(JSON.stringify(registro)), clave));

/** Falla si la clave no es la suya. */
export const desellar = async (sellado, clave) => JSON.parse(new TextDecoder().decode(await descifrar(aBytes(sellado), clave)));

export async function sellar(texto, contrasena) {
  const candado = nuevoCandado();
  return `${candado}.${aTexto(await cifrar(new TextEncoder().encode(texto), await claveDe(candado, contrasena)))}`;
}

/** Falla si la contraseña no es la suya. */
export async function abrirSello(sello, contrasena) {
  const [version, sal, cifrado] = sello.split('.');
  return new TextDecoder().decode(await descifrar(aBytes(cifrado), await claveDe(`${version}.${sal}`, contrasena)));
}

/** Tantas cifras al azar, todas igual de probables. */
export function cifras(cuantas) {
  let salida = '';
  while (salida.length < cuantas) for (const byte of azar(cuantas)) if (byte < 250) salida += byte % 10;
  return salida.slice(0, cuantas);
}

// --- Fotos ---
// Las de estas listas van cifradas cada una con su clave, que está en el propio artículo, detrás de su nombre.

export const nuevaFoto = (id) => `${id}_${aTexto(azar(16))}`;

/** { archivo, clave }: cómo se llama en la carpeta de fotos y, si va cifrada, con qué. */
export function partirFoto(foto) {
  const [, archivo = foto, clave] = foto.match(/^([\da-z]+)_([\w-]{22})$/) ?? [];
  return { archivo, clave };
}

export const cifrarFoto = async (blob, clave) => new Blob([await cifrar(new Uint8Array(await blob.arrayBuffer()), clave)]);

export const descifrarFoto = async (blob, clave) =>
  new Blob([await descifrar(new Uint8Array(await blob.arrayBuffer()), clave)], { type: 'image/jpeg' });
