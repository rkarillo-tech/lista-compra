// Interfaz. Pinta lo que hay en el almacén y le pasa lo que hace cada persona.

import * as almacen from './almacen.js';
import * as fotos from './fotos.js';
import { FUTURAS, fotosDe, normal } from './fusion.js';
import * as sincro from './sincro.js';

const SUGERENCIAS = ['Supermercado', 'Frutería', 'Farmacia', 'Ferretería'];
const $ = (selector, raiz = document) => raiz.querySelector(selector);

function el(etiqueta, props, ...hijos) {
  const nodo = document.createElement(etiqueta);
  for (const [clave, valor] of Object.entries(props ?? {})) {
    if (clave.startsWith('on')) nodo.addEventListener(clave.slice(2), valor);
    else if (clave in nodo) nodo[clave] = valor;
    else nodo.setAttribute(clave, valor);
  }
  nodo.append(...hijos.filter(Boolean));
  return nodo;
}

// --- Qué se está viendo ---

// En el móvil se ve el índice (lista: null) o una lista. En pantalla ancha, todas a la vez.
const ancha = matchMedia('(min-width: 760px)');
const ui = { vista: 'compra', lista: null, ...JSON.parse(localStorage.getItem('compra:vista') ?? '{}') };
if (ancha.matches) ui.lista = null;

const sitio = () => ({ vista: ui.vista, lista: ui.lista });
const enIndice = () => ui.vista === 'compra' && !ui.lista;

function ver(cambios) {
  const nuevo = { ...sitio(), ...cambios };
  if (nuevo.vista !== ui.vista || nuevo.lista !== ui.lista) {
    const estado = { ...nuevo, desdeIndice: enIndice() };
    // Una ventana que se cierra no es un sitio al que volver: se sustituye.
    if (history.state?.dialogo) history.replaceState(estado, '');
    else history.pushState(estado, '');
  }
  mostrar(nuevo);
}

function mostrar({ vista, lista }) {
  Object.assign(ui, { vista, lista });
  localStorage.setItem('compra:vista', JSON.stringify(sitio()));
  pintar();
  scrollTo(0, 0);
}

const entrar = (id) => ver({ vista: 'compra', lista: ancha.matches ? null : id });

/** La flecha de cada lista. Si se venía del índice, retrocede en vez de añadir otro paso. */
function volverAlIndice() {
  if (!ui.lista) return;
  if (history.state?.desdeIndice) history.back();
  else ver({ lista: null });
}

// El botón o gesto «atrás» del móvil y la flecha del navegador hacen lo mismo que la de la
// aplicación, y además cierran la ventana que esté abierta.

let faltaVolver = false; // Hay una ventana en el historial que aún no se ha quitado.

function abrir(dialogo) {
  history.pushState({ ...sitio(), dialogo: true }, '');
  faltaVolver = true;
  dialogo.showModal();
}

// El evento «close» puede llegar tarde, incluso junto al de otra ventana: solo cuenta una vez.
function alCerrar() {
  if (!faltaVolver || $('dialog[open]')) return;
  faltaVolver = false;
  if (history.state?.dialogo) history.back();
}

addEventListener('popstate', ({ state }) => {
  const abierto = $('dialog[open]');
  if (abierto) {
    faltaVolver = false;
    return abierto.close();
  }
  if (!state) return;
  if (state.dialogo) return history.back();
  if (state.vista === ui.vista && state.lista === ui.lista) return;
  if (state.lista && !almacen.datos().listas[state.lista]) {
    // Esa lista ya no existe: se vuelve al índice.
    if (state.desdeIndice) return history.back();
    history.replaceState({ vista: state.vista, lista: null }, '');
    return mostrar({ vista: state.vista, lista: null });
  }
  mostrar(state);
});

// --- Pintado ---

const lapiz = () => $('#lapiz').content.firstElementChild.cloneNode(true);
const secciones = new Map(); // id de lista -> <section>
const firmas = new WeakMap(); // <ul> -> contenido pintado, para no repetirlo

