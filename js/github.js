// Lo justo de la API de GitHub para leer y escribir archivos de un repositorio.

const API = 'https://api.github.com';

export class ErrorGitHub extends Error {
  constructor(estado, mensaje) {
    super(mensaje);
    this.estado = estado;
  }
}

export function cliente({ repo, llave }) {
  async function pedir(ruta, { metodo = 'GET', cuerpo, acepta = 'application/vnd.github+json', etag } = {}) {
    const cabeceras = {
      Accept: acepta,
      Authorization: `Bearer ${llave}`,
      'X-GitHub-Api-Version': '2022-11-28',
    };
    if (etag) cabeceras['If-None-Match'] = etag;
    if (cuerpo) cabeceras['Content-Type'] = 'application/json';
    return fetch(`${API}/repos/${repo}${ruta}`, {
      method: metodo,
      headers: cabeceras,
      body: cuerpo && JSON.stringify(cuerpo),
      cache: 'no-store',
      signal: AbortSignal.timeout(metodo === 'PUT' ? 60_000 : 20_000),
    });
  }

  async function repositorio() {
    const r = await pedir('');
    if (!r.ok) throw await error(r);
    return r.json();
  }

  return {
    repositorio,

    /** { sinCambios } | { texto, sha, etag }, con texto null si el archivo aún no existe. */
    async leer(ruta, etag) {
      const r = await pedir(`/contents/${ruta}`, { etag });
      if (r.status === 304) return { sinCambios: true };
      if (r.status === 404) {
        await repositorio(); // Si lo que falla es el acceso al repositorio, lanza el error.
        return { texto: null, sha: undefined };
      }
      if (!r.ok) throw await error(r);
      const { content, sha, size } = await r.json();
      return { texto: size === 0 ? null : aTexto(content), sha, etag: r.headers.get('ETag') };
    },

    /** Devuelve la nueva sha, o null si otra persona ha escrito antes. */
    async escribir(ruta, contenidoBase64, sha, mensaje) {
      const r = await pedir(`/contents/${ruta}`, {
        metodo: 'PUT',
        cuerpo: { message: mensaje, content: contenidoBase64, sha },
      });
      if (r.status === 409 || r.status === 422) return null;
      if (!r.ok) throw await error(r);
      return (await r.json()).content.sha;
    },

    async descargar(ruta) {
      const r = await pedir(`/contents/${ruta}`, { acepta: 'application/vnd.github.raw+json' });
      if (r.status === 404) return null;
      if (!r.ok) throw await error(r);
      return r.blob();
    },

    /** Map de nombre de archivo a sha. */
    async carpeta(ruta) {
      const r = await pedir(`/contents/${ruta}`);
      if (r.status === 404) return new Map();
      if (!r.ok) throw await error(r);
      return new Map((await r.json()).map((f) => [f.name, f.sha]));
    },

    async borrar(ruta, sha, mensaje) {
      const r = await pedir(`/contents/${ruta}`, { metodo: 'DELETE', cuerpo: { message: mensaje, sha } });
      if (!r.ok && r.status !== 404) throw await error(r);
    },
  };
}

async function error(r) {
  if (r.status === 401) return new ErrorGitHub(401, 'La llave no es válida o ha caducado.');
  if (r.status === 404) {
    return new ErrorGitHub(404, 'No encuentro ese repositorio, o la llave no tiene acceso a él.');
  }
  if (r.status === 429 || r.headers.get('X-RateLimit-Remaining') === '0' || r.headers.get('Retry-After')) {
    return new ErrorGitHub(429, 'GitHub pide esperar un poco. Se reintentará solo.');
  }
  if (r.status === 403) {
    return new ErrorGitHub(403, 'A la llave le falta permiso: «Contents» tiene que estar en «Read and write».');
  }
  return new ErrorGitHub(r.status, `GitHub ha respondido con un error (${r.status}).`);
}

export function aBase64(texto) {
  let binario = '';
  for (const byte of new TextEncoder().encode(texto)) binario += String.fromCharCode(byte);
  return btoa(binario);
}

const aTexto = (base64) =>
  new TextDecoder().decode(Uint8Array.from(atob(base64.replace(/\s/g, '')), (c) => c.charCodeAt(0)));
