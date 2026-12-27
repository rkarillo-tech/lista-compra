// Fotos: se reducen, se guardan en este dispositivo (IndexedDB) y se suben cuando hay conexión.

const LADO_MAXIMO = 1200;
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
  const almacen = (await abrir()).transaction('fotos', modo).objectStore('fotos');
  return new Promise((ok, mal) => {
    const p = f(almacen);
    p.onsuccess = () => ok(p.result);
    p.onerror = () => mal(p.error);
  });
}

const leer = (id) => operar('readonly', (a) => a.get(id));
const escribir = (id, valor) => operar('readwrite', (a) => a.put(valor, id));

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
  let blob = (await leer(id).catch(() => null))?.blob;
  if (!blob && descargarRemota) {
    blob = await descargarRemota(id).catch(() => null);
    if (blob) await escribir(id, { blob, pendiente: false }).catch(() => {});
  }
  if (!blob) return null;
  enlaces.set(id, URL.createObjectURL(blob));
  return enlaces.get(id);
}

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

/** Borra de este dispositivo las fotos que ya no usa ningún artículo. */
export async function limpiarSobrantes(enUso) {
  for (const id of await operar('readonly', (a) => a.getAllKeys())) {
    if (!enUso.has(id)) await operar('readwrite', (a) => a.delete(id));
  }
}

export const enBase64 = (blob) =>
  new Promise((ok, mal) => {
    const lector = new FileReader();
    lector.onload = () => ok(lector.result.split(',')[1]);
    lector.onerror = () => mal(lector.error);
    lector.readAsDataURL(blob);
  });