function pintar() {
  const antes = posiciones();
  const foco = focoActual();
  const listas = almacen.listas();
  if (!listas.some((l) => l.id === ui.lista)) ui.lista = null;

  for (const boton of document.querySelectorAll('[data-vista]')) {
    if (boton.dataset.vista === ui.vista) boton.setAttribute('aria-current', 'page');
    else boton.removeAttribute('aria-current');
  }
  $('#vista-compra').hidden = ui.vista !== 'compra';
  $('#vista-futuras').hidden = ui.vista !== 'futuras';
  $('#bienvenida').hidden = listas.length > 0;
  $('#indice').hidden = listas.length === 0;
  $('#columnas').hidden = listas.length === 0;
  $('#vista-compra').classList.toggle('dentro', Boolean(ui.lista));

  pintarIndice(listas);
  pintarColumnas(listas);
  pintarFuturas();
  animar(antes);
  recuperarFoco(foco);
}

function pintarIndice(listas) {
  const entradas = listas.map(({ id, nombre }) => {
    return { id, nombre, pendientes: almacen.articulosDe(id).filter((a) => !a.hecho).length };
  });
  rellenar($('#indice ul'), entradas, ({ id, nombre, pendientes }) =>
    el('li', null,
      el('button', { type: 'button', onclick: () => entrar(id) },
        el('span', { className: 'nombre' }, nombre),
        pendientes > 0 && el('span', { className: 'cuenta', 'aria-label': `${pendientes} por comprar` }, String(pendientes)))));
}

const nuevaColumna = el('button', { type: 'button', className: 'nueva-columna', onclick: () => abrirLista() }, '+ Nueva lista');

function pintarColumnas(listas) {
  const columnas = $('#columnas');
  for (const [id, seccion] of secciones) {
    if (listas.some((l) => l.id === id)) continue;
    seccion.remove();
    secciones.delete(id);
  }
  for (const l of listas) {
    if (!secciones.has(l.id)) secciones.set(l.id, crearSeccion(l.id));
    const seccion = secciones.get(l.id);
    seccion.classList.toggle('activa', l.id === ui.lista);
    $('.etiqueta', seccion).textContent = l.nombre;
    $('.editar-lista', seccion).setAttribute('aria-label', `Cambiar el nombre o eliminar ${l.nombre}`);
    $('.anadir input', seccion).setAttribute('aria-label', `Añadir a ${l.nombre}`);

    const todos = almacen.articulosDe(l.id);
    const hechos = todos.filter((a) => a.hecho);
    const pendientes = todos.filter((a) => !a.hecho);
    rellenar($('.pendientes', seccion), pendientes, fila);
    rellenar($('.hechos', seccion), hechos, fila);
    $('.nada', seccion).hidden = pendientes.length > 0;
    $('.comprado', seccion).hidden = hechos.length === 0;
  }
  // Solo se recoloca si el orden ha cambiado: mover un nodo le quita el foco.
  const orden = [...listas.map((l) => secciones.get(l.id)), nuevaColumna];
  if (orden.some((nodo, i) => columnas.children[i] !== nodo)) columnas.replaceChildren(...orden);
}

function crearSeccion(id) {
  const seccion = $('#plantilla-lista').content.cloneNode(true).firstElementChild;
  $('.volver', seccion).onclick = volverAlIndice;
  $('.editar-lista', seccion).append(lapiz());
  $('.editar-lista', seccion).onclick = () => abrirLista(id);
  $('.comprado button', seccion).onclick = () => {
    const ids = almacen.articulosDe(id).filter((a) => a.hecho).map((a) => a.id);
    borrarConDeshacer(ids, ids.length === 1 ? '1 artículo quitado' : `${ids.length} artículos quitados`);
  };
  $('form', seccion).onsubmit = (e) => anadirDesde(e, id);
  return seccion;
}

function rellenar(ul, elementos, crear) {
  const firma = JSON.stringify(elementos);
  if (firmas.get(ul) === firma) return;
  firmas.set(ul, firma);
  ul.replaceChildren(...elementos.map(crear));
}

function fila(a) {
  const casilla = el('input', {
    type: 'checkbox',
    checked: a.hecho === true,
    onchange: () => almacen.editar(a.id, { hecho: casilla.checked }, a),
  });
  const li = el('li', { className: a.hecho ? 'fila hecha' : 'fila' },
    el('label', null, casilla,
      el('span', { className: 'texto' }, a.texto, a.nota && el('small', null, ...conEnlaces(a.nota)))),
    el('button', { type: 'button', className: 'icono editar', 'aria-label': `Editar ${a.texto}`, onclick: () => abrirArticulo(a) },
      a.foto ? imagen(a.foto) : lapiz()));
  li.dataset.id = a.id;
  return li;
}

