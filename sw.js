// Permite abrir la aplicación sin conexión. Sirve la copia guardada y la renueva por detrás:
// una versión nueva se ve la siguiente vez que se abre.

const CACHE = 'compra-v1';
const ARCHIVOS = [
  './', 'estilos.css', 'manifest.webmanifest',
  'js/app.js', 'js/almacen.js', 'js/fotos.js', 'js/fusion.js', 'js/github.js', 'js/sincro.js',
  'iconos/icono.svg', 'iconos/icono-180.png', 'iconos/icono-192.png', 'iconos/icono-512.png',
];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS.map((a) => new Request(a, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((k) => k.startsWith('compra-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const { method, url, headers } = e.request;
  // Lo que va a GitHub no pasa por aquí: ni la lista ni la llave se guardan en esta caché.
  if (method !== 'GET' || headers.has('Authorization') || !url.startsWith(self.registration.scope)) return;
  const limpia = url.split(/[?#]/)[0];
  const deLaRed = fetch(limpia, { cache: 'no-cache' }).then(async (r) => {
    if (r.ok) await (await caches.open(CACHE)).put(limpia, r.clone());
    return r;
  });
  e.waitUntil(deLaRed.catch(() => {}));
  e.respondWith(caches.match(limpia).then((guardada) => guardada ?? deLaRed));
});
