// Permite abrir la aplicación sin conexión y avisa cuando hay una versión nueva.
//
// Siempre se sirve la copia guardada. Al abrir, se compara por detrás con lo publicado y, si algo ha
// cambiado, se guardan todos los archivos a la vez: nunca se mezclan dos versiones. No hay que
// apuntar números de versión en ningún sitio, pero un archivo nuevo sí hay que añadirlo a ARCHIVOS.

const CACHE = 'compra-v2';
const ARCHIVOS = [
  './', 'estilos.css', 'manifest.webmanifest',
  'js/app.js', 'js/almacen.js', 'js/fotos.js', 'js/fusion.js', 'js/github.js', 'js/habituales.js', 'js/orden.js',
  'js/pantalla.js', 'js/sincro.js', 'js/texto.js',
  'iconos/icono.svg', 'iconos/icono-180.png', 'iconos/icono-192.png', 'iconos/icono-512.png',
];
const ESPERA = 3000; // Da tiempo a que la página termine de cargarse antes de cambiarle los archivos.

let enCurso = null;
const renovar = () => (enCurso ??= traer().finally(() => (enCurso = null)));

async function traer() {
  const cache = await caches.open(CACHE);
  const habiaVersion = Boolean(await cache.match('./'));
  const cambios = [];
  await Promise.all(ARCHIVOS.map(async (archivo) => {
    const nuevo = await fetch(archivo, { cache: 'no-cache' });
    if (!nuevo.ok) throw new Error(`${archivo}: ${nuevo.status}`);
    const guardado = await cache.match(archivo);
    if ((await nuevo.clone().text()) !== (await guardado?.text())) cambios.push([archivo, nuevo]);
  }));
  await Promise.all(cambios.map(([archivo, nuevo]) => cache.put(archivo, nuevo)));
  if (!habiaVersion || !cambios.length) return;
  for (const pagina of await self.clients.matchAll({ includeUncontrolled: true })) pagina.postMessage('version-nueva');
}

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(renovar());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((k) => k.startsWith('compra-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'buscar-version') e.waitUntil(renovar().catch(() => {}));
});

self.addEventListener('fetch', (e) => {
  const { method, url, headers, mode } = e.request;
  // Lo que va a GitHub no pasa por aquí: ni la lista ni la llave se guardan en esta caché.
  if (method !== 'GET' || headers.has('Authorization') || !url.startsWith(self.registration.scope)) return;
  if (mode === 'navigate') {
    e.waitUntil(new Promise((listo) => setTimeout(listo, ESPERA)).then(renovar).catch(() => {}));
  }
  const limpia = url.split(/[?#]/)[0].replace(/index\.html$/, '');
  e.respondWith(
    caches.open(CACHE).then((c) => c.match(limpia)).then((guardado) => guardado ?? fetch(e.request)),
  );
});