function pintarFuturas() {
  const articulos = almacen.articulosDe(FUTURAS).reverse();
  $('#sin-futuras').hidden = articulos.length > 0;
  rellenar($('#tarjetas'), articulos, tarjeta);
}

function tarjeta(a) {
  const li = el('li', { className: 'tarjeta' },
    el('button', { type: 'button', className: 'abrir', onclick: () => abrirArticulo(a) },
      el('span', { className: 'marco' },
        a.foto ? imagen(a.foto) : el('span', { className: 'inicial', 'aria-hidden': 'true' }, [...a.texto][0].toUpperCase())),
      a.texto),
    a.nota && el('p', null, ...conEnlaces(a.nota)));
  li.dataset.id = a.id;
  return li;
}

function imagen(id) {
  const img = el('img', { alt: '' });
  const lista = fotos.enlaceListo(id);
  if (lista) img.src = lista;
  else fotos.enlace(id).then((url) => url && (img.src = url));
  return img;
}

/** Convierte las direcciones web de una nota en enlaces cortos. */
function conEnlaces(nota) {
  return nota.split(/(https?:\/\/[^\s]+)/).filter(Boolean).map((trozo) => {
    if (!/^https?:\/\//.test(trozo) || !URL.canParse(trozo)) return trozo;
    return el('a', { href: trozo, target: '_blank', rel: 'noopener noreferrer' }, new URL(trozo).hostname.replace(/^www\./, ''));
  });
}

// Cada artículo se desliza hasta su nuevo sitio, para no perderlo de vista al marcarlo.

function posiciones() {
  const salida = new Map();
  for (const nodo of document.querySelectorAll('[data-id]')) {
    if (nodo.offsetParent) salida.set(nodo.dataset.id, nodo.getBoundingClientRect());
  }
  return salida;
}

function animar(antes) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const [id, a] of antes) {
    const nodo = $(`[data-id="${id}"]`);
    if (!nodo?.offsetParent) continue;
    const d = nodo.getBoundingClientRect();
    const x = a.left - d.left;
    const y = a.top - d.top;
    if (!x && !y) continue;
    nodo.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { duration: 220, easing: 'ease-out' });
  }
}

function focoActual() {
  const activo = document.activeElement;
  const id = activo?.closest('[data-id]')?.dataset.id;
  return id && { id, selector: activo.localName };
}

function recuperarFoco(foco) {
  if (!foco || document.activeElement?.closest('[data-id]')) return;
  $(`[data-id="${foco.id}"] ${foco.selector}`)?.focus({ preventScroll: true });
}

// --- Añadir y borrar ---

function anadirDesde(evento, lista) {
  evento.preventDefault();
  const campo = evento.target.elements.texto;
  campo.focus();
  if (!campo.value.trim()) return;
  const total = almacen.articulosDe(lista).length;
  const id = almacen.anadir(lista, campo.value);
  campo.value = '';
  const nodo = $(`[data-id="${id}"]`);
  nodo?.scrollIntoView({ block: 'nearest' });
  if (almacen.articulosDe(lista).length === total) resaltar(nodo); // Ya estaba.
}

function resaltar(nodo) {
  nodo?.classList.add('resaltada');
  nodo?.addEventListener('animationend', () => nodo.classList.remove('resaltada'), { once: true });
}

function borrarConDeshacer(ids, texto) {
  const borrado = almacen.borrarArticulos(ids);
  avisar(texto, () => almacen.restaurar(borrado));
}

let relojAviso;
function avisar(texto, deshacer) {
  const aviso = $('#aviso');
  const ocultar = () => (aviso.hidden = true);
  aviso.replaceChildren(texto, deshacer
    ? el('button', { type: 'button', onclick: () => { deshacer(); ocultar(); } }, 'Deshacer')
    : '');
  aviso.hidden = false;
  clearTimeout(relojAviso);
  relojAviso = setTimeout(ocultar, deshacer ? 7000 : 3000);
}

// --- Ventana de artículo ---

const dArticulo = $('#d-articulo');
const fArticulo = $('form', dArticulo);
let editando; // { original, fotoNueva, sinFoto, vistaPrevia }

