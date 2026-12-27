// Interfaz. Pinta lo que hay en el almacén y le pasa lo que hace cada persona.

import * as almacen from './almacen.js';
import * as fotos from './fotos.js';
import { FUTURAS, esFutura, fotosDe, normal } from './fusion.js';
import { nombreConocido, sugerir } from './habituales.js';
import { mantenerEncendida } from './pantalla.js';
import { PASILLOS, adivinar, agrupar, enOrden } from './pasillos.js';
import * as sincro from './sincro.js';
import { euros, importe, leerCantidad, leerCompartido, leerPrecio, lineas, precioDe, separar, sumar, sumarCantidad, verCantidad } from './texto.js';

const { ajustes } = window; // De aspecto.js, que se carga antes.
const SUGERENCIAS = ['Supermercado', 'Frutería', 'Farmacia', 'Ferretería'];
const SUGERENCIAS_FUTURAS = ['Viajes', 'Regalos', 'Casa', 'Ropa'];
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

// Hay una sola página principal, Inicio. En el móvil, desde ella se entra en una lista o en
// Futuras; en pantalla ancha, Inicio ya muestra todas las listas abiertas.
//
// El historial nunca pasa de Inicio → pantalla → ventana. Así, desde cualquier sitio, la flecha,
// la casa y el «atrás» del móvil o del navegador llevan a Inicio en un solo paso.

const INICIO = { vista: 'compra', lista: null };
/** Los colores que se pueden elegir. Cómo es cada uno está en estilos.css. */
const COLORES = {
  amarillo: 'Amarillo', naranja: 'Naranja', rojo: 'Rojo', rosa: 'Rosa', lila: 'Lila', morado: 'Morado',
  azul: 'Azul claro', marino: 'Azul', turquesa: 'Turquesa', verde: 'Verde claro', bosque: 'Verde',
};

/** Dentro de `nodo` se usa ese color; sin él, el general. */
function ponerColor(nodo, color) {
  if (color) nodo.dataset.color = color;
  else delete nodo.dataset.color;
}

/** Los círculos para elegir color. Con `ninguno`, el primero es para quitarlo. Al tocar uno se llama a `poner`. */
function paleta(name, ninguno, poner) {
  const circulo = (value, title) => el('label', { title, ...(value && { 'data-color': value }) },
    el('input', { type: 'radio', name, value, 'aria-label': title, onchange: () => poner(value) }));
  return el('div', { className: 'colores' },
    ninguno && circulo('', ninguno), ...Object.entries(COLORES).map(([color, nombre]) => circulo(color, nombre)));
}

const ancha = matchMedia('(min-width: 760px)');
const { vista, lista } = history.state ?? INICIO; // Al recargar se sigue donde se estaba.
const ui = { vista, lista, futura: sessionStorage.getItem('compra:futura') };

const enInicio = () => ui.vista === 'compra' && !ui.lista;

function ver(destino) {
  if (destino.vista === ui.vista && destino.lista === ui.lista) return scrollTo(0, 0);
  if (destino === INICIO) return irAInicio();
  const desdeInicio = enInicio();
  const estado = { ...destino, sobreInicio: desdeInicio || Boolean(history.state?.sobreInicio) };
  // De una pantalla a otra, o al cerrarse una ventana, se sustituye el paso en vez de añadir otro.
  if (desdeInicio && !history.state?.dialogo) history.pushState(estado, '');
  else history.replaceState(estado, '');
  mostrar(destino);
}

function irAInicio() {
  const { dialogo, sobreInicio } = history.state ?? {};
  mostrar(INICIO);
  if (dialogo) return; // Hay una ventana cerrándose: al quitarse del historial, `popstate` termina el camino.
  if (sobreInicio) history.back();
  else history.replaceState(INICIO, '');
}

function mostrar({ vista, lista }) {
  if (ui.lista && ui.lista !== lista) almacen.darPorVisto(ui.lista); // Al salir de una lista ya se ha visto lo nuevo.
  Object.assign(ui, { vista, lista, ordenando: null });
  revisarPantalla();
  pintar();
  scrollTo(0, 0);
}

const revisarPantalla = () => mantenerEncendida(Boolean(ui.lista) && ajustes.leer().pantalla);

function entrar(id) {
  if (!esFutura(almacen.datos(), id)) return ver(ancha.matches ? INICIO : { vista: 'compra', lista: id });
  elegirFutura(id);
  if (ui.vista !== 'futuras') ver({ vista: 'futuras', lista: null });
}

/** En Futuras, sus listas se cambian ahí mismo: no son otra pantalla de la que haya que volver. */
function elegirFutura(id) {
  ui.futura = id;
  sessionStorage.setItem('compra:futura', id); // Al recargar se sigue en la misma.
  pintar();
}

function futuraElegida() {
  const listas = almacen.futuras();
  return listas.find((l) => l.id === ui.futura) ?? listas[0];
}

let faltaVolver = false; // Hay una ventana en el historial que aún no se ha quitado.

function abrir(dialogo) {
  history.pushState({ ...ui, dialogo: true }, '');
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
    abierto.close();
  }
  if (!state) return;
  if (state.dialogo) return history.back(); // Se ha ido «adelante» a una ventana ya cerrada.
  if (state.lista && !almacen.datos().listas[state.lista]) return irAInicio(); // Esa lista ya no existe.
  if (state.vista !== ui.vista || state.lista !== ui.lista) mostrar(state);
});

// --- Pintado ---

const dibujo = (plantilla) => $(plantilla).content.firstElementChild.cloneNode(true);
const lapiz = () => dibujo('#lapiz');
const secciones = new Map(); // id de lista -> <section>
const firmas = new WeakMap(); // <ul> -> contenido pintado, para no repetirlo

