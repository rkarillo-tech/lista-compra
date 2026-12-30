// Fotos: se reducen, se guardan en este dispositivo (IndexedDB) y se suben cuando hay conexión.

import { cifrarFoto, descifrarFoto, nuevaFoto, partirFoto } from './candado.js';

const LADO_MAXIMO = 1200;
const CERRADA = 'cerrada/'; // Las cifradas que solo están aquí, de listas con contraseña sin abrir: `cerrada/<archivo>`.
const enlaces = new Map(); // id -> URL lista para <img>
const enCamino = new Map(); // id -> promesa de descarga
let descargarRemota = null;

let base;
function abrir() {
  base ??= new Promise((ok, mal) => {
    const p = indexedDB.open('compra', 1);
    p.onupgradeneeded = () => p.result.createObjectStore('fotos');
    p.onsuccess = () => ok(p.result);
    p.onerror = () => mal(p.error);
  });
  return base;
}

async function operar(modo, f) {
  const operacion = (await abrir()).transaction('fotos', modo);
  return new Promise((ok, mal) => {
    const p = f(operacion.objectStore('fotos'));
    operacion.oncomplete = () => ok(p.result); // Hasta aquí no está guardado de verdad: aún podía no caber.
    operacion.onabort = operacion.onerror = () => mal(operacion.error ?? p.error);
  });
}

const leer = (id) => operar('readonly', (a) => a.get(id));
const escribir = (id, valor) => operar('readwrite', (a) => a.put(valor, id));
const borrar = (id) => operar('readwrite', (a) => a.delete(id));

/** Reduce la foto y, al volver a codificarla, le quita la ubicación y demás metadatos. */
export async function reducir(archivo) {
  const imagen = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
  const escala = Math.min(1, LADO_MAXIMO / Math.max(imagen.width, imagen.height));
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.round(imagen.width * escala);
  lienzo.height = Math.round(imagen.height * escala);
  const c = lienzo.getContext('2d');
  c.fillStyle = '#fff';
  c.fillRect(0, 0, lienzo.width, lienzo.height);
  c.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
  imagen.close();
  return new Promise((ok, mal) =>
    lienzo.toBlob((b) => (b ? ok(b) : mal(new Error('No se ha podido procesar la foto.'))), 'image/jpeg', 0.8),
  );
}

/** La que ha llegado desde otra aplicación con «Compartir», que sw.js ha dejado apartada. Solo se recoge una vez. */
export async function recogerCompartida() {
  const cache = await caches.open('compra-compartido');
  const foto = await cache.match('foto');
  await cache.delete('foto');
  return foto?.blob();
}

export const guardar = (id, blob) => escribir(id, { blob, pendiente: true });

export const enlaceListo = (id) => enlaces.get(id);

/** URL para <img>, o null si la foto no está disponible ahora mismo. */
export async function enlace(id) {
  if (enlaces.has(id)) return enlaces.get(id);
  if (!enCamino.has(id)) enCamino.set(id, buscar(id).finally(() => enCamino.delete(id)));
  return enCamino.get(id);
}

async function buscar(id) {
  const blob = await obtener(id);
  if (!blob) return null;
  enlaces.set(id, URL.createObjectURL(blob));
  return enlaces.get(id);
}

/** La foto, o null si no está disponible ahora mismo. */
export async function obtener(id) {
  const guardada = await leer(id).catch(() => null);
  if (guardada) return guardada.blob;
  const { archivo, clave } = partirFoto(id);
  const cerrada = clave && (await leer(CERRADA + archivo).catch(() => null));
  if (cerrada) {
    const blob = await descifrarFoto(cerrada.blob, clave);
    await guardar(id, blob);
    await borrar(CERRADA + archivo);
    return blob;
  }
  const blob = (await descargarRemota?.(id).catch(() => null)) ?? null;
  if (blob) await escribir(id, { blob, pendiente: false }).catch(() => {});
  return blob;
}

// --- Fotos de listas con contraseña ---

/** Hace una copia cifrada de cada foto y devuelve un objeto con el nombre de antes y el nuevo. `nuevoId` da los nombres. */
export const cifradas = (ids, nuevoId) => copias(ids, () => nuevaFoto(nuevoId()));

/** Lo mismo, con el nombre que dé `nombre`: si es como el de `nuevaFoto`, se subirá cifrada. */
export async function copias(ids, nombre) {
  const salida = {};
  for (const id of ids) {
    const blob = await obtener(id);
    if (!blob) throw new Error('Hay fotos que ahora no se pueden descargar. Prueba cuando haya conexión.');
    salida[id] = nombre();
    await guardar(salida[id], blob);
  }
  return salida;
}

/**
 * Al cerrar una lista en este dispositivo, sus fotos no se quedan a la vista. Las que no están subidas se guardan
 * cifradas; también las de `borradas`, un conjunto de archivos, que en GitHub ya no van a estar.
 */
export async function cerrar(ids, borradas = new Set()) {
  for (const id of ids) {
    const { archivo, clave } = partirFoto(id);
    if (clave && borradas.has(archivo)) await obtener(id);
    const guardada = await leer(id).catch(() => null);
    if (clave && guardada && (guardada.pendiente || borradas.has(archivo))) await guardarCerrada(archivo, await cifrarFoto(guardada.blob, clave));
    await borrar(id);
    URL.revokeObjectURL(enlaces.get(id));
    enlaces.delete(id);
  }
}

/** Las de listas sin abrir que solo están en este dispositivo: archivo -> contenido cifrado. */
export async function cerradasAqui() {
  const salida = {};
  for (const id of await operar('readonly', (a) => a.getAllKeys())) if (id.startsWith(CERRADA)) salida[id.slice(CERRADA.length)] = (await leer(id)).blob;
  return salida;
}

export const guardarCerrada = (archivo, blob) => escribir(CERRADA + archivo, { blob });

// --- Uso exclusivo de la sincronización ---

export const usarDescarga = (f) => (descargarRemota = f);

export async function pendientes(ids) {
  const salida = [];
  for (const id of ids) {
    const registro = await leer(id).catch(() => null);
    if (registro?.pendiente) salida.push({ id, blob: registro.blob });
  }
  return salida;
}

export const marcarSubida = (id, blob) => escribir(id, { blob, pendiente: false });

/** Al cambiar de repositorio hay que volver a subirlas todas. */
export async function marcarTodasPendientes() {
  for (const id of await operar('readonly', (a) => a.getAllKeys())) {
    await escribir(id, { ...(await leer(id)), pendiente: true });
  }
}

/**
 * Borra de este dispositivo las fotos que ya no usa ningún artículo. De las listas sin abrir no se sabe: se dejan.
 * `archivos`: las cifradas que hacen falta para lo que hay en la papelera.
 */
export async function limpiarSobrantes(enUso, hayCerradas, archivos) {
  for (const id of await operar('readonly', (a) => a.getAllKeys())) {
    if (enUso.has(id)) continue;
    if (!id.startsWith(CERRADA) || !(hayCerradas || archivos.has(id.slice(CERRADA.length)))) await borrar(id);
  }
}

export const deBase64 = (texto) => new Blob([Uint8Array.from(atob(texto), (c) => c.charCodeAt(0))], { type: 'image/jpeg' });

export const enBase64 = (blob) =>
  new Promise((ok, mal) => {
    const lector = new FileReader();
    lector.onload = () => ok(lector.result.split(',')[1]);
    lector.onerror = () => mal(lector.error);
    lector.readAsDataURL(blob);
  });