function abrirArticulo(original) {
  editando = { original };
  const nuevo = !original.id;
  $('#t-articulo').textContent = nuevo ? 'Añadir' : 'Editar';
  $('#borrar-articulo').hidden = nuevo;
  fArticulo.elements.texto.value = original.texto ?? '';
  fArticulo.elements.nota.value = original.nota ?? '';
  $('#destinos').replaceChildren(
    ...[...almacen.listas(), { id: FUTURAS, nombre: 'Futuras' }].map((l) =>
      el('label', null, el('input', { type: 'radio', name: 'lista', value: l.id, checked: l.id === original.lista }), l.nombre)),
  );
  mostrarFoto(null);
  if (original.foto) fotos.enlace(original.foto).then((url) => editando?.original === original && !editando.fotoNueva && mostrarFoto(url, true));
  abrir(dArticulo);
  if (nuevo) fArticulo.elements.texto.focus();
}

function mostrarFoto(url, hay = Boolean(url)) {
  const img = $('#foto-articulo');
  if (url) img.src = url;
  img.hidden = !url;
  $('#quitar-foto').hidden = !hay;
  $('#texto-foto').textContent = hay ? 'Cambiar foto' : 'Añadir foto';
}

async function elegirFoto(campo) {
  const [archivo] = campo.files;
  campo.value = '';
  if (!archivo) return null;
  try {
    return await fotos.reducir(archivo);
  } catch {
    avisar('No se puede abrir esa imagen. Prueba con otra.');
    return null;
  }
}

function ponerFotoNueva(blob) {
  if (editando.vistaPrevia) URL.revokeObjectURL(editando.vistaPrevia);
  Object.assign(editando, { fotoNueva: blob, sinFoto: false, vistaPrevia: URL.createObjectURL(blob) });
  mostrarFoto(editando.vistaPrevia);
}

$('#elegir-foto').onchange = async (e) => {
  const blob = await elegirFoto(e.target);
  if (blob && dArticulo.open) ponerFotoNueva(blob);
};

$('#foto-futura').onchange = async (e) => {
  const blob = await elegirFoto(e.target);
  if (!blob) return;
  const campo = $('#anadir-futura').elements.texto;
  abrirArticulo({ lista: FUTURAS, texto: campo.value });
  campo.value = '';
  ponerFotoNueva(blob);
};

$('#quitar-foto').onclick = () => {
  Object.assign(editando, { fotoNueva: null, sinFoto: true });
  mostrarFoto(null);
};

fArticulo.onsubmit = async (e) => {
  e.preventDefault();
  const { original, fotoNueva, sinFoto } = editando;
  const { texto, nota, lista } = fArticulo.elements;
  if (!texto.value.trim()) return texto.focus();

  let foto = sinFoto ? undefined : original.foto;
  if (fotoNueva) {
    foto = almacen.nuevoId();
    try {
      await fotos.guardar(foto, fotoNueva);
    } catch {
      return avisar('No queda sitio en este dispositivo para guardar la foto.');
    }
  }

  const campos = { texto: texto.value.trim(), nota: nota.value.trim() || undefined, foto, lista: lista.value };
  dArticulo.close();
  if (!original.id) {
    almacen.anadir(campos.lista, campos.texto, { nota: campos.nota, foto });
    return;
  }
  // Solo lo que ha cambiado, para no pisar lo que otra persona haya tocado mientras tanto.
  for (const clave of Object.keys(campos)) if (campos[clave] === original[clave]) delete campos[clave];
  if (!Object.keys(campos).length) return;
  if (campos.lista) campos.hecho = false;
  const { id, ...respaldo } = original;
  almacen.editar(id, campos, respaldo);
  if (campos.lista) {
    const destino = campos.lista === FUTURAS ? 'Futuras' : almacen.datos().listas[campos.lista]?.nombre;
    avisar(`Ahora está en ${destino}`);
  }
};

$('#borrar-articulo').onclick = () => {
  dArticulo.close();
  borrarConDeshacer([editando.original.id], `${editando.original.texto}: eliminado`);
};

dArticulo.addEventListener('close', () => {
  if (editando.vistaPrevia) URL.revokeObjectURL(editando.vistaPrevia);
});

// --- Ventana de lista ---

const dLista = $('#d-lista');
const campoNombre = $('form', dLista).elements.nombre;
let listaEditada;

function abrirLista(id = null) {
  listaEditada = id;
  $('#t-lista').textContent = id ? 'Editar lista' : 'Nueva lista';
  $('#borrar-lista').hidden = !id;
  campoNombre.value = id ? almacen.datos().listas[id].nombre : '';
  $('#mas-sugerencias').replaceChildren(...(id ? [] : sugerencias()));
  abrir(dLista);
  if (!id) campoNombre.focus();
}

