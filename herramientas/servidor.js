// Servidor local, sin dependencias.
//   npm start      la aplicación tal cual, conectada al GitHub real
//   npm run demo   con un GitHub simulado en memoria, para probar sin tocar nada
//                  (repositorio: demo/lista o demo/otra, llave: prueba)

import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const DEMO = process.argv.includes('--demo');
const PUERTO = Number(process.env.PORT) || 4173;
const ARRANQUE = new Date().toUTCString(); // Como GitHub Pages, que da a todos los archivos la fecha de la publicación.
const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

createServer(async (req, res) => {
  let ruta;
  try {
    ruta = decodeURIComponent(req.url.split('?')[0]);
  } catch {
    return res.writeHead(400).end();
  }
  if (DEMO && ruta.startsWith('/api/')) return github(req, res, ruta.slice(4));
  const archivo = normalize(join(RAIZ, ruta.endsWith('/') ? `${ruta}index.html` : ruta));
  const tipo = TIPOS[extname(archivo)];
  if (!archivo.startsWith(RAIZ) || archivo.includes(`${sep}.`) || !tipo) return res.writeHead(404).end();
  try {
    let contenido = await readFile(archivo);
    if (DEMO && archivo.endsWith('github.js')) {
      contenido = contenido.toString().replace('https://api.github.com', `http://${req.headers.host}/api`);
    }
    res.writeHead(200, { 'Content-Type': tipo, 'Cache-Control': 'no-cache', 'Last-Modified': ARRANQUE }).end(contenido);
  } catch {
    res.writeHead(404).end();
  }
}).listen(PUERTO, '127.0.0.1', () => console.log(`http://localhost:${PUERTO}${DEMO ? '  (demo)' : ''}`));

// --- GitHub simulado: mismas reglas de sha, 404, 409 y 422 que el de verdad, y con historial ---

const repositorios = new Map(['demo/lista', 'demo/otra'].map((nombre) => [nombre, []])); // nombre -> [{ sha, fecha, ruta, archivos }]
const shaDe = (datos) => createHash('sha1').update(`blob ${datos.length}\0`).update(datos).digest('hex');

async function github(req, res, direccion) {
  const responder = (estado, cuerpo, cabeceras = {}) =>
    res
      .writeHead(estado, { 'Content-Type': 'application/json', ...cabeceras })
      .end(estado === 304 ? undefined : Buffer.isBuffer(cuerpo) ? cuerpo : JSON.stringify(cuerpo ?? {}));

  console.log(req.method, direccion);
  const cuerpo = await new Response(req).text();
  if (req.headers.authorization !== 'Bearer prueba') return responder(401);
  const [, nombre, ruta] = direccion.match(/^\/repos\/([^/]+\/[^/]+)(.*)$/) ?? [];
  if (nombre === 'demo/publico') return responder(200, { full_name: nombre, private: false });
  const cambios = repositorios.get(nombre);
  if (!cambios) return responder(404);
  const versiones = () => cambios.flatMap(({ archivos }) => [...archivos.values()]);
  if (!ruta) {
    const kb = Number(process.env.OCUPA) || Math.round([...new Set(versiones())].reduce((suma, d) => suma + d.length, 0) / 1024);
    return responder(200, { full_name: nombre, private: true, size: kb });
  }

  const pide = new URL(req.url, 'http://localhost').searchParams;
  /** Los archivos de una versión, o de la última. */
  const archivosDe = (version = 'HEAD') => (version === 'HEAD' ? cambios.at(-1) : cambios.find(({ sha }) => sha === version))?.archivos;

  if (ruta === '/commits') {
    if (!cambios.length) return responder(409);
    const hasta = Date.parse(pide.get('until')) || Infinity;
    const suyos = cambios.filter((c) => c.ruta === pide.get('path') && c.fecha <= hasta).sort((a, b) => b.fecha - a.fecha);
    return responder(200, suyos.slice(0, Number(pide.get('per_page')) || 30).map(({ sha, fecha }) => ({ sha, commit: { committer: { date: new Date(fecha).toISOString() } } })));
  }
  const [, version, carpeta] = ruta.match(/^\/git\/trees\/(\w+):(\w+)$/) ?? [];
  if (carpeta) {
    if (!cambios.length) return responder(409);
    const dentro = [...(archivosDe(version) ?? [])].filter(([r]) => r.startsWith(`${carpeta}/`));
    return dentro.length ? responder(200, { tree: dentro.map(([r, d]) => ({ path: r.slice(carpeta.length + 1), type: 'blob', sha: shaDe(d), size: d.length })) }) : responder(404);
  }
  const blob = ruta.match(/^\/git\/blobs\/(\w+)$/)?.[1];
  if (blob) {
    const suyo = versiones().find((d) => shaDe(d) === blob);
    return suyo ? responder(200, { sha: blob, content: suyo.toString('base64') }) : responder(404);
  }
  if (!ruta.startsWith('/contents/')) return responder(404);

  const clave = ruta.slice('/contents/'.length);
  const archivos = archivosDe(pide.get('ref') ?? undefined) ?? new Map();
  const actual = archivos.get(clave);

  if (req.method === 'GET') {
    if (!actual) {
      const dentro = [...archivos].filter(([r]) => r.startsWith(`${clave}/`)).slice(0, 1000);
      if (!dentro.length) return responder(404);
      return responder(200, dentro.map(([r, d]) => ({ name: r.slice(clave.length + 1), sha: shaDe(d) })));
    }
    if (req.headers.accept.includes('raw')) return responder(200, actual, { 'Content-Type': 'application/octet-stream' });
    const ETag = `"${shaDe(actual)}"`;
    if (req.headers['if-none-match'] === ETag) return responder(304, null, { ETag });
    return responder(200, { sha: shaDe(actual), size: actual.length, content: actual.length > 1024 ** 2 ? '' : actual.toString('base64') }, { ETag });
  }

  const { content, sha, committer } = JSON.parse(cuerpo);
  if (actual && !sha) return responder(422);
  if (sha && sha !== (actual && shaDe(actual))) return responder(409);
  const nuevos = new Map(archivos);
  const nuevo = Buffer.from(content ?? '', 'base64');
  if (req.method === 'DELETE') nuevos.delete(clave);
  else nuevos.set(clave, nuevo);
  // Como en el de verdad, se puede decir de cuándo es un cambio: así se prueba lo de recuperar de otro día.
  const fecha = Date.parse(committer?.date) || Date.now();
  cambios.push({ sha: createHash('sha1').update(`${cambios.length} ${fecha} ${clave}`).digest('hex'), fecha, ruta: clave, archivos: nuevos });
  if (req.method === 'DELETE') return responder(200);
  return responder(actual ? 200 : 201, { content: { sha: shaDe(nuevo) } });
}
