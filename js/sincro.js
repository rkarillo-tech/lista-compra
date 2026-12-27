// Sincronización con el repositorio privado: lista.json y la carpeta fotos/.

import * as almacen from './almacen.js';
import * as fotos from './fotos.js';
import { ErrorArchivo, baseSinMenuPerdido, escribirArchivo, fotosDe, fusionar, iguales, leerArchivo, vacio } from './fusion.js';
import { ErrorGitHub, aBase64, cliente } from './github.js';

const CLAVE = 'compra:conexion';
const ARCHIVO = 'lista.json';
const CADA = 15_000; // Mientras se está mirando. Si no hay cambios, GitHub no lo cuenta como petición.
const INTENTOS = 6;
const MARGEN_FOTOS = 60_000; // Una foto quitada tarda esto en borrarse, para poder deshacer.

let conexion = JSON.parse(localStorage.getItem(CLAVE) ?? 'null');
let estado = { tipo: conexion ? 'pendiente' : 'local' };
let etag = null; // Solo tiene valor si lo que hay en GitHub es igual que `base`.
let sha;
let menuDesde = 0; // Como lo dice el archivo. Infinity: no tiene menú, lo ha escrito una versión que no lo conoce.
let ultimaEscritura = 0;
let enCurso = null;
let repetir = false;
let temporizador;
let alCambiarEstado = () => {};

/** tipo: local | pendiente | al-dia | sin-conexion | error */
export const leerEstado = () => ({ ...estado, repo: conexion?.repo });

function poner(nuevo) {
  estado = { hora: estado.hora, ...nuevo };
  alCambiarEstado();
}

export function iniciar(alCambiar) {
  alCambiarEstado = alCambiar;
  prepararDescarga();
  almacen.alCambiar(({ propio }) => propio && programar(800));
  addEventListener('online', () => sincronizar());
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden || almacen.hayPendientes()) sincronizar();
  });
  setInterval(() => !document.hidden && estado.tipo !== 'error' && sincronizar(), CADA);
  sincronizar();
}

function programar(ms) {
  clearTimeout(temporizador);
  temporizador = setTimeout(sincronizar, ms);
}

function prepararDescarga() {
  fotos.usarDescarga(conexion && ((id) => cliente(conexion).descargar(`fotos/${id}.jpg`)));
}

export async function conectar({ repo, llave }) {
  const info = await cliente({ repo, llave }).repositorio().catch((e) => {
    throw traducir(e);
  });
  if (!info.private) {
    throw new Error('Ese repositorio es público y cualquiera vería tu lista. Hazlo privado y vuelve a intentarlo.');
  }
  const cambiaDeRepo = almacen.leerEstado().repo !== info.full_name;
  almacen.prepararPara(info.full_name, Boolean(conexion));
  if (cambiaDeRepo) await fotos.marcarTodasPendientes().catch(() => {});
  usarConexion({ repo: info.full_name, llave });
  if (enCurso) await enCurso;
  await sincronizar();
}

export function desconectar() {
  usarConexion(null);
  poner({ tipo: 'local' });
}

function usarConexion(nueva) {
  conexion = nueva;
  etag = null;
  if (nueva) localStorage.setItem(CLAVE, JSON.stringify(nueva));
  else localStorage.removeItem(CLAVE);
  prepararDescarga();
}

export function sincronizar() {
  if (!conexion) return Promise.resolve();
  if (enCurso) {
    repetir = true;
    return enCurso;
  }
  enCurso = pasada(conexion).finally(() => {
    enCurso = null;
    if (repetir) programar(200);
    repetir = false;
  });
  return enCurso;
}