$('form', dLista).onsubmit = (e) => {
  e.preventDefault();
  if (!campoNombre.value.trim()) return campoNombre.focus();
  dLista.close();
  if (listaEditada) almacen.renombrarLista(listaEditada, campoNombre.value);
  else crearLista(campoNombre.value);
};

function crearLista(nombre) {
  const id = almacen.crearLista(nombre);
  entrar(id);
  $('.anadir input', secciones.get(id)).focus();
  return id;
}

/** Botones para crear de un toque las tiendas habituales que aún no están. */
function sugerencias() {
  const hay = new Set(almacen.listas().map((l) => normal(l.nombre)));
  return SUGERENCIAS.filter((nombre) => !hay.has(normal(nombre))).map((nombre) =>
    el('button', { type: 'button', onclick: () => {
      dLista.close();
      const id = crearLista(nombre);
      avisar(`${nombre}: lista creada`, () => {
        if (ui.lista === id) volverAlIndice();
        almacen.borrarLista(id);
      });
    } }, nombre));
}

$('#borrar-lista').onclick = () => {
  dLista.close();
  const { nombre } = almacen.datos().listas[listaEditada];
  const id = listaEditada;
  const borrado = almacen.borrarLista(id);
  avisar(`${nombre}: lista eliminada`, () => {
    almacen.restaurar(borrado);
    entrar(id);
  });
};

// --- Compartir ---

const dCompartir = $('#d-compartir');
const fConectar = $('#f-conectar');

function pintarEstado() {
  const { tipo, repo, hora, mensaje, revisarLlave } = sincro.leerEstado();
  const boton = $('#estado');
  // Si todo va bien, no se dice nada.
  boton.hidden = !['error', 'sin-conexion'].includes(tipo);
  boton.textContent = tipo === 'error' ? 'No se comparte' : 'Sin conexión';
  boton.classList.toggle('error', tipo === 'error');

  $('#error-sincro').hidden = tipo !== 'error';
  $('#error-sincro').textContent = mensaje ?? '';
  $('#conectada').hidden = tipo === 'local';
  $('#invitar').hidden = Boolean(revisarLlave);
  $('#sin-conectar').hidden = tipo !== 'local' && !revisarLlave;
  $('#resumen-conexion').textContent = {
    pendiente: `Conectando con ${repo}…`,
    'al-dia': `Guardada en ${repo}. Al día a las ${new Date(hora).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}.`,
    'sin-conexion': `Sin conexión con ${repo}. Puedes seguir usando la lista: los cambios se enviarán solos.`,
    error: `Conectada a ${repo}.`,
  }[tipo] ?? '';
}

function abrirCompartir(abierto) {
  const { repo, revisarLlave } = sincro.leerEstado();
  $('#con-invitacion').open = abierto === 'invitacion';
  $('#con-repositorio').open = Boolean(revisarLlave);
  if (repo) fConectar.elements.repo.value = repo;
  pintarEstado();
  abrir(dCompartir);
}

/** Ejecuta una conexión mostrando el progreso en el botón y el error, si lo hay, en `salida`. */
async function conectar(formulario, salida, datos) {
  const boton = $('.principal', formulario);
  const texto = boton.textContent;
  boton.disabled = true;
  boton.textContent = 'Conectando…';
  salida.hidden = true;
  try {
    await sincro.conectar(datos);
    const { tipo, mensaje } = sincro.leerEstado();
    if (tipo === 'error') throw new Error(mensaje);
    return true;
  } catch (e) {
    salida.textContent = e.message;
    salida.hidden = false;
    return false;
  } finally {
    boton.disabled = false;
    boton.textContent = texto;
  }
}

fConectar.onsubmit = async (e) => {
  e.preventDefault();
  const { repo, llave } = fConectar.elements;
  const limpio = sincro.leerRepo(repo.value);
  if (!limpio) {
    $('#error-sincro').textContent = 'Escribe el repositorio como usuario/nombre.';
    $('#error-sincro').hidden = false;
    return;
  }
  if (await conectar(fConectar, $('#error-sincro'), { repo: limpio, llave: llave.value.trim() })) llave.value = '';
};

