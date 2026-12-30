// Sincronización con el repositorio privado: lista.json y la carpeta fotos/.

import * as almacen from './almacen.js';
import { abrir, abrirSello, cerrar, cifras, cifrarFoto, descifrarFoto, partirFoto, sellar } from './candado.js';
import { juntar, leerCopia } from './copia.js';
import * as fotos from './fotos.js';
import { ErrorArchivo, baseSinMenuPerdido, compartido, escribirArchivo, fotosDe, fusionar, iguales, leerArchivo, reparar, unirPorNombre, vacio } from './fusion.js';
import { ErrorGitHub, aBase64, cliente } from './github.js';

const CLAVE = 'compra:conexion';
const INVITACION = 'compra:invitacion';
const ARCHIVO = 'lista.json';
const CADA = 15_000; // Mientras se está mirando. Si no hay cambios, GitHub no lo cuenta como petición.
const INTENTOS = 6;
const REVISAR = 60 * 60_000; // Cada cuánto se mira que el repositorio siga siendo privado.
const DESFASE = 60_000; // GitHub puede tardar este tiempo en servir lo último que se ha escrito.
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
let atrasadoDesde = 0; // Cuándo ha empezado a dar un archivo anterior al que aquí ya se conocía.
let ultimaRevision = 0;
let enCurso = null;
let repetir = false;
let temporizador;
let alCambiarEstado = () => {};

/** tipo: local | pendiente | al-dia | sin-conexion | error. `espera`: el error es que GitHub pide ir más despacio. */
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
  if (cambiaDeRepo && !anterior && !iguales(almacen.datosCompartidos(), vacio())) {
    if (!confirmarMezcla?.(info.full_name)) return false;
    if (fotosDe(almacen.datosCompartidos()).size) await fotos.marcarTodasPendientes();
  }
  if (conexion !== anterior || almacen.leerEstado().repo !== origen) throw new Error('La conexión ha cambiado. Vuelve a intentarlo.');
  if (cambiaDeRepo && anterior && almacen.hayPendientes()) {
    throw new Error('Quedan cambios sin enviar. Sincroniza la lista actual antes de cambiar de repositorio.');
  }
  const [retenida] = cambiaDeRepo && anterior ? almacen.retenidos() : [];
  if (retenida) {
    throw new Error(`En «${retenida.nombre}» quedan cambios sin enviar. Ábrela con su contraseña nueva antes de cambiar de repositorio.`);
  }
  almacen.prepararPara(info.full_name, Boolean(anterior));
  const nueva = { repo: info.full_name, llave };
  localStorage.setItem(CLAVE, JSON.stringify(nueva));
  localStorage.removeItem(INVITACION);
  usarConexion(nueva);
  if (enCurso) await enCurso;
  await sincronizar();
  return conexion === nueva;
}

export function desconectar() {
  localStorage.removeItem(CLAVE);
  localStorage.removeItem(INVITACION);
  usarConexion(null);
}

