// Permite abrir la aplicación sin conexión y avisa cuando hay una versión nueva.
//
// Siempre se sirve la copia guardada. Al abrir, se compara por detrás con lo publicado y, si algo ha
// cambiado, se guardan todos los archivos aparte y solo entonces se empieza a usar esa versión: aunque se corte a
// medias, nunca se mezclan dos. No hay que
// apuntar números de versión en ningún sitio, pero un archivo nuevo sí hay que añadirlo a ARCHIVOS.

const PREFIJO = 'compra-v3-'; // Una caché por versión, con el momento en que se guardó.
const COMPLETA = 'completa'; // Se apunta al final, cuando ya están todos los archivos.
const ANTERIOR = 'compra-v2'; // La única que había antes de guardar cada versión aparte.
const COMPARTIDO = 'compra-compartido'; // La foto que llega de otra aplicación, hasta que la página la recoge.
const ARCHIVOS = [
  './', 'estilos.css', 'manifest.webmanifest',
  'js/app.js', 'js/almacen.js', 'js/aspecto.js', 'js/buscar.js', 'js/candado.js', 'js/cierre.js', 'js/copia.js', 'js/fotos.js', 'js/fusion.js', 'js/github.js', 'js/habituales.js', 'js/juntar.js', 'js/menu.js', 'js/orden.js',
  'js/pantalla.js', 'js/papelera.js', 'js/pasillos.js', 'js/sincro.js', 'js/texto.js',
  'iconos/icono.svg', 'iconos/icono-180.png', 'iconos/icono-192.png', 'iconos/icono-512.png', 'iconos/icono-maskable.png',
];
const ESPERA = 3000; // Da tiempo a que la página termine de cargarse antes de cambiarle los archivos.
// Durante un rato tras publicar, unos servidores de GitHub dan ya lo nuevo y otros aún lo anterior.
const REPASO = 20_000; // Si parece que pasa eso, se vuelve a mirar una vez.
const MARGEN = 15_000; // Todos los archivos de una publicación llevan la misma fecha, segundo arriba o abajo.
const PROPAGACION = 10 * 60_000; // GitHub no guarda copias más tiempo que este.

let enCurso = null;
const renovar = () => (enCurso ??= traer().finally(() => (enCurso = null)));

const pausa = (ms) => new Promise((listo) => setTimeout(listo, ms));

const leer = () => Promise.all(ARCHIVOS.map(async (archivo) => {
  const respuesta = await fetch(archivo, { cache: 'no-cache' });
  if (!respuesta.ok) throw new Error(`${archivo}: ${respuesta.status}`);
  const fecha = (cabecera) => Date.parse(respuesta.headers.get(cabecera));
  return { archivo, respuesta, texto: await respuesta.clone().text(), publicado: fecha('Last-Modified'), hora: fecha('Date') };
}));

function aMedioPublicar(leidos) {
  const fechas = leidos.map((l) => l.publicado).filter(Boolean);
  const ultima = Math.max(...fechas);
  const ahora = Math.max(...leidos.map((l) => l.hora || Date.now()));
  return ultima - Math.min(...fechas) > MARGEN && ahora - ultima < PROPAGACION;
}

async function leerSinMezclas() {
  let leidos = await leer();
  if (aMedioPublicar(leidos)) {
    await pausa(REPASO);
    leidos = await leer();
    if (aMedioPublicar(leidos)) throw new Error('Se está publicando: se mirará la próxima vez.');
  }
  return leidos;
}

const momento = (nombre) => (nombre.startsWith(PREFIJO) ? Number(nombre.slice(PREFIJO.length)) : 0);

/** El nombre de la caché que hay que usar: la última que está entera. */
async function vigente() {
  const nombres = await caches.keys();
  for (const nombre of nombres.filter(momento).sort((a, b) => momento(b) - momento(a))) {
    if (await (await caches.open(nombre)).match(COMPLETA)) return nombre;
  }
  return nombres.includes(ANTERIOR) ? ANTERIOR : null;
}

