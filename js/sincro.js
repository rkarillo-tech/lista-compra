// Sincronización con el repositorio privado: lista.json y la carpeta fotos/.

import * as almacen from './almacen.js';
import { abrir, cerrar, cifrarFoto, descifrarFoto, partirFoto } from './candado.js';
import * as fotos from './fotos.js';
import { ErrorArchivo, baseSinMenuPerdido, escribirArchivo, fotosDe, fusionar, iguales, leerArchivo, unirPorNombre, vacio } from './fusion.js';
import { ErrorGitHub, aBase64, cliente } from './github.js';

const CLAVE = 'compra:conexion';
const ARCHIVO = 'lista.json';
const CADA = 15_000; // Mientras se está mirando. Si no hay cambios, GitHub no lo cuenta como petición.
const INTENTOS = 6;
const MARGEN_FOTOS = 60_000; // Una foto quitada tarda esto en borrarse, para poder deshacer.

function leerConexion() {
  try {
    const datos = JSON.parse(localStorage.getItem(CLAVE));
    if (datos?.repo && leerRepo(datos.repo) === datos.repo && typeof datos.llave === 'string' && datos.llave) return datos;
  } catch {
    // Una conexión ilegible no impide seguir usando la copia local.
  }
  return null;
}

let conexion = leerConexion();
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
  // Si la copia de este dispositivo se ha perdido, vuelve a bajar la lista a la que está conectado.
  if (conexion && !almacen.leerEstado().repo) almacen.prepararPara(conexion.repo);
  prepararDescarga();
  almacen.alCambiar(({ propio }) => propio && programar(800));
  addEventListener('storage', ({ key }) => {
    etag = null; // La copia base podría haber cambiado en otra pestaña.
    if (key !== CLAVE && key !== null) return;
    usarConexion(leerConexion());
    sincronizar();
  });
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
  fotos.usarDescarga(conexion && (async (foto) => {
    const { archivo, clave } = partirFoto(foto);
    const blob = await cliente(conexion).descargar(`fotos/${archivo}.jpg`);
    return blob && clave ? descifrarFoto(blob, clave) : blob;
  }));
}

export async function conectar({ repo, llave }, confirmarMezcla) {
  const anterior = conexion;
  const gh = cliente({ repo, llave });
  const info = await gh.repositorio().catch((e) => {
    throw traducir(e);
  });
  if (!info.private) {
    throw new Error('Ese repositorio es público y cualquiera vería tu lista. Hazlo privado y vuelve a intentarlo.');
  }
  const origen = almacen.leerEstado().repo;
  const cambiaDeRepo = origen !== info.full_name;
  if (cambiaDeRepo && anterior) {
    // Antes de sustituir la copia local, comprueba que la nueva se puede leer.
    const { texto } = await gh.leer(ARCHIVO).catch((e) => {
      throw traducir(e);
    });
    if (texto !== null) leerArchivo(texto);
  }
  if (cambiaDeRepo && !anterior && !iguales(almacen.datos(), vacio())) {
    if (!confirmarMezcla?.(info.full_name)) return false;
    if (fotosDe(almacen.datos()).size) await fotos.marcarTodasPendientes();
  }
  if (conexion !== anterior || almacen.leerEstado().repo !== origen) throw new Error('La conexión ha cambiado. Vuelve a intentarlo.');
  if (cambiaDeRepo && anterior && almacen.hayPendientes()) {
    throw new Error('Quedan cambios sin enviar. Sincroniza la lista actual antes de cambiar de repositorio.');
  }
  almacen.prepararPara(info.full_name, Boolean(anterior));
  const nueva = { repo: info.full_name, llave };
  localStorage.setItem(CLAVE, JSON.stringify(nueva));
  usarConexion(nueva);
  if (enCurso) await enCurso;
  await sincronizar();
  return conexion === nueva;
}

export function desconectar() {
  localStorage.removeItem(CLAVE);
  usarConexion(null);
}

function usarConexion(nueva) {
  conexion = nueva;
  etag = null;
  ultimaEscritura = 0;
  clearTimeout(temporizador);
  prepararDescarga();
  poner({ tipo: nueva ? 'pendiente' : 'local', hora: undefined });
}