function usarConexion(nueva) {
  conexion = nueva;
  etag = null;
  atrasadoDesde = 0;
  ultimaRevision = 0;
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
  const sigo = () => {
    almacen.ponerAlDia();
    return conexion === mia && mia.repo === almacen.leerEstado().repo;
  };
  try {
    if (Date.now() - ultimaRevision > REVISAR) {
      const { private: privado } = await gh.repositorio();
      if (!sigo()) return;
      if (privado === false) {
        throw Object.assign(new ErrorArchivo(`${mia.repo} se ha hecho público: cualquiera puede ver tus listas. No se enviará nada hasta que vuelva a ser privado. Se cambia en GitHub, en los ajustes (Settings) de ese repositorio.`), { reintentar: true });
      }
      ultimaRevision = Date.now();
    }
    for (let intento = 1; ; intento++) {
      if (!sigo()) return;
      let baseAlPedir = almacen.leerEstado().base;
      const leido = await gh.leer(ARCHIVO, etag);
      const archivo = leido.texto ? leerArchivo(leido.texto) : null;
      const arreglado = archivo && reparar(archivo, baseAlPedir);
      const abierto = archivo && (await abrir(arreglado.datos, almacen.clavesConocidas(), baseAlPedir));
      if (abierto) abierto.datos = compartido(abierto.datos); // Una versión anterior puede haber recuperado de una copia lo que era solo de un dispositivo.
      if (!sigo()) return;
      // Si mientras se leía otra pestaña ha sincronizado, esa respuesta puede estar desfasada.
      if (baseAlPedir !== almacen.leerEstado().base) return programar(300);

      // Un archivo anterior al conocido suele ser una respuesta atrasada: darla por buena haría desaparecer lo último
      // unos segundos. Si pasado un rato sigue igual, es que alguien ha vuelto a poner uno antiguo.
      if (archivo?.rev < almacen.leerEstado().rev) {
        atrasadoDesde ||= Date.now();
        if (Date.now() - atrasadoDesde < DESFASE) return programar(3000);
      } else if (!leido.sinCambios) atrasadoDesde = 0;

      if (arreglado?.perdidos.length) {
        throw Object.assign(new ErrorArchivo('Hay algo mal escrito en lista.json y este dispositivo no sabe qué era. Abre la aplicación en otro que ya tuviera la lista y se arreglará solo, o corrígelo en GitHub.'), { reintentar: true });
      }

      almacen.cerrarComo(abierto?.datos ?? (leido.sinCambios ? baseAlPedir : null));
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

      // Lo que es solo de este dispositivo se aparta aquí: de este punto en adelante no existe.
      const inicio = primeraVez ? unirPorNombre(almacen.datosCompartidos(), remoto) : almacen.datosCompartidos();
      const fusion = fusionar(base, inicio, remoto);
      await subirFotos(gh, fusion, sigo);
      if (!sigo()) return;
      if (baseAlPedir !== almacen.leerEstado().base) return programar(300);

      if (iguales(fusion, remoto) && leido.texto !== null && !abierto?.sinCerrar && !arreglado?.reparado) {
        if (!leido.sinCambios) etag = leido.etag;
      } else {
        revRemota += 1;
        etag = null;
        menuDesde = Math.min(menuDesde, revRemota);
        const enviar = escribirArchivo(await cerrar(fusion, almacen.clavesConocidas()), revRemota, menuDesde);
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
        atrasadoDesde = 0;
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
      poner({ tipo: 'error', mensaje: error.message, espera: error.estado === 429, revisarLlave: [401, 403, 404].includes(error.estado) });
      if (error.reintentar || error.estado === 429 || error.estado === 409 || error.estado >= 500) programar(60_000);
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
  const hayCopiaCerrada = Object.values(almacen.datosCompartidos().listas).some((l) => l.copia); // Puede llevar las mismas fotos.
  const vencidas = Object.keys(cola).filter((id) => Date.now() - cola[id] > MARGEN_FOTOS && !(hayCopiaCerrada && partirFoto(id).clave));
  if (!vencidas.length) return;
  const subidas = await gh.carpeta('fotos');
  for (const id of vencidas) {
    if (!sigo()) return;
    const { archivo } = partirFoto(id);
    const suSha = subidas.get(`${archivo}.jpg`);
    if (suSha && !fotosDe(almacen.datosCompartidos()).has(id)) await gh.borrar(`fotos/${archivo}.jpg`, suSha, 'Borra una foto');
    delete cola[id];
  }
  if (sigo()) almacen.guardarFotosPorBorrar(cola);
}

// --- Lo que hay en GitHub ---

/** { kb, fotos }: lo que ocupa el repositorio, con su historial, y cuántas fotos hay ahora. */
export async function espacio() {
  const gh = cliente(conexion);
  const [{ size }, carpeta] = await Promise.all([gh.repositorio(), gh.carpeta('fotos')]).catch((e) => {
    throw traducir(e);
  });
  return { kb: size, fotos: carpeta.size };
}

/** Las fotos que hay en GitHub, para una copia: [archivo]. De las listas cerradas no se sabe cuáles son suyas. */
export async function fotosEnGitHub() {
  const gh = cliente(conexion);
  // Sin permiso para verlo, la carpeta parecería vacía: por eso se pregunta también por el repositorio.
  const [, carpeta] = await Promise.all([gh.repositorio(), gh.carpeta('fotos')]);
  return [...carpeta.keys()].map((nombre) => nombre.replace(/\.jpg$/, ''));
}

/** Tal como está allí: si es de una lista con contraseña, cifrada. */
export const bajarFoto = (archivo) => cliente(conexion).descargar(`fotos/${archivo}.jpg`);

/**
 * Lo que había entre dos momentos, como una copia de seguridad, o null si aún no había nada. Se junta cómo
 * estaba al final con cómo estaba al principio: así también sale lo que se borró entre medias.
 */
export async function deEntonces(desde, hasta) {
  const gh = cliente(conexion);
  try {
    const todas = await Promise.all([hasta, desde].map((fecha) => gh.versionDe(ARCHIVO, fecha)));
    const versiones = [...new Set(todas.filter(Boolean))];
    const textos = await Promise.all(versiones.map((version) => gh.leer(ARCHIVO, undefined, version)));
    const { claves } = almacen.leerEstado();
    const leidas = [];
    for (const { texto } of textos) if (texto) leidas.push((await abrir(leerCopia(texto).datos, claves)).datos);
    if (!leidas.length) return null;
    const deFotos = async (f) => {
      for (const version of versiones) {
        const hay = await f(version).catch((e) => {
          throw traducir(e);
        });
        if (hay) return hay;
      }
      return null;
    };
    return {
      datos: juntar(...leidas),
      foto: (archivo) => deFotos((version) => gh.descargar(`fotos/${archivo}.jpg`, version)),
      /** Las que había entonces y ya no están. */
      async archivos() {
        const [ahora, ...antes] = await Promise.all(['HEAD', ...versiones].map((version) => gh.carpeta('fotos', version))).catch((e) => {
          throw traducir(e);
        });
        const nombres = antes.flatMap((carpeta) => [...carpeta.keys()]).filter((nombre) => !ahora.has(nombre));
        return [...new Set(nombres)].map((nombre) => nombre.replace(/\.jpg$/, ''));
      },
    };
  } catch (e) {
    throw traducir(e);
  }
}

// --- Invitaciones ---
// Los datos van detrás de «#», la parte de la dirección que el navegador no envía a ningún servidor. Van
// cifrados con un código que se manda aparte: con el enlace solo no se puede hacer nada.

const CIFRAS = 12; // Con lo que cuesta probar cada uno, a ciegas se tardaría años.
const soloCifras = (codigo) => codigo.replace(/\D/g, '');

/** { codigo, enlace }. Son los mismos mientras no cambie la llave, para poder volver a mirarlos. */
export async function invitar() {
  let guardada;
  try {
    guardada = JSON.parse(localStorage.getItem(INVITACION));
  } catch {
    // Se hace otra.
  }
  if (!guardada?.codigo || !guardada.sello) {
    const { repo, llave } = conexion;
    const codigo = cifras(CIFRAS);
    guardada = { codigo, sello: await sellar(JSON.stringify([repo, llave]), codigo) };
    if (conexion?.llave !== llave || conexion.repo !== repo) throw new Error('La conexión ha cambiado. Vuelve a intentarlo.');
    localStorage.setItem(INVITACION, JSON.stringify(guardada));
  }
  // Acaba en «.fin» para notar si ha llegado cortado.
  return { codigo: guardada.codigo.replace(/(\d{4})(?=\d)/g, '$1 '), enlace: `${location.origin}${location.pathname}#unir=${guardada.sello}.fin` };
}

/** { sello }, que hay que abrir con su código; { repo, llave }, de las que se mandaban antes; o null si no es una invitación. */
export function leerInvitacion(texto) {
  const sello = texto.match(/#unir=(c1\.[\w-]{22}\.[\w-]+)\.fin/)?.[1];
  if (sello) return { sello };
  const datos = texto.match(/#unir=([\w-]+)/)?.[1];
  if (!datos) return null;
  try {
    return conDatos(atob(datos.replaceAll('-', '+').replaceAll('_', '/')));
  } catch {
    return null;
  }
}

function conDatos(texto) {
  const datos = JSON.parse(texto);
  if (!Array.isArray(datos)) return null;
  const [nombre, llave] = datos;
  const repo = typeof nombre === 'string' && leerRepo(nombre);
  return repo && typeof llave === 'string' && llave.trim() ? { repo, llave: llave.trim() } : null;
}

export async function abrirInvitacion(sello, codigo) {
  const escrito = soloCifras(codigo);
  if (escrito.length !== CIFRAS) throw new Error(`El código tiene ${CIFRAS} cifras. Has escrito ${escrito.length}.`);
  const texto = await abrirSello(sello, escrito).catch(() => {
    throw new Error('Ese código no es el de esta invitación. Compruébalo con quien te la ha mandado.');
  });
  return conDatos(texto);
}

/** Admite «usuario/repo» o la dirección completa de GitHub. */
export function leerRepo(texto) {
  const partes = String(texto).trim().replace(/^https?:\/\/github\.com\//i, '').replace(/(\.git)?\/*$/, '');
  return /^[\w.-]+\/[\w.-]+$/.test(partes) ? partes : null;
}