function pintar() {
  if (arrastrando) return; // Al soltar se pinta lo que haya llegado mientras tanto.
  const listas = almacen.listas();
  // La lista que se estaba viendo ya no existe: la ha borrado alguien, aquí o en otro dispositivo.
  if (ui.lista && !listas.some((l) => l.id === ui.lista)) return irAInicio();
  const antes = posiciones();
  const foco = focoActual();

  for (const boton of document.querySelectorAll('[data-vista]')) {
    if (boton.dataset.vista === ui.vista && !ui.lista) boton.setAttribute('aria-current', 'page');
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
  if (dAjustes.open) pintarColores();
  if (dLista.open && listaEditada) {
    marcarColor(almacen.datos().listas[listaEditada]?.color);
    campoAgrupar.checked = Boolean(almacen.datos().listas[listaEditada]?.agrupar);
  }
  if (dModelos.open) pintarModelos();
  animar(antes);
  recuperarFoco(foco);
}

function pintarIndice(listas) {
  $('#indice ul').classList.toggle('con-colores', listas.some((l) => l.color));
  const entradas = listas.map(({ id, nombre, color }) => {
    const pendientes = almacen.articulosDe(id).filter((a) => !a.hecho);
    return { id, nombre, color, pendientes: pendientes.length, nuevos: pendientes.filter((a) => almacen.esNuevo(a.id)).length };
  });
  rellenar($('#indice ul'), entradas, ({ id, nombre, color, pendientes, nuevos }) =>
    el('li', color && { 'data-color': color },
      el('button', { type: 'button', onclick: () => entrar(id) },
        el('span', { className: 'nombre' }, nombre),
        nuevos > 0 && el('span', { className: 'novedades' }, nuevos === 1 ? '1 nuevo' : `${nuevos} nuevos`),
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
    ponerColor(seccion, l.color);
    $('.etiqueta', seccion).textContent = l.nombre;
    $('.editar-lista', seccion).setAttribute('aria-label', `Cambiar el nombre, el color o eliminar ${l.nombre}`);
    $('.anadir input', seccion).setAttribute('aria-label', `Añadir a ${l.nombre}`);

    const todos = almacen.articulosDe(l.id);
    const hechos = todos.filter((a) => a.hecho);
    const pendientes = todos.filter((a) => !a.hecho).map((a) => (almacen.esNuevo(a.id) ? { ...a, nuevo: true } : a));
    if (ui.ordenando === l.id && pendientes.length < 2 && !l.agrupar) ui.ordenando = null;
    const ordenando = ui.ordenando === l.id;
    seccion.classList.toggle('ordenando', ordenando);
    $('.guia', seccion).textContent = l.agrupar
      ? 'Arrastra cada pasillo a su sitio, según el recorrido de la tienda.'
      : 'Arrastra cada artículo a su sitio, según el recorrido de la tienda. Se recuerda para la próxima compra.';
    $('.ordenar', seccion).hidden = pendientes.length < 2 && !l.agrupar;
    $('.ordenar', seccion).setAttribute('aria-label', `Ordenar ${l.agrupar ? 'los pasillos de ' : ''}${l.nombre}`);
    if (!l.agrupar) rellenar($('.pendientes', seccion), pendientes, fila);
    else if (ordenando) rellenar($('.pendientes', seccion), enOrden(l.pasillos), (p) => filaPasillo(p, l.id));
    else rellenar($('.pendientes', seccion), agrupar(pendientes, l.pasillos).flat(2), (x) => (x.id ? fila(x) : el('li', { className: 'pasillo' }, el('h3', null, PASILLOS[x]))));
    pintarTotal($('.total', seccion), todos);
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
  $('.volver', seccion).onclick = () => ver(INICIO);
  $('.editar-lista', seccion).append(lapiz());
  $('.editar-lista', seccion).onclick = () => abrirLista(id);
  $('.ordenar', seccion).onclick = () => ordenar(id);
  $('.listo', seccion).onclick = () => ordenar(null);
  $('.comprado button', seccion).onclick = () => quitarComprado(id);
  $('.usar-modelos', seccion).onclick = () => abrirModelos(id);
  $('.anadir', seccion).onsubmit = (e) => anadirDesde(e, id);
  $('.anadir input', seccion).oninput = () => pintarHabituales(seccion, id);
  pegarEn($('.anadir input', seccion), () => id);
  $('.habituales', seccion).onmousedown = (e) => e.preventDefault(); // Que no se cierre el teclado.
  return seccion;
}

function quitarComprado(lista) {
  const borrado = almacen.quitarComprado(lista);
  const cuantos = Object.keys(borrado.articulos).length;
  avisar(cuantos === 1 ? '1 artículo quitado' : `${cuantos} artículos quitados`, () => almacen.restaurar(borrado));
}

/** Lo que suma una lista, si algo lleva precio: todo, lo ya comprado y cuántos faltan por contar. */
function pintarTotal(nodo, articulos) {
  const conPrecio = articulos.filter((a) => a.precio !== undefined);
  const comprado = sumar(conPrecio.filter((a) => a.hecho).map(importe));
  const faltan = articulos.length - conPrecio.length;
  nodo.hidden = conPrecio.length === 0;
  $('b', nodo).textContent = `Total ${euros(sumar(conPrecio.map(importe)))}`;
  $('small', nodo).textContent = [comprado > 0 && `Comprado ${euros(comprado)}`, faltan > 0 && `${faltan} sin precio`].filter(Boolean).join(' · ');
}

/** Junto a lo que se escribe, lo ya comprado que coincide: se añade de un toque. */
function pintarHabituales(seccion, id) {
  const campo = $('.anadir input', seccion);
  const { texto, cantidad } = separar(campo.value);
  const nombres = sugerir(almacen.datos(), id, texto);
  $('.habituales', seccion).hidden = nombres.length === 0;
  rellenar($('.habituales', seccion), nombres, (nombre) =>
    el('button', { type: 'button', onclick: () => {
      const elegido = separar(nombre); // De antes de haber cantidades quedan nombres como «2 kg de naranjas».
      anadirDe(campo, id, { texto: elegido.texto, cantidad: cantidad || elegido.cantidad });
    } }, nombre));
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
      el('span', { className: 'texto' }, a.texto, a.nota && el('small', null, ...conEnlaces(a.nota))),
      a.nuevo && el('span', { className: 'nuevo' }, 'Nuevo'),
      (a.cantidad || a.precio !== undefined) && el('span', { className: 'cifras' },
        a.cantidad && el('b', null, verCantidad(a.cantidad)), a.precio !== undefined && el('small', null, euros(importe(a))))),
    el('button', { type: 'button', className: 'icono editar', 'aria-label': `Editar ${a.texto}`, onclick: () => abrirArticulo(a) },
      a.foto ? imagen(a.foto) : lapiz()),
    !a.hecho && asa(a.texto, almacen.mover));
  li.dataset.id = a.id;
  return li;
}

/** Para ordenar los pasillos de una tienda. */
function filaPasillo(id, lista) {
  const li = el('li', { className: 'fila' }, el('span', { className: 'nombre' }, PASILLOS[id]),
    asa(PASILLOS[id], (cual, anterior) => almacen.moverPasillo(lista, cual, anterior)));
  li.dataset.id = id;
  return li;
}

/** Lo que se agarra para mover una fila. Al soltarla se llama a `mover` con su id y el de la que queda encima. */
function asa(nombre, mover) {
  const boton = el('button', { type: 'button', className: 'icono asa', 'aria-label': `Mover ${nombre}`,
    onpointerdown: (e) => arrastrar(e, boton.parentElement, mover),
    onkeydown: (e) => moverConTeclas(e, boton.parentElement, mover),
    oncontextmenu: (e) => e.preventDefault() }, dibujo('#asa'));
  return boton;
}

function pintarFuturas() {
  const { id, nombre, color } = futuraElegida();
  const articulos = almacen.articulosDe(id).reverse();
  const hechos = articulos.filter((a) => a.hecho);
  ponerColor($('#vista-futuras'), color);
  $('#vista-futuras .etiqueta').textContent = nombre;
  $('#vista-futuras .editar-lista').setAttribute('aria-label', `Cambiar el nombre, el color o eliminar ${nombre}`);
  $('#anadir-futura').elements.texto.setAttribute('aria-label', `Añadir a ${nombre}`);

  const grupos = almacen.futuras().map((l) => ({ id: l.id, nombre: l.nombre, color: l.color, cuantos: almacen.articulosDe(l.id).filter((a) => !a.hecho).length }));
  rellenar($('#grupos ul'), grupos, (l) =>
    el('li', l.color && { 'data-color': l.color },
      el('button', { type: 'button', value: l.id, onclick: () => elegirFutura(l.id) }, l.nombre, l.cuantos > 0 && el('small', null, String(l.cuantos)))));
  for (const boton of document.querySelectorAll('#grupos li button')) {
    if (boton.value === id) boton.setAttribute('aria-current', 'true');
    else boton.removeAttribute('aria-current');
  }

  $('#sin-futuras').hidden = articulos.length > 0;
  rellenar($('#tarjetas'), articulos.filter((a) => !a.hecho), tarjeta);
  rellenar($('#vista-futuras .comprado .tarjetas'), hechos, tarjeta);
  $('#vista-futuras .comprado').hidden = hechos.length === 0;
  pintarTotal($('#total'), articulos);
}

function tarjeta(a) {
  const casilla = el('input', {
    type: 'checkbox',
    checked: a.hecho === true,
    'aria-label': `Comprado: ${a.texto}`,
    onchange: () => almacen.editar(a.id, { hecho: casilla.checked }, a),
  });
  const li = el('li', { className: a.hecho ? 'tarjeta hecha' : 'tarjeta' },
    el('label', { className: 'marca' }, casilla),
    el('button', { type: 'button', className: 'abrir', onclick: () => abrirArticulo(a) },
      el('span', { className: 'marco' },
        a.foto ? imagen(a.foto) : el('span', { className: 'inicial', 'aria-hidden': 'true' }, [...a.texto][0].toUpperCase())),
      el('span', { className: 'texto' }, a.texto)),
    (a.cantidad || a.precio !== undefined) && el('p', { className: 'precio' },
      [a.cantidad && verCantidad(a.cantidad), a.precio !== undefined && euros(importe(a))].filter(Boolean).join(' · ')),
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
  return id && { id, selector: activo.matches('.asa') ? '.asa' : activo.localName };
}

function recuperarFoco(foco) {
  if (!foco || document.activeElement?.closest('[data-id]')) return;
  $(`[data-id="${foco.id}"] ${foco.selector}`)?.focus({ preventScroll: true });
}

// --- Ordenar ---

function ordenar(id) {
  const lista = id ?? ui.ordenando;
  ui.ordenando = id;
  pintar();
  $(id ? '.listo' : '.ordenar', secciones.get(lista)).focus({ preventScroll: true });
}

let arrastrando = false;

// El artículo sigue al dedo y son los demás los que cambian de sitio: si se moviera él en la
// página, el navegador dejaría de avisar de por dónde va el dedo.
function arrastrar(e, li, mover) {
  if (e.button || arrastrando) return;
  e.preventDefault();
  const ul = li.parentElement;
  const asa = e.currentTarget;
  const agarre = e.clientY - li.getBoundingClientRect().top;
  const alEmpezar = li.previousElementSibling;
  let y = e.clientY;
  let cuadro;
  arrastrando = true;
  li.classList.add('arrastrada');
  asa.setPointerCapture(e.pointerId);

  const recolocar = () => {
    const dedo = y - agarre - ul.getBoundingClientRect().top + ul.offsetTop;
    const mitad = (otro) => otro.offsetTop + otro.offsetHeight / 2;
    // Cambian de sitio en cuanto el borde del que se mueve pasa de la mitad del otro.
    for (let otro; (otro = li.previousElementSibling) && dedo < mitad(otro);) saltar(otro, () => li.after(otro));
    for (let otro; (otro = li.nextElementSibling) && dedo + li.offsetHeight > mitad(otro);) saltar(otro, () => li.before(otro));
    const arriba = Math.max(ul.offsetTop, Math.min(dedo, ul.offsetTop + ul.offsetHeight - li.offsetHeight));
    li.style.transform = `translateY(${arriba - li.offsetTop}px)`;
  };
  // Cerca de los bordes, la lista se desplaza sola.
  const desplazar = () => {
    const paso = y < 170 ? -8 : y > innerHeight - 130 ? 8 : 0;
    if (paso) {
      scrollBy(0, paso);
      recolocar();
    }
    cuadro = requestAnimationFrame(desplazar);
  };
  const soltar = () => {
    cancelAnimationFrame(cuadro);
    asa.onpointermove = asa.onlostpointercapture = null;
    li.classList.remove('arrastrada');
    li.style.transform = '';
    arrastrando = false;
    firmas.delete(ul); // Lo que se ve ya no es lo último pintado.
    if (li.previousElementSibling === alEmpezar) pintar();
    else mover(li.dataset.id, li.previousElementSibling?.dataset.id ?? null);
  };
  asa.onpointermove = (ev) => {
    y = ev.clientY;
    recolocar();
  };
  asa.onlostpointercapture = soltar; // Llega siempre: al levantar el dedo o si algo lo interrumpe.
  cuadro = requestAnimationFrame(desplazar);
}

function saltar(nodo, cambio) {
  const antes = nodo.offsetTop;
  cambio();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  nodo.animate([{ transform: `translateY(${antes - nodo.offsetTop}px)` }, { transform: 'none' }], { duration: 150, easing: 'ease-out' });
}

function moverConTeclas(e, li, mover) {
  const { previousElementSibling: antes, nextElementSibling: despues } = li;
  if (e.key === 'ArrowUp' && antes) mover(li.dataset.id, antes.previousElementSibling?.dataset.id ?? null);
  else if (e.key === 'ArrowDown' && despues) mover(li.dataset.id, despues.dataset.id);
  else return;
  e.preventDefault();
}

// --- Añadir y borrar ---

function anadirDesde(evento, lista) {
  evento.preventDefault();
  const campo = evento.target.elements.texto;
  campo.focus();
  if (campo.value.trim()) anadirDe(campo, lista, entender(lista)(campo.value));
}

/** De lo escrito saca { texto, cantidad }. El nombre es el que ya se usa en la lista: «2 leches» son 2 de «Leche». */
const entender = (lista) => (escrito) => {
  const { texto, cantidad } = separar(escrito);
  return { cantidad, texto: cantidad ? nombreConocido(almacen.datos(), lista, texto) : texto };
};

function anadirDe(campo, lista, { texto, cantidad }) {
  const total = almacen.articulosDe(lista).length;
  const id = almacen.anadir(lista, texto, { cantidad });
  campo.value = '';
  campo.dispatchEvent(new Event('input'));
  const nodo = $(`[data-id="${id}"]`);
  nodo?.scrollIntoView({ block: 'nearest' });
  if (almacen.articulosDe(lista).length === total) resaltar(nodo); // Ya estaba.
}

/** Si lo pegado tiene varias líneas, cada una es un artículo. En Futuras, un enlace abre la ventana para ponerle nombre. */
function pegarEn(campo, cual) {
  const repartir = (evento, texto) => {
    const textos = lineas(texto ?? '');
    if (textos.length === 1 && esFutura(almacen.datos(), cual()) && /^https?:\/\/\S+$/.test(textos[0]) && !campo.value) {
      evento.preventDefault();
      return abrirArticulo({ lista: cual(), nota: textos[0] });
    }
    if (textos.length < 2) return;
    evento.preventDefault();
    const { ids, deshacer } = almacen.anadirVarios(cual(), textos.map(entender(cual())));
    if (!ids.length) return avisar('Todo eso ya estaba en la lista');
    avisar(ids.length === 1 ? '1 artículo añadido' : `${ids.length} artículos añadidos`, deshacer);
    for (const id of ids) resaltar($(`[data-id="${id}"]`));
  };
  campo.addEventListener('paste', (e) => repartir(e, e.clipboardData?.getData('text/plain')));
  // Algunos teclados de móvil pegan como si lo escribieran.
  campo.addEventListener('beforeinput', (e) => repartir(e, e.data));
}

/** Avisa de lo que ha llegado de otro dispositivo. Además se queda marcado como «Nuevo». */
function avisarLlegados(ids) {
  for (const id of ids) resaltar($(`[data-id="${id}"]`));
  if (deshaciendo) return (porAvisar = [...porAvisar, ...ids]); // Un «Deshacer» no se quita de la vista.
  const { articulos, listas } = almacen.datos();
  const enListas = new Set(ids.map((id) => articulos[id].lista));
  const [primera] = enListas;
  const donde = enListas.size === 1 && primera !== ui.lista ? ` en ${listas[primera].nombre}` : '';
  const texto = ids.length === 1 ? `Nuevo${donde}: ${articulos[ids[0]].texto}` : `${ids.length} artículos nuevos${donde}`;
  avisar(texto, () => {
    if (!almacen.datos().listas[primera]) return;
    if (ui.lista !== primera) entrar(primera);
    const nodo = $(`[data-id="${ids[0]}"]`);
    nodo?.scrollIntoView({ block: 'center' });
    for (const id of ids) resaltar($(`[data-id="${id}"]`));
  }, 'Ver');
}

function resaltar(nodo) {
  nodo?.classList.add('resaltada');
  nodo?.addEventListener('animationend', () => nodo.classList.remove('resaltada'), { once: true });
}

function borrarConDeshacer(ids, texto) {
  const borrado = almacen.borrarArticulos(ids);
  avisar(texto, () => almacen.restaurar(borrado));
}

const aviso = $('#aviso');
let relojAviso;
let hayVersionNueva = false;
let deshaciendo = false;
let porAvisar = []; // Lo que ha llegado mientras se veía un «Deshacer».

function avisar(texto, accion, nombre = 'Deshacer') {
  deshaciendo = Boolean(accion) && nombre === 'Deshacer';
  aviso.replaceChildren(texto, accion
    ? el('button', { type: 'button', onclick: () => { quitarAviso(); accion(); } }, nombre)
    : '');
  aviso.hidden = false;
  clearTimeout(relojAviso);
  relojAviso = setTimeout(quitarAviso, accion ? 7000 : 3000);
}

function quitarAviso() {
  clearTimeout(relojAviso);
  aviso.hidden = true;
  deshaciendo = false;
  const ids = porAvisar.filter((id) => almacen.esNuevo(id) && almacen.datos().articulos[id]);
  porAvisar = [];
  if (ids.length) avisarLlegados(ids);
  else if (hayVersionNueva) avisarVersion();
}

/** Se queda hasta que se pulsa. Si hay otro aviso puesto, espera su turno. */
function avisarVersion() {
  hayVersionNueva = true;
  if (!aviso.hidden) return;
  aviso.replaceChildren('Hay versión nueva',
    el('button', { type: 'button', onclick: () => location.reload() }, 'Actualizar'),
    el('button', { type: 'button', className: 'cerrar', 'aria-label': 'Ahora no', onclick: () => {
      hayVersionNueva = false;
      quitarAviso();
    } }, '×'));
  aviso.hidden = false;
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
  fArticulo.elements.cantidad.value = original.cantidad ?? '';
  fArticulo.elements.precio.value = original.precio === undefined ? '' : String(original.precio).replace('.', ',');
  const destino = (l) => el('label', l.color && { 'data-color': l.color },
    el('input', { type: 'radio', name: 'lista', value: l.id, checked: l.id === original.lista }), l.nombre);
  $('#destinos').replaceChildren(...almacen.listas().map(destino));
  $('#destinos').parentElement.hidden = almacen.listas().length === 0;
  $('#destinos-futuras').replaceChildren(...almacen.futuras().map(destino));
  fArticulo.elements.pasillo.replaceChildren(el('option', { value: '' }), ...enOrden().map((p) => el('option', { value: p }, PASILLOS[p])));
  fArticulo.elements.pasillo.value = original.pasillo ?? '';
  revisarArticulo();
  mostrarFoto(null);
  if (original.foto) fotos.enlace(original.foto).then((url) => editando?.original === original && !editando.fotoNueva && mostrarFoto(url, true));
  abrir(dArticulo);
  if (nuevo) fArticulo.elements.texto.focus();
}

/** Lo que depende de otra cosa de la misma ventana: de qué es el precio, y el pasillo si la lista los usa. */
function revisarArticulo() {
  const { texto, cantidad, precio, lista, pasillo } = fArticulo.elements;
  $('#precio-de').textContent = precioDe(cantidad.value);
  precio.setCustomValidity(Number.isNaN(leerPrecio(precio.value)) ? 'Escribe solo el importe, por ejemplo 59,99' : '');
  $('#campo-pasillo').hidden = !almacen.datos().listas[lista.value]?.agrupar;
  pasillo.options[0].textContent = `Automático: ${PASILLOS[adivinar(texto.value)]}`;
}
fArticulo.oninput = fArticulo.onchange = revisarArticulo;

for (const [boton, sentido] of [['#menos', -1], ['#mas', 1]]) {
  $(boton).onclick = () => {
    const { cantidad } = fArticulo.elements;
    cantidad.value = sumarCantidad(cantidad.value, sentido);
    revisarArticulo();
  };
}

function mostrarFoto(url, hay = Boolean(url)) {
  const img = $('#foto-articulo');
  if (url) img.src = url;
  img.hidden = !url;
  $('#quitar-foto').hidden = !hay;
  $('#texto-foto').textContent = hay ? 'Cambiar foto' : 'Elegir foto';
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

// La cámara y la galería son dos botones: con uno solo, Android enseña nada más que la galería.
$('#hacer-foto').onchange = $('#elegir-foto').onchange = async (e) => {
  const blob = await elegirFoto(e.target);
  if (blob && dArticulo.open) ponerFotoNueva(blob);
};

$('#camara-futura').onchange = $('#foto-futura').onchange = async (e) => {
  const blob = await elegirFoto(e.target);
  if (!blob) return;
  const campo = $('#anadir-futura').elements.texto;
  abrirArticulo({ lista: futuraElegida().id, texto: campo.value });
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
  const { texto, nota, lista, precio, cantidad, pasillo } = fArticulo.elements;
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

  const campos = {
    texto: texto.value.trim(),
    cantidad: leerCantidad(cantidad.value) || undefined,
    precio: leerPrecio(precio.value),
    nota: nota.value.trim() || undefined,
    pasillo: pasillo.value || undefined,
    foto,
    lista: lista.value,
  };
  dArticulo.close();
  if (!original.id) {
    const { lista: destino, texto: nombre, ...extra } = campos;
    almacen.anadir(destino, nombre, extra);
    if (campos.lista !== original.lista) avisar(`Añadido en ${sitio(campos.lista)}`);
    return;
  }
  // Solo lo que ha cambiado, para no pisar lo que otra persona haya tocado mientras tanto.
  for (const clave of Object.keys(campos)) if (campos[clave] === original[clave]) delete campos[clave];
  if (!Object.keys(campos).length) return;
  if (campos.lista) campos.hecho = false;
  const { id, ...respaldo } = original;
  almacen.editar(id, campos, respaldo);
  if (campos.lista) avisar(`Ahora está en ${sitio(campos.lista)}`);
};

function sitio(id) {
  const nombre = almacen.buscarLista(id)?.nombre;
  return esFutura(almacen.datos(), id) ? `Futuras (${nombre})` : nombre;
}

$('#borrar-articulo').onclick = () => {
  dArticulo.close();
  borrarConDeshacer([editando.original.id], `${editando.original.texto}: eliminado`);
};

dArticulo.addEventListener('close', () => {
  if (editando.vistaPrevia) URL.revokeObjectURL(editando.vistaPrevia);
});

// --- Ventana de lista ---

const dLista = $('#d-lista');
$('#color-lista').append(paleta('color', 'Sin color propio', (color) => {
  if (listaEditada) almacen.editarLista(listaEditada, { color }); // Se ve al momento, sin tener que guardar.
  marcarColor(color);
}));
const { nombre: campoNombre, color: campoColor, agrupar: campoAgrupar } = $('form', dLista).elements;
campoAgrupar.onchange = () => listaEditada && almacen.editarLista(listaEditada, { agrupar: campoAgrupar.checked });
let listaEditada;
let deFuturas;
let nombreAntes;

function marcarColor(color = '') {
  campoColor.value = color;
  ponerColor(dLista, color);
}

function abrirLista(id = null, futura = false) {
  const lista = id && almacen.buscarLista(id);
  listaEditada = id;
  deFuturas = futura;
  nombreAntes = lista?.nombre ?? '';
  $('#t-lista').textContent = id ? 'Editar lista' : futura ? 'Nueva lista en Futuras' : 'Nueva lista';
  // En Futuras siempre queda una: si es la única y está vacía, no hay nada que eliminar.
  $('#borrar-lista').hidden = !id || (id === FUTURAS && almacen.futuras().length === 1 && !almacen.articulosDe(id).length);
  campoNombre.value = nombreAntes;
  campoNombre.placeholder = futura ? 'Viajes, regalos, casa…' : 'Mercadona, farmacia, ferretería…';
  marcarColor(lista?.color);
  $('#campo-agrupar').hidden = futura;
  campoAgrupar.checked = Boolean(lista?.agrupar);
  $('#mas-sugerencias').replaceChildren(...(id ? [] : sugerencias(futura)));
  abrir(dLista);
  if (!id) campoNombre.focus();
}

$('form', dLista).onsubmit = (e) => {
  e.preventDefault();
  const nombre = campoNombre.value.trim();
  if (!nombre) return campoNombre.focus();
  dLista.close();
  if (!listaEditada) crearLista(nombre, campoColor.value, deFuturas, campoAgrupar.checked);
  else if (nombre !== nombreAntes) almacen.editarLista(listaEditada, { nombre });
};

function crearLista(nombre, color, futura, porPasillos) {
  const id = almacen.crearLista(nombre, color, futura, porPasillos);
  entrar(id);
  (futura ? $('#anadir-futura').elements.texto : $('.anadir input', secciones.get(id))).focus();
  return id;
}

/** Botones para crear de un toque las listas habituales que aún no están. */
function sugerencias(futura = false) {
  const hay = new Set((futura ? almacen.futuras() : almacen.listas()).map((l) => normal(l.nombre)));
  return (futura ? SUGERENCIAS_FUTURAS : SUGERENCIAS).filter((nombre) => !hay.has(normal(nombre))).map((nombre) =>
    el('button', { type: 'button', onclick: () => {
      const color = dLista.open ? campoColor.value : '';
      const porPasillos = dLista.open && campoAgrupar.checked;
      dLista.close();
      const id = crearLista(nombre, color, futura, porPasillos);
      avisar(`${nombre}: lista creada`, () => {
        almacen.borrarLista(id);
      });
    } }, nombre));
}

$('#borrar-lista').onclick = () => {
  dLista.close();
  const id = listaEditada;
  const nombre = almacen.buscarLista(id)?.nombre;
  if (!nombre) return; // La acaba de borrar otra persona.
  const borrado = almacen.borrarLista(id);
  avisar(`${nombre}: lista eliminada`, () => {
    almacen.restaurar(borrado);
    entrar(id);
  });
};

// --- Listas modelo ---

const dModelos = $('#d-modelos');
const fModelo = $('#f-modelo');
const modelosAbiertos = new Set();
let listaDeModelos; // Desde cuál se ha abierto la ventana: ahí se añade y de ahí se guarda.

function abrirModelos(lista) {
  listaDeModelos = lista;
  modelosAbiertos.clear();
  for (const nodo of $('#modelos').children) nodo.open = false;
  fModelo.reset();
  pintarModelos();
  abrir(dModelos);
}

function pintarModelos() {
  const lista = almacen.buscarLista(listaDeModelos);
  if (!lista) return dModelos.close(); // La acaba de borrar otra persona.
  const cuantos = almacen.articulosDe(lista.id).length;
  fModelo.hidden = cuantos === 0;
  $('#que-guarda').textContent = `Guardar ${cuantos === 1 ? 'el artículo' : `los ${cuantos} artículos`} de ${lista.nombre} como modelo`;
  const modelos = almacen.modelos().map(({ id, nombre }) => ({ id, nombre, articulos: almacen.articulosDe(id) }));
  revisarModelo();
  const escribiendo = document.activeElement; // No se pierde si justo entonces cambia el modelo otra persona.
  rellenar($('#modelos'), modelos, modelo);
  const campo = $(`#modelos [id="${escribiendo.id}"]`);
  if (campo && campo !== escribiendo) {
    campo.value = escribiendo.value;
    campo.focus();
  }
}

/** Con el nombre de uno que ya hay, se cambia ese. */
function revisarModelo() {
  const hay = almacen.modelos().some((m) => normal(m.nombre) === normal(fModelo.elements.nombre.value));
  $('.principal', fModelo).textContent = hay ? 'Cambiar el que hay' : 'Guardar modelo';
}
fModelo.oninput = revisarModelo;

function modelo({ id, nombre, articulos }) {
  const nodo = el('details', { open: modelosAbiertos.has(id), ontoggle: () => (nodo.open ? modelosAbiertos.add(id) : modelosAbiertos.delete(id)) },
    el('summary', null, el('span', { className: 'nombre' }, nombre, el('small', null, articulos.length === 1 ? '1 artículo' : `${articulos.length} artículos`)),
      el('button', { type: 'button', className: 'boton', 'aria-label': `Añadir ${nombre} a la lista`, disabled: !articulos.length, onclick: () => usarModelo(id, nombre) }, 'Añadir')),
    el('ul', null, ...articulos.map((a) => el('li', null,
      el('span', null, a.texto, a.cantidad && el('b', null, ` ${verCantidad(a.cantidad)}`)),
      el('button', { type: 'button', className: 'icono', 'aria-label': `Quitar ${a.texto} del modelo`, onclick: () => almacen.borrarArticulos([a.id]) }, '×')))),
    el('form', { className: 'anadir', onsubmit: (e) => {
      anadirDesde(e, id);
      $(`#m-${id}`).value = ''; // Al añadir se ha vuelto a pintar.
    } }, el('input', { name: 'texto', id: `m-${id}`, 'aria-label': `Añadir al modelo ${nombre}`, placeholder: 'Añadir al modelo…', autocomplete: 'off', enterKeyHint: 'done', maxLength: 200 }), el('button', { 'aria-label': 'Añadir al modelo' }, '+')),
    el('button', { type: 'button', className: 'discreto peligro', onclick: () => {
      dModelos.close();
      const borrado = almacen.borrarLista(id);
      avisar(`${nombre}: modelo eliminado`, () => almacen.restaurar(borrado));
    } }, 'Eliminar modelo'));
  return nodo;
}

function usarModelo(id, nombre) {
  dModelos.close();
  const { ids, deshacer } = almacen.usarModelo(id, listaDeModelos);
  if (!ids.length) return avisar(`Todo lo de ${nombre} ya estaba`);
  avisar(ids.length === 1 ? '1 artículo añadido' : `${ids.length} artículos añadidos`, deshacer);
  for (const nuevo of ids) resaltar($(`[data-id="${nuevo}"]`));
}

fModelo.onsubmit = (e) => {
  e.preventDefault();
  const nombre = fModelo.elements.nombre.value.trim();
  if (!nombre) return fModelo.elements.nombre.focus();
  dModelos.close();
  avisar(`${nombre}: modelo guardado`, almacen.guardarModelo(nombre, listaDeModelos));
};

// --- Compartir ---

const dCompartir = $('#d-compartir');
const fConectar = $('#f-conectar');

function pintarEstado() {
  const { tipo, repo, hora, mensaje, revisarLlave } = sincro.leerEstado();
  const boton = $('#estado');
  // Si todo va bien, no se dice nada.
  boton.hidden = !['error', 'sin-conexion'].includes(tipo);
  $('#compartir').hidden = !boton.hidden; // Los dos abren la misma ventana.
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
  history.replaceState(history.state ?? { ...ui }, '', location.pathname); // La llave no se queda en el historial.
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

// --- Producto enviado desde otra aplicación, con su «Compartir» ---
// Android abre la aplicación con los datos en la dirección, como dice manifest.webmanifest.

function mirarCompartido() {
  const datos = Object.fromEntries(new URLSearchParams(location.search));
  const { texto, nota } = leerCompartido(datos);
  if (!texto && !nota) return;
  history.replaceState(history.state, '', location.pathname);
  ver({ vista: 'futuras', lista: null });
  abrirArticulo({ lista: futuraElegida().id, texto, nota });
}

// --- Ajustes ---

const dAjustes = $('#d-ajustes');
const fAjustes = $('#f-ajustes');

function abrirAjustes() {
  const { tema, letra, pantalla } = ajustes.leer();
  const campos = fAjustes.elements;
  campos.tema.value = tema;
  campos.letra.value = letra;
  campos.pantalla.checked = pantalla;
  for (const plegable of dAjustes.querySelectorAll('details')) plegable.open = false;
  pintarColores();
  pintarOlvidar();
  abrir(dAjustes);
}

fAjustes.onchange = ({ target }) => {
  if (target.closest('.colores')) return; // Cada paleta se ocupa de lo suyo.
  ajustes.cambiar({ [target.name]: target.type === 'checkbox' ? target.checked : target.value });
  revisarPantalla();
  if (target.name === 'letra') target.closest('fieldset').scrollIntoView({ block: 'nearest' }); // Al crecer todo, se iría de la vista.
};
fAjustes.onsubmit = (e) => e.preventDefault();

/** Todo lo que puede llevar color, en un solo sitio: se toca una fila y se elige. */
const filasDeColor = new Map();

function pintarColores() {
  const { cabecera, color } = ajustes.leer();
  const listas = almacen.listas();
  ponerFilas($('#colores-app'), [
    { id: 'cabecera', nombre: 'Cabecera', color: cabecera, ninguno: 'Sin color', poner: (nuevo) => ajustes.cambiar({ cabecera: nuevo }) },
    { id: 'general', nombre: 'Botones y números', color, poner: (nuevo) => ajustes.cambiar({ color: nuevo }) },
  ]);
  $('#colores-tiendas').hidden = listas.length === 0;
  const deLista = ({ id, nombre, color: propio = '' }) => (
    { id, nombre, color: propio, ninguno: 'Sin color propio', poner: (nuevo) => almacen.editarLista(id, { color: nuevo }) });
  ponerFilas($('#colores-tiendas > div'), listas.map(deLista));
  ponerFilas($('#colores-futuras > div'), almacen.futuras().map(deLista));
}

function ponerFilas(caja, filas) {
  const nodos = filas.map((datos) => {
    if (!filasDeColor.has(datos.id)) filasDeColor.set(datos.id, crearFila(datos));
    const fila = filasDeColor.get(datos.id);
    $('.nombre', fila).textContent = datos.nombre;
    $('small', fila).textContent = COLORES[datos.color] ?? datos.ninguno;
    ponerColor($('.punto', fila), datos.color);
    $('.punto', fila).classList.toggle('vacio', datos.id === 'cabecera' && !datos.color);
    for (const opcion of fila.querySelectorAll('input')) opcion.checked = opcion.value === datos.color;
    return fila;
  });
  if (nodos.length !== caja.children.length || nodos.some((nodo, i) => caja.children[i] !== nodo)) caja.replaceChildren(...nodos);
}

function crearFila({ id, ninguno, poner }) {
  const fila = el('details', { name: 'paleta' }, // Con el mismo nombre, al abrir una se cierra la otra.
    el('summary', null, el('span', { className: 'punto' }), el('span', { className: 'nombre' }), el('small')),
    paleta(`color-${id}`, ninguno, (color) => {
      poner(color);
      pintarColores();
    }));
  fila.ontoggle = () => fila.open && fila.scrollIntoView({ block: 'nearest' });
  return fila;
}

function pintarOlvidar() {
  const nombres = almacen.habituales();
  $('#olvidar').hidden = nombres.length === 0;
  rellenar($('#olvidar ul'), nombres, (nombre) => {
    const li = el('li', null, nombre,
      el('button', { type: 'button', className: 'icono', 'aria-label': `No sugerir ${nombre}`, onclick: () => {
        const puesto = [...li.parentElement.children].indexOf(li);
        almacen.olvidar(nombre);
        pintarOlvidar();
        const botones = document.querySelectorAll('#olvidar li button');
        (botones[Math.min(puesto, botones.length - 1)] ?? $('.cerrar', dAjustes)).focus({ preventScroll: true });
      } }, '×'));
    return li;
  });
}

// --- Arranque ---

for (const boton of document.querySelectorAll('[data-vista]')) {
  boton.onclick = () => ver(boton.dataset.vista === 'compra' ? INICIO : { vista: 'futuras', lista: null });
}
$('#vista-futuras .volver').onclick = () => ver(INICIO);
$('#indice .nueva').onclick = () => abrirLista();
$('#vista-futuras .editar-lista').append(lapiz());
$('#vista-futuras .editar-lista').onclick = () => abrirLista(futuraElegida().id, true);
$('#grupos > button').onclick = () => abrirLista(null, true);
$('#vista-futuras .usar-modelos').onclick = () => abrirModelos(futuraElegida().id);
$('#vista-futuras .comprado button').onclick = () => quitarComprado(futuraElegida().id);
$('#anadir-futura').onsubmit = (e) => anadirDesde(e, futuraElegida().id);
pegarEn($('#anadir-futura').elements.texto, () => futuraElegida().id);
$('#estado').onclick = () => abrirCompartir();
$('#compartir').onclick = () => abrirCompartir();
$('#ajustes').onclick = abrirAjustes;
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

almacen.alCambiar(({ llegados }) => {
  pintar();
  if (llegados.length) avisarLlegados(llegados);
});
// En pantalla ancha están todas a la vista: se dan por vistas al dejar la aplicación.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden || !ancha.matches) return;
  almacen.darPorVisto();
  pintar();
});
sincro.iniciar(pintarEstado);
$('#sin-arrancar').remove();
ajustes.aplicar(); // La primera vez aún no estaba la cabecera.
$('.barra').hidden = $('main').hidden = false;
if (!history.state) history.replaceState(INICIO, '');
else if (history.state.dialogo) history.back(); // Se ha recargado con una ventana abierta.
revisarPantalla();
pintar();
pintarEstado();
const alEnsanchar = () => ancha.matches && ui.lista && irAInicio(); // Al girar una tableta, por ejemplo.
ancha.addEventListener('change', alEnsanchar);
alEnsanchar();
mirarInvitacion();
addEventListener('hashchange', mirarInvitacion);
mirarCompartido();
fotos.limpiarSobrantes(fotosDe(almacen.datos())).catch(() => {});

navigator.storage?.persist?.(); // Que el navegador no borre los datos si le falta espacio.

// --- Versión nueva ---
// sw.js la busca al abrir la aplicación. Si se ha dejado abierta, también al volver a ella.

const { serviceWorker } = navigator;
let ultimaBusqueda = Date.now();

async function buscarVersion() {
  if (document.hidden || Date.now() - ultimaBusqueda < 10 * 60_000) return;
  ultimaBusqueda = Date.now();
  const registro = await serviceWorker.ready;
  registro.active.postMessage('buscar-version');
  await registro.update().catch(() => {}); // Sin conexión: ya se buscará.
}

if (serviceWorker) {
  serviceWorker.addEventListener('message', ({ data }) => data === 'version-nueva' && avisarVersion());
  document.addEventListener('visibilitychange', buscarVersion);
  serviceWorker.register('sw.js');
}
