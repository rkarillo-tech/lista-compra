// Servidor local, sin dependencias.
//   npm start      la aplicación tal cual, conectada al GitHub real
//   npm run demo   con un GitHub simulado en memoria, para probar sin tocar nada
//                  (repositorio: demo/lista, llave: prueba)

import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const DEMO = process.argv.includes('--demo');
const PUERTO = Number(process.env.PORT) || 4173;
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
    res.writeHead(200, { 'Content-Type': tipo, 'Cache-Control': 'no-cache' }).end(contenido);
  } catch {
    res.writeHead(404).end();
  }
}).listen(PUERTO, '127.0.0.1', () => console.log(`http://localhost:${PUERTO}${DEMO ? '  (demo)' : ''}`));

// --- GitHub simulado: mismas reglas de sha, 404, 409 y 422 que el de verdad ---

const archivos = new Map(); // ruta -> Buffer
const shaDe = (datos) => createHash('sha1').update(`blob ${datos.length}\0`).update(datos).digest('hex');

async function github(req, res, ruta) {
  const responder = (estado, cuerpo, cabeceras = {}) =>
    res
      .writeHead(estado, { 'Content-Type': 'application/json', ...cabeceras })
      .end(estado === 304 ? undefined : Buffer.isBuffer(cuerpo) ? cuerpo : JSON.stringify(cuerpo ?? {}));

  console.log(req.method, ruta);
  const cuerpo = await new Response(req).text();
  if (req.headers.authorization !== 'Bearer prueba') return responder(401);
  if (ruta === '/repos/demo/publico') return responder(200, { full_name: 'demo/publico', private: false });
  if (ruta === '/repos/demo/lista') return responder(200, { full_name: 'demo/lista', private: true });
  if (!ruta.startsWith('/repos/demo/lista/contents/')) return responder(404);

  const clave = ruta.slice('/repos/demo/lista/contents/'.length);
  const actual = archivos.get(clave);

  if (req.method === 'GET') {
    if (!actual) {
      const dentro = [...archivos].filter(([r]) => r.startsWith(`${clave}/`));
      if (!dentro.length) return responder(404);
      return responder(200, dentro.map(([r, d]) => ({ name: r.slice(clave.length + 1), sha: shaDe(d) })));
    }
    if (req.headers.accept.includes('raw')) return responder(200, actual, { 'Content-Type': 'application/octet-stream' });
    const ETag = `"${shaDe(actual)}"`;
    if (req.headers['if-none-match'] === ETag) return responder(304, null, { ETag });
    return responder(200, { sha: shaDe(actual), size: actual.length, content: actual.toString('base64') }, { ETag });
  }

  const { content, sha } = JSON.parse(cuerpo);
  if (actual && !sha) return responder(422);
  if (sha && sha !== (actual && shaDe(actual))) return responder(409);
  if (req.method === 'DELETE') {
    archivos.delete(clave);
    return responder(200);
  }
  const nuevo = Buffer.from(content, 'base64');
  archivos.set(clave, nuevo);
  return responder(actual ? 200 : 201, { content: { sha: shaDe(nuevo) } });
}