async function hayCambios(leidos, nombre) {
  const cache = await caches.open(nombre);
  for (const { archivo, texto } of leidos) if (texto !== (await (await cache.match(archivo))?.text())) return true;
  return false;
}

/** Quita las versiones anteriores a la que se usa, y las que se quedaron a medias. Las de otras webs no se tocan. */
async function limpiar() {
  const actual = await vigente();
  if (!actual) return;
  const sobran = (await caches.keys()).filter((k) => k.startsWith('compra-') && k !== COMPARTIDO && k !== actual && momento(k) <= momento(actual));
  await Promise.all(sobran.map((k) => caches.delete(k)));
}

async function traer() {
  const leidos = await leerSinMezclas();
  const actual = await vigente();
  if (actual && actual !== ANTERIOR && !(await hayCambios(leidos, actual))) return limpiar();
  const avisar = actual && (await hayCambios(leidos, actual));
  const nombre = PREFIJO + Math.max(Date.now(), momento(actual ?? '') + 1);
  const cache = await caches.open(nombre);
  try {
    await Promise.all(leidos.map(({ archivo, respuesta }) => cache.put(archivo, respuesta)));
    await cache.put(COMPLETA, new Response('sí'));
  } catch (e) {
    await caches.delete(nombre);
    throw e;
  }
  await limpiar();
  if (!avisar) return;
  for (const pagina of await self.clients.matchAll({ includeUncontrolled: true })) pagina.postMessage('version-nueva');
}

// GitHub da cada archivo por bueno durante 10 minutos. Sin esto, al pulsar «Actualizar» en ese rato el navegador
// reutilizaría el programa anterior, que aún tiene en memoria, con la página nueva.
function sinCaducidad(respuesta) {
  const headers = new Headers(respuesta.headers);
  headers.set('Cache-Control', 'no-cache');
  headers.delete('Expires');
  return new Response(respuesta.body, { status: respuesta.status, headers });
}

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(renovar());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(limpiar().then(() => self.clients.claim()));
});

self.addEventListener('message', (e) => {
  if (e.data === 'buscar-version') e.waitUntil(renovar().catch(() => {}));
});

/**
 * Lo que se manda desde otra aplicación con «Compartir», como dice manifest.webmanifest. Se queda en
 * este dispositivo: la foto se aparta y lo demás pasa a la página en la dirección.
 */
async function recibir(peticion) {
  const datos = await peticion.formData();
  const pasa = new URLSearchParams(['titulo', 'texto', 'enlace'].filter((c) => datos.get(c)).map((c) => [c, datos.get(c)]));
  const fotos = datos.getAll('foto').filter((f) => f.size);
  if (fotos.length) {
    pasa.set('fotos', fotos.length);
    await caches.open(COMPARTIDO).then((c) => c.put('foto', new Response(fotos[0]))).catch(() => {}); // Si no cabe, la página avisa.
  }
  return Response.redirect(`./?${pasa}`, 303);
}

self.addEventListener('fetch', (e) => {
  const { method, url, headers, mode } = e.request;
  if (method === 'POST' && mode === 'navigate') return e.respondWith(recibir(e.request).catch(() => Response.redirect('./', 303)));
  // Lo que va a GitHub no pasa por aquí: ni la lista ni la llave se guardan en esta caché.
  if (method !== 'GET' || headers.has('Authorization') || !url.startsWith(self.registration.scope)) return;
  if (mode === 'navigate') {
    e.waitUntil(pausa(ESPERA).then(renovar).catch(() => {}));
  }
  const limpia = url.split(/[?#]/)[0].replace(/index\.html$/, '');
  e.respondWith(
    vigente().then((nombre) => nombre && caches.open(nombre).then((c) => c.match(limpia))).then((guardado) => (guardado ? sinCaducidad(guardado) : fetch(e.request))),
  );
});