export function sincronizar() {
  if (!conexion || conexion.repo !== almacen.leerEstado().repo) return Promise.resolve();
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
  const sigo = () => conexion === mia && mia.repo === almacen.leerEstado().repo;
  try {
    for (let intento = 1; ; intento++) {
      if (!sigo()) return;
      let baseAlPedir = almacen.leerEstado().base;
      const leido = await gh.leer(ARCHIVO, etag);
      const archivo = leido.texto ? leerArchivo(leido.texto) : null;
      const abierto = archivo && (await abrir(archivo.datos, almacen.leerEstado().claves, baseAlPedir));
      if (!sigo()) return;
      // Si mientras se leía otra pestaña ha sincronizado, esa respuesta puede estar desfasada.
      if (baseAlPedir !== almacen.leerEstado().base) return programar(300);

      // GitHub puede tardar unos segundos en servir lo que acabamos de escribir.
      if (archivo?.rev < almacen.leerEstado().rev && Date.now() - ultimaEscritura < 60_000) return programar(3000);

      almacen.cerrarComo(abierto?.datos ?? (leido.sinCambios ? baseAlPedir : vacio()));
      let { base, rev } = almacen.leerEstado();
      baseAlPedir = base;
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
          remoto = abierto.datos;
          revRemota = archivo.rev;
          menuDesde = archivo.menuDesde;
          base = baseSinMenuPerdido(base, rev ?? 0, { ...archivo, datos: remoto });
        }
      }

      const inicio = primeraVez ? unirPorNombre(almacen.datos(), remoto) : almacen.datos();
      const fusion = fusionar(base, inicio, remoto);
      await subirFotos(gh, fusion, sigo);
      if (!sigo()) return;
      if (baseAlPedir !== almacen.leerEstado().base) return programar(300);

      if (iguales(fusion, remoto) && leido.texto !== null && !abierto?.sinCerrar) {
        if (!leido.sinCambios) etag = leido.etag;
      } else {
        revRemota += 1;
        etag = null;
        menuDesde = Math.min(menuDesde, revRemota);
        const enviar = escribirArchivo(await cerrar(fusion, almacen.leerEstado().claves), revRemota, menuDesde);
        if (!sigo()) return;
        const nueva = await gh.escribir(ARCHIVO, aBase64(enviar), sha, 'Actualiza la lista');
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
        // Mientras se guardaba se ha abierto o cerrado una lista: se vuelve a leer, ya con ella así.
        if (baseAlPedir !== almacen.leerEstado().base) return programar(300);
      }
      almacen.asentar(inicio, fusion, revRemota, primeraVez ? remoto : null);
      break;
    }
    await borrarFotosSobrantes(gh, sigo);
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
async function subirFotos(gh, datos, sigo) {
  for (const { id, blob } of await fotos.pendientes(fotosDe(datos))) {
    const { archivo, clave } = partirFoto(id);
    const ruta = `fotos/${archivo}.jpg`;
    const contenido = await fotos.enBase64(clave ? await cifrarFoto(blob, clave) : blob);
    for (let intento = 1; sigo(); intento++) {
      if (await gh.escribir(ruta, contenido, undefined, 'Añade una foto')) break;
      if (!sigo()) return;
      if ((await gh.carpeta('fotos')).has(`${archivo}.jpg`)) break; // Ya estaba subida.
      if (intento === INTENTOS) throw new ErrorGitHub(409, 'No se ha podido subir una foto. Se reintentará sola.');
    }
    if (!sigo()) return;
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

async function borrarFotosSobrantes(gh, sigo) {
  const cola = { ...almacen.leerEstado().fotosPorBorrar };
  const vencidas = Object.keys(cola).filter((id) => Date.now() - cola[id] > MARGEN_FOTOS);
  if (!vencidas.length) return;
  const subidas = await gh.carpeta('fotos');
  for (const id of vencidas) {
    if (!sigo()) return;
    const { archivo } = partirFoto(id);
    const suSha = subidas.get(`${archivo}.jpg`);
    if (suSha && !fotosDe(almacen.datos()).has(id)) await gh.borrar(`fotos/${archivo}.jpg`, suSha, 'Borra una foto');
    delete cola[id];
  }
  if (sigo()) almacen.guardarFotosPorBorrar(cola);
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
    const datos = JSON.parse(atob(codigo.replaceAll('-', '+').replaceAll('_', '/')));
    if (!Array.isArray(datos)) return null;
    const [nombre, llave] = datos;
    const repo = typeof nombre === 'string' && leerRepo(nombre);
    return repo && typeof llave === 'string' && llave.trim() ? { repo, llave: llave.trim() } : null;
  } catch {
    return null;
  }
}

/** Admite «usuario/repo» o la dirección completa de GitHub. */
export function leerRepo(texto) {
  const partes = String(texto).trim().replace(/^https?:\/\/github\.com\//i, '').replace(/(\.git)?\/*$/, '');
  return /^[\w.-]+\/[\w.-]+$/.test(partes) ? partes : null;
}