async function pasada(mia) {
  const gh = cliente(mia);
  const sigo = () => conexion === mia;
  try {
    for (let intento = 1; ; intento++) {
      const leido = await gh.leer(ARCHIVO, etag);
      if (!sigo()) return;

      let { base, rev } = almacen.leerEstado();
      const primeraVez = rev === null;
      let remoto = base;
      let revRemota = rev ?? 0;
      if (!leido.sinCambios) {
        sha = leido.sha;
        if (leido.texto === null) {
          // No hay archivo (o lo han borrado a mano): se crea con lo que hay aquí.
          remoto = vacio();
          base = vacio();
          menuDesde = 0;
        } else {
          const archivo = leerArchivo(leido.texto);
          // GitHub puede tardar unos segundos en servir lo que acabamos de escribir.
          if (archivo.rev < revRemota && Date.now() - ultimaEscritura < 60_000) return programar(3000);
          remoto = archivo.datos;
          revRemota = archivo.rev;
          menuDesde = archivo.menuDesde;
          base = baseSinMenuPerdido(base, rev ?? 0, archivo);
        }
      }

      const inicio = primeraVez ? almacen.unirConRemoto(remoto) : almacen.datos();
      const fusion = fusionar(base, inicio, remoto);
      await subirFotos(gh, fusion);
      if (!sigo()) return;

      if (iguales(fusion, remoto) && leido.texto !== null) {
        if (!leido.sinCambios) etag = leido.etag;
      } else {
        revRemota += 1;
        etag = null;
        menuDesde = Math.min(menuDesde, revRemota);
        const nueva = await gh.escribir(ARCHIVO, aBase64(escribirArchivo(fusion, revRemota, menuDesde)), sha, 'Actualiza la lista');
        if (!sigo()) return;
        if (!nueva) {
          // Otra persona ha guardado justo antes: se vuelve a leer y a fusionar.
          if (intento === INTENTOS) throw new ErrorGitHub(409, 'No se ha podido guardar. Se reintentará solo.');
          await new Promise((ok) => setTimeout(ok, 150 * 2 ** intento * Math.random()));
          continue;
        }
        sha = nueva;
        ultimaEscritura = Date.now();
        apuntarFotosSobrantes([base, inicio], fusion);
      }
      almacen.asentar(inicio, fusion, revRemota);
      break;
    }
    await borrarFotosSobrantes(gh);
    if (!sigo()) return;
    poner({ tipo: 'al-dia', hora: Date.now() });
    if (almacen.hayPendientes()) programar(300);
  } catch (e) {
    if (!sigo()) return;
    const error = traducir(e);
    if (error.sinConexion) poner({ tipo: 'sin-conexion' });
    else {
      poner({ tipo: 'error', mensaje: error.message, revisarLlave: [401, 403, 404].includes(error.estado) });
      if (error.estado === 429 || error.estado === 409 || error.estado >= 500) programar(60_000);
    }
  }
}

function traducir(e) {
  if (e instanceof ErrorGitHub || e instanceof ErrorArchivo) return e;
  if (e instanceof TypeError || e.name === 'TimeoutError' || e.name === 'AbortError') {
    return Object.assign(new Error('No hay conexión con GitHub.'), { sinConexion: true });
  }
  console.error(e);
  return e;
}

// Las fotos se suben antes que la lista: quien vea el artículo ya puede ver su foto.
async function subirFotos(gh, datos) {
  for (const { id, blob } of await fotos.pendientes(fotosDe(datos))) {
    const ruta = `fotos/${id}.jpg`;
    const contenido = await fotos.enBase64(blob);
    for (let intento = 1; !(await gh.escribir(ruta, contenido, undefined, 'Añade una foto')); intento++) {
      if ((await gh.carpeta('fotos')).has(`${id}.jpg`)) break; // Ya estaba subida.
      if (intento === INTENTOS) throw new ErrorGitHub(409, 'No se ha podido subir una foto. Se reintentará sola.');
    }
    await fotos.marcarSubida(id, blob);
  }
}

function apuntarFotosSobrantes(antes, despues) {
  const enUso = fotosDe(despues);
  const cola = { ...almacen.leerEstado().fotosPorBorrar };
  for (const datos of antes) {
    for (const id of fotosDe(datos)) if (!enUso.has(id)) cola[id] ??= Date.now();
  }
  almacen.guardarFotosPorBorrar(cola);
}

async function borrarFotosSobrantes(gh) {
  const cola = { ...almacen.leerEstado().fotosPorBorrar };
  const vencidas = Object.keys(cola).filter((id) => Date.now() - cola[id] > MARGEN_FOTOS);
  if (!vencidas.length) return;
  const enUso = fotosDe(almacen.datos());
  const subidas = await gh.carpeta('fotos');
  for (const id of vencidas) {
    const suSha = subidas.get(`${id}.jpg`);
    if (suSha && !enUso.has(id)) await gh.borrar(`fotos/${id}.jpg`, suSha, 'Borra una foto');
    delete cola[id];
  }
  almacen.guardarFotosPorBorrar(cola);
}

// --- Invitaciones ---
// Los datos van detrás de «#», la parte de la dirección que el navegador no envía a ningún servidor.

export function enlaceInvitacion() {
  const codigo = aBase64(JSON.stringify([conexion.repo, conexion.llave]))
    .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  return `${location.origin}${location.pathname}#unir=${codigo}`;
}

/** Devuelve { repo, llave }, o null si el texto no es una invitación. */
export function leerInvitacion(texto) {
  const codigo = texto.match(/#unir=([\w-]+)/)?.[1];
  if (!codigo) return null;
  try {
    const [repo, llave] = JSON.parse(atob(codigo.replaceAll('-', '+').replaceAll('_', '/')));
    return leerRepo(repo) && typeof llave === 'string' && llave ? { repo, llave } : null;
  } catch {
    return null;
  }
}

/** Admite «usuario/repo» o la dirección completa de GitHub. */
export function leerRepo(texto) {
  const partes = String(texto).trim().replace(/^https?:\/\/github\.com\//i, '').replace(/(\.git)?\/*$/, '');
  return /^[\w.-]+\/[\w.-]+$/.test(partes) ? partes : null;
}
