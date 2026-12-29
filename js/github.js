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
      signal: AbortSignal.timeout?.(metodo === 'PUT' ? 60_000 : 20_000), // En navegadores antiguos no hay límite.
    });
  }

  async function repositorio() {
    const r = await pedir('');
    if (!r.ok) throw await error(r);
    return r.json();
  }

  /** De un archivo de más de 1 MB, GitHub solo dice cuál es: lo que lleva hay que pedirlo así. */
  async function grande(sha) {
    const r = await pedir(`/git/blobs/${sha}`);
    if (!r.ok) throw await error(r);
    return (await r.json()).content;
  }

  return {
    repositorio,

    /** { sinCambios } | { texto, sha, etag }, con texto null si el archivo aún no existe. `version`: la de otro momento. */
    async leer(ruta, etag, version) {
      const r = await pedir(`/contents/${ruta}${version ? `?ref=${version}` : ''}`, { etag });
      if (r.status === 304) return { sinCambios: true };
      if (r.status === 404) {
        await repositorio(); // Si lo que falla es el acceso al repositorio, lanza el error.
        return { texto: null, sha: undefined };
      }
      if (!r.ok) throw await error(r);
      const { content, sha, size } = await r.json();
      return { texto: size === 0 ? null : aTexto(content || (await grande(sha))), sha, etag: r.headers.get('ETag') };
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

    /** Cuál era la última versión de ese archivo en esa fecha, o null si aún no existía. */
    async versionDe(ruta, fecha) {
      const r = await pedir(`/commits?path=${ruta}&until=${fecha.toISOString()}&per_page=1`);
      if (r.status === 409) return null; // El repositorio está vacío.
      if (!r.ok) throw await error(r);
      return (await r.json())[0]?.sha ?? null;
    },

    async descargar(ruta, version) {
      const r = await pedir(`/contents/${ruta}${version ? `?ref=${version}` : ''}`, { acepta: 'application/vnd.github.raw+json' });
      if (r.status === 404) return null;
      if (!r.ok) throw await error(r);
      return r.blob();
    },

    /** Map de nombre de archivo a sha. Se pide como árbol porque de la otra forma GitHub solo da los 1.000 primeros. */
    async carpeta(ruta, version = 'HEAD') {
      const r = await pedir(`/git/trees/${version}:${ruta}`);
      if (r.status === 404 || r.status === 409) return new Map(); // Sin fotos, o el repositorio entero vacío.
      if (!r.ok) throw await error(r);
      return new Map((await r.json()).tree.map((f) => [f.path, f.sha]));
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
  // A veces solo lo dice el texto, con el mismo 403 que cuando falta un permiso.
  const frenado = async () => r.status === 403 && /rate limit|abuse/i.test(await r.text().catch(() => ''));
  if (r.status === 429 || r.headers.get('X-RateLimit-Remaining') === '0' || r.headers.get('Retry-After') || (await frenado())) {
    return new ErrorGitHub(429, 'GitHub ha recibido muchos cambios seguidos y pide esperar un poco. No hay que hacer nada: lo tuyo está guardado aquí y se enviará solo.');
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