$('#f-invitacion').onsubmit = async (e) => {
  e.preventDefault();
  const invitacion = sincro.leerInvitacion(e.target.elements.enlace.value);
  if (!invitacion) {
    $('#error-sincro').textContent = 'Ese enlace no es una invitación. Cópialo entero, desde https hasta el final.';
    $('#error-sincro').hidden = false;
    return;
  }
  if (await conectar(e.target, $('#error-sincro'), invitacion)) {
    e.target.reset();
    dCompartir.close();
    avisar('Ya compartís la lista');
  }
};

$('#invitar').onclick = async () => {
  const url = sincro.enlaceInvitacion();
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try {
      return await navigator.share({ title: 'Lista de la compra', text: 'Únete a la lista de la compra:', url });
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    $('#invitar').textContent = 'Enlace copiado';
  } catch {
    $('#invitar').textContent = 'No se ha podido copiar';
  }
  setTimeout(() => ($('#invitar').textContent = 'Enviar invitación'), 2500);
};

$('#desconectar').onclick = () => {
  sincro.desconectar();
  dCompartir.close();
  avisar('Este dispositivo ya no comparte la lista');
};

// --- Invitación recibida por enlace ---

const dUnirse = $('#d-unirse');
let invitacion;

function mirarInvitacion() {
  if (!location.hash.startsWith('#unir=')) return;
  invitacion = sincro.leerInvitacion(location.hash);
  history.replaceState(sitio(), '', location.pathname); // La llave no se queda en el historial.
  if (!invitacion) return avisar('La invitación está incompleta. Pide que te la envíen otra vez.');
  const { repo } = sincro.leerEstado();
  $('#texto-unirse').textContent =
    repo && repo !== invitacion.repo
      ? `Se guarda en ${invitacion.repo}. En este dispositivo sustituirá a la que tienes ahora (${repo}).`
      : `Se guarda en ${invitacion.repo}. Los cambios que hagas los verá quien la comparte contigo.`;
  $('.error', dUnirse).hidden = true;
  abrir(dUnirse);
}

$('form', dUnirse).onsubmit = async (e) => {
  e.preventDefault();
  if (await conectar(e.target, $('.error', dUnirse), invitacion)) {
    dUnirse.close();
    avisar('Ya compartís la lista');
  }
};

// --- Arranque ---

for (const boton of document.querySelectorAll('[data-vista]')) {
  // «Compra» lleva siempre a todas las listas.
  boton.onclick = () => ver(boton.dataset.vista === 'compra' ? { vista: 'compra', lista: null } : { vista: 'futuras' });
}
$('#indice .nueva').onclick = () => abrirLista();
$('#anadir-futura').onsubmit = (e) => anadirDesde(e, FUTURAS);
$('#estado').onclick = () => abrirCompartir();
$('#compartir').onclick = () => abrirCompartir();
$('#tengo-invitacion').onclick = () => abrirCompartir('invitacion');
$('#sugerencias').append(
  ...sugerencias(),
  el('button', { type: 'button', onclick: () => abrirLista() }, 'Escribir otra…'),
);
for (const dialogo of document.querySelectorAll('dialog')) {
  $('.cerrar', dialogo).onclick = () => dialogo.close();
  dialogo.addEventListener('close', alCerrar);
  // Tocar fuera cierra, salvo al editar un artículo, donde se perdería lo escrito.
  if (dialogo === dArticulo) continue;
  dialogo.addEventListener('pointerdown', (e) => {
    const r = dialogo.getBoundingClientRect();
    const dentro = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (e.target === dialogo && !dentro) dialogo.close();
  });
}

almacen.alCambiar(pintar);
sincro.iniciar(pintarEstado);
$('#sin-arrancar').remove();
$('.barra').hidden = $('main').hidden = false;
pintar();
pintarEstado();
if (!history.state && ui.lista && ui.vista === 'compra' && !location.hash) {
  // Se abre por la última lista que se estaba usando: «atrás» lleva al índice, no fuera.
  history.replaceState({ vista: 'compra', lista: null }, '');
  history.pushState({ ...sitio(), desdeIndice: true }, '');
} else {
  history.replaceState({ ...sitio(), desdeIndice: Boolean(ui.lista && history.state?.desdeIndice) }, '');
}
mirarInvitacion();
addEventListener('hashchange', mirarInvitacion);
fotos.limpiarSobrantes(fotosDe(almacen.datos())).catch(() => {});

navigator.storage?.persist?.(); // Que el navegador no borre los datos si le falta espacio.
navigator.serviceWorker?.register('sw.js');
