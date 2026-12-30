// Interfaz. Pinta lo que hay en el almacén y le pasa lo que hace cada persona.

import * as almacen from './almacen.js';
import { buscar } from './buscar.js';
import * as candado from './candado.js';
import * as cierre from './cierre.js';
import { escribirCopia, leerCopia, loQueFalta, seHaQuitado, soloDe } from './copia.js';
import * as fotos from './fotos.js';
import { FUTURAS, camposDePartes, esDeAqui, esFutura, esNota, esTienda, fotosDe, fusionarCampos, iguales, limpiar, mismoRegistro, normal, partesDe, tituloDeNota, vacio } from './fusion.js';
import { enSingular, nombreConocido, sugerir } from './habituales.js';
import { MOMENTOS, ajustar, diaDe, fechasSemana, leerIngredientes, lunesDe, masDias, momentoDe, nombreDia, nombreSemana, porComprar, porMomento, semanaDe, sugerirPlatos, textoMenu } from './menu.js';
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

// Hay una sola página principal, Inicio. En el móvil, desde ella se entra en una lista, en Futuras,
// en el Menú o en las Notas; en pantalla ancha, Inicio ya muestra todas las listas abiertas.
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
const ui = { vista, lista, futura: sessionStorage.getItem('compra:futura'), semana: null }; // semana: su lunes; null es la de hoy.

const enInicio = () => ui.vista === 'compra' && !ui.lista;

function ver(destino) {
  if (destino.vista === ui.vista && destino.lista === ui.lista) return scrollTo(0, 0);
  if (destino === INICIO) return irAInicio();
  const desdeInicio = enInicio();
  if (history.state?.dialogo && !desdeInicio) {
    // Se va desde una ventana abierta en otra pantalla: antes hay que quitar la ventana del historial.
    faltaVolver = false;
    addEventListener('popstate', () => ver(destino), { once: true });
    return history.back();
  }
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
  Object.assign(ui, { vista, lista, ordenando: null, moviendo: false, semana: null });
  revisarPantalla();
  pintar();
  scrollTo(0, 0);
  if (vista === 'menu') irAHoy();
}

const revisarPantalla = () => mantenerEncendida(Boolean(ui.lista) && ajustes.leer().pantalla);

function entrar(id) {
  if (esNota(almacen.datos(), id)) return abrirNota(id);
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

/** La que se está viendo o, si está cerrada, una en la que se pueda añadir. */
function futuraAbierta() {
  const elegida = futuraElegida();
  return elegida.cerrada ? almacen.futuras().find((l) => !l.cerrada) : elegida;
}

const mudadas = new Map(); // id de una lista -> el que tiene ahora, porque ha dejado de compartirse o al revés.
const dondeEsta = (id) => (mudadas.has(id) ? dondeEsta(mudadas.get(id)) : id);

let faltaVolver = false; // Hay una ventana en el historial que aún no se ha quitado.

function abrir(dialogo) {
  // Si se pasa de una ventana a otra, la de antes ya tiene su sitio en el historial y vale el mismo.
  if (!faltaVolver || !history.state?.dialogo) history.pushState({ ...ui, dialogo: true }, '');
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
  if (mudadas.has(state.lista)) history.replaceState((state = { ...state, lista: dondeEsta(state.lista) }), '');
  if (state.lista && !almacen.datos().listas[state.lista]) return irAInicio(); // Esa lista ya no existe.
  if (state.vista !== ui.vista || state.lista !== ui.lista) mostrar(state);
});

// --- Pintado ---

const dibujo = (plantilla) => $(plantilla).content.firstElementChild.cloneNode(true);
const lapiz = () => dibujo('#lapiz');
const llave = (l) => l.candado && dibujo(l.cerrada ? '#llave-cerrada' : '#llave-abierta');
const soloAqui = (id) => esDeAqui(id) && dibujo('#solo-aqui');
/** Lo que acompaña al nombre de una lista o de una nota. */
const marcas = (l) => [llave(l), soloAqui(l.id)].filter(Boolean);
const secciones = new Map(); // id de lista -> <section>
let firmas = new WeakMap(); // <ul> -> contenido pintado, para no repetirlo

/** Lo que solo está aquí no se puede volver a bajar: se pide al navegador que no lo borre si le falta sitio. */
let pedido = false;
function conservar() {
  if (pedido || !Object.keys(almacen.datos().listas).some(esDeAqui)) return;
  pedido = true;
  navigator.storage?.persist?.().catch(() => {});
}

function pintar() {
  conservar();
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
  $('#vista-menu').hidden = ui.vista !== 'menu';
  $('#vista-notas').hidden = ui.vista !== 'notas';
  $('#bienvenida').hidden = listas.length > 0;
  $('#indice').hidden = listas.length === 0;
  $('#columnas').hidden = listas.length === 0;
  $('#buscar').hidden = !Object.keys(almacen.datos().articulos).length;
  $('#vista-compra').classList.toggle('dentro', Boolean(ui.lista));

  pintarIndice(listas);
  pintarColumnas(listas);
  pintarFuturas();
  pintarMenu();
  pintarNotas();
  pintarHoy();
  pintarDeOtros();
  if (dCompra.open) pintarCompra();
  if (dAjustes.open) pintarColores();
  pintarPapelera();
  if (dBuscar.open) pintarBuscar();
  if (dNota.open) refrescarNota();
  if (dLista.open && listaEditada) {
    marcarColor(almacen.datos().listas[listaEditada]?.color);
    campoAgrupar.checked = Boolean(almacen.datos().listas[listaEditada]?.agrupar);
  }
  if (dCandado.open && !porCrear && !estaAbierta(listaDelCandado)) dCandado.close(); // La ha borrado otra persona, o le ha cambiado la contraseña.
  if (dModelos.open) pintarModelos();
  animar(antes);
  recuperarFoco(foco);
}

function pintarIndice(listas) {
  $('#indice ul').classList.toggle('con-colores', listas.some((l) => l.color));
  const entradas = listas.map(({ id, nombre, color, candado: sal, cerrada }) => {
    const pendientes = almacen.articulosDe(id).filter((a) => !a.hecho);
    return { id, nombre, color, candado: Boolean(sal), cerrada, pendientes: pendientes.length, nuevos: pendientes.filter((a) => almacen.esNuevo(a.id)).length };
  });
  rellenar($('#indice ul'), entradas, ({ id, nombre, color, pendientes, nuevos, ...l }) =>
    el('li', color && { 'data-color': color },
      el('button', { type: 'button', onclick: () => entrar(id) },
        el('span', { className: 'nombre' }, nombre, ...marcas({ id, ...l })),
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
    pintarLlave(seccion, l);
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
    $('.ordenar', seccion).hidden = l.cerrada || (pendientes.length < 2 && !l.agrupar);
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
  $('.encabezado', seccion).after(crearCerrada(() => id));
  return seccion;
}

// --- Listas con contraseña ---

/** Lo que se ve en lugar de lo que hay en una lista, mientras no se abra en este dispositivo. */
function crearCerrada(cual) {
  const formulario = dibujo('#plantilla-cerrada');
  const { contrasena } = formulario.elements;
  conVer(formulario);
  formulario.onsubmit = async (e) => {
    e.preventDefault();
    const id = cual();
    await conEspera(formulario, 'Abriendo…', async () => {
      if (!(await almacen.abrirLista(id, contrasena.value))) throw new Error('Esa no es su contraseña.');
      formulario.reset();
      prepararFotos(id);
    });
    if (almacen.buscarLista(id)?.cerrada) contrasena.select();
  };
  return formulario;
}

/** Las de una lista recién abierta: las que ya estaban aquí se descifran, y las que se añadieron antes de abrirla se cifran. */
async function prepararFotos(lista) {
  for (const { id, foto } of almacen.articulosDe(lista)) {
    if (!foto) continue;
    if (candado.partirFoto(foto).clave) await fotos.enlace(foto).catch(() => {});
    else {
      const cifrada = (await fotos.cifradas([foto], almacen.nuevoId).catch(() => ({})))[foto];
      if (cifrada && almacen.datos().articulos[id]?.foto === foto) almacen.editar(id, { foto: cifrada });
    }
  }
}

/** Enseña esa lista, o la contraseña que hay que escribir para verla. */
function pintarLlave(raiz, l) {
  raiz.classList.toggle('con-llave', l.cerrada);
  for (const vieja of raiz.querySelectorAll('.encabezado .llave')) vieja.remove();
  $('.etiqueta', raiz).after(...marcas(l));
  pintarCerrada($('form.cerrada', raiz), l);
}

function pintarCerrada(formulario, l) {
  $('.una-vez', formulario).hidden = ajustes.leer().cierre !== '0'; // Si se cierran solas, no es verdad.
  $('.retenidos', formulario).hidden = !almacen.retenidos().some(({ id }) => id === l.id);
  if (formulario.dataset.lista === l.id) return;
  formulario.dataset.lista = l.id; // En Futuras, el mismo sirve para todas.
  formulario.reset();
  $('.error', formulario).hidden = true;
}

/** Botones para ver lo que se escribe en las contraseñas. */
function conVer(raiz) {
  for (const boton of raiz.querySelectorAll('.ver-clave')) {
    const campo = boton.previousElementSibling;
    const ver = (si) => {
      campo.type = si ? 'text' : 'password';
      boton.textContent = si ? 'Ocultar' : 'Ver';
    };
    boton.onclick = () => ver(campo.type === 'password');
    raiz.addEventListener('reset', () => ver(false));
  }
}

/** Mientras dura `f`, el botón dice que hay que esperar. Si falla, el formulario dice por qué. Devuelve si ha ido bien. */
async function conEspera(formulario, texto, f) {
  const boton = $('.principal', formulario);
  const error = $('.error', formulario);
  const antes = boton.textContent;
  boton.disabled = true;
  boton.textContent = texto;
  error.hidden = true;
  try {
    await f();
    return true;
  } catch (e) {
    error.textContent = e.message;
    error.hidden = false;
    return false;
  } finally {
    boton.disabled = false;
    boton.textContent = antes;
  }
}

const estaAbierta = (id) => almacen.buscarLista(id)?.cerrada === false;
const estaProtegida = almacen.tieneCandado;
/** Cómo se llaman las fotos de esa lista: si tiene contraseña, llevan su clave. */
const nombreDeFoto = (lista) => () => (estaProtegida(lista) ? candado.nuevaFoto(almacen.nuevoId()) : almacen.nuevoId());

/** Lo que pasa al dejar de compartir algo, o al compartirlo. Devuelve si se quiere seguir. */
function confirmarMudanza({ nombre, candado: tiene }, aqui) {
  if (!sincro.leerEstado().repo) return true;
  return confirm(aqui
    ? `${nombre} desaparecerá de los demás dispositivos, también de los tuyos. Lo que ya se había compartido sigue 30 días en sus papeleras, y en el historial de GitHub. ¿Dejar de compartirla?`
    : `${nombre} la verán todos los que comparten las listas${tiene ? ', aunque para abrirla necesitan la contraseña' : ''}. ¿Compartirla?`);
}

/** Deja de compartir una lista o una nota, o la comparte. Devuelve su id nuevo, que `antes` recibe justo antes de que cambie todo. */
async function mudar(id, aqui, antes) {
  const nuevas = {};
  for (;;) { // Si mientras se copian las fotos llega otra, también.
    if (!estaAbierta(id)) throw new Error('Otra persona acaba de cambiarla.');
    const faltan = almacen.articulosDe(id).map((a) => a.foto).filter((foto) => foto && !nuevas[foto]);
    if (!faltan.length) break;
    Object.assign(nuevas, await fotos.copias(faltan, nombreDeFoto(id)));
  }
  const destino = almacen.nuevoIdDeLista(aqui);
  const seguir = (viejo, nuevo) => { // Lo que se está viendo pasa a ser la de ahora.
    if (ui.lista === viejo) ui.lista = nuevo;
    if (ui.futura === viejo) sessionStorage.setItem('compra:futura', (ui.futura = nuevo));
    antes(nuevo);
  };
  mudadas.set(id, destino);
  seguir(id, destino);
  try {
    if (!almacen.mudarLista(id, destino, nuevas)) throw new Error('Acaba de cambiar en otra pestaña. Prueba otra vez.');
  } catch (error) { // No cabe, por ejemplo: todo sigue como estaba.
    mudadas.delete(id);
    seguir(destino, id);
    throw error;
  }
  return destino;
}

function quitarComprado(lista) {
  const borrado = almacen.quitarComprado(lista);
  const cuantos = Object.keys(borrado.articulos).length;
  avisar(cuantos === 1 ? '1 artículo quitado' : `${cuantos} artículos quitados`, volverAPoner(borrado));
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
      el('span', { className: 'texto' }, a.texto, a.nota && el('small', null, ...conEnlaces(a.nota)), resumenDePartes(partesDe(a))),
      a.nuevo && el('span', { className: 'nuevo' }, 'Nuevo'),
      (a.cantidad || a.precio !== undefined) && el('span', { className: 'cifras' },
        a.cantidad && el('b', null, verCantidad(a.cantidad)), a.precio !== undefined && el('small', null, euros(importe(a))))),
    el('button', { type: 'button', className: 'icono editar', 'aria-label': `Editar ${a.texto}`, onclick: () => abrirArticulo(a) },
      a.foto ? imagen(a.foto) : lapiz()),
    !a.hecho && asaDeLista(a.texto, almacen.mover));
  li.dataset.id = a.id;
  return li;
}

/** «1 de 3 · Falta: velas, regalo». */
function resumenDePartes(partes) {
  if (!partes.length) return null;
  const faltan = partes.filter((p) => !p.hecha).map((p) => p.texto);
  return el('small', null, `${partes.length - faltan.length} de ${partes.length}${faltan.length ? ` · Falta: ${faltan.join(', ')}` : ''}`);
}

/** Para ordenar los pasillos de una tienda. */
function filaPasillo(id, lista) {
  const li = el('li', { className: 'fila' }, el('span', { className: 'nombre' }, PASILLOS[id]),
    asaDeLista(PASILLOS[id], (cual, anterior) => almacen.moverPasillo(lista, cual, anterior)));
  li.dataset.id = id;
  return li;
}

/** Lo que se agarra para mover aquello en lo que está. */
const asa = (nombre, alAgarrar, alTeclear) =>
  el('button', { type: 'button', className: 'icono asa', 'aria-label': `Mover ${nombre}`,
    onpointerdown: (e) => !e.button && !arrastrando && alAgarrar(e, e.currentTarget.parentElement),
    onkeydown: (e) => alTeclear(e, e.currentTarget.parentElement),
    oncontextmenu: (e) => e.preventDefault() }, dibujo('#asa'));

/** Al soltar la fila se llama a `mover` con su id y el de la que queda encima. */
const asaDeLista = (nombre, mover) => asa(nombre, (e, li) => arrastrar(e, li, mover), (e, li) => moverConTeclas(e, li, mover));

function pintarFuturas() {
  const elegida = futuraElegida();
  const { id, nombre, color } = elegida;
  pintarLlave($('#vista-futuras'), elegida);
  const articulos = almacen.articulosDe(id).reverse();
  const hechos = articulos.filter((a) => a.hecho);
  ponerColor($('#vista-futuras'), color);
  $('#vista-futuras .etiqueta').textContent = nombre;
  $('#vista-futuras .editar-lista').setAttribute('aria-label', `Cambiar el nombre, el color o eliminar ${nombre}`);
  $('#anadir-futura').elements.texto.setAttribute('aria-label', `Añadir a ${nombre}`);

  const grupos = almacen.futuras().map((l) => ({ id: l.id, nombre: l.nombre, color: l.color, candado: Boolean(l.candado), cerrada: l.cerrada, cuantos: almacen.articulosDe(l.id).filter((a) => !a.hecho).length }));
  rellenar($('#grupos ul'), grupos, (l) =>
    el('li', l.color && { 'data-color': l.color },
      el('button', { type: 'button', value: l.id, onclick: () => elegirFutura(l.id) }, ...marcas(l), l.nombre, l.cuantos > 0 && el('small', null, String(l.cuantos)))));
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
    a.nota && el('p', null, ...conEnlaces(a.nota)),
    partesDe(a).length > 0 && partesDeTarjeta(a, () => abrirArticulo(a)));
  li.dataset.id = a.id;
  return li;
}

const PARTES_A_LA_VISTA = 6;

/** Lo que incluye, para marcarlo ahí mismo. Si es mucho, lo que falta; el resto está en su ventana. */
function partesDeTarjeta(a, abrirla) {
  const partes = partesDe(a);
  const hechas = partes.filter((p) => p.hecha);
  const cuenta = el('p', { className: 'cuenta' }, `${hechas.length} de ${partes.length}`);
  if (a.hecho) return cuenta;
  const aLaVista = partes.length <= PARTES_A_LA_VISTA ? partes : [...partes.filter((p) => !p.hecha), ...hechas].slice(0, PARTES_A_LA_VISTA - 1);
  const resto = partes.length - aLaVista.length;
  return el('div', { className: 'partes' }, cuenta,
    el('ul', null, ...aLaVista.map((p) => {
      const casilla = el('input', { type: 'checkbox', checked: p.hecha, onchange: () => almacen.marcarParte(a, p, casilla.checked) });
      const li = el('li', p.hecha && { className: 'hecha' }, el('label', null, casilla, el('span', null, p.texto)));
      li.dataset.parte = p.id;
      return li;
    })),
    resto > 0 && el('button', { type: 'button', className: 'discreto', onclick: abrirla }, `y ${resto} más`));
}

function imagen(id) {
  const img = el('img', { alt: '' });
  const lista = fotos.enlaceListo(id);
  if (lista) img.src = lista;
  else fotos.enlace(id).then((url) => url && (img.src = url));
  return img;
}

/** De qué web es una dirección, o null si no lo es. `URL.canParse` no está en navegadores de hace pocos años. */
function webDe(texto) {
  if (!/^https?:\/\//.test(texto)) return null;
  try {
    return new URL(texto).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

/** Convierte las direcciones web de una nota en enlaces cortos. */
function conEnlaces(nota) {
  return nota.split(/(https?:\/\/[^\s]+)/).filter(Boolean).map((trozo) => {
    const web = webDe(trozo);
    return web ? el('a', { href: trozo, target: '_blank', rel: 'noopener noreferrer' }, web) : trozo;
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
  const parte = activo?.closest('[data-parte]')?.dataset.parte;
  return id && { id, selector: parte ? `[data-parte="${parte}"] input` : activo.matches('.asa') ? '.asa' : activo.localName };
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

/** Sigue al dedo desde que agarra `nodo` hasta que lo suelta. Cerca de los bordes, la página se desplaza sola. */
function seguirDedo(e, nodo, mover, soltar) {
  e.preventDefault();
  const agarrado = e.currentTarget;
  let { clientX: x, clientY: y } = e;
  let cuadro;
  const desplazar = () => {
    const paso = y < 170 ? -8 : y > innerHeight - 130 ? 8 : 0;
    if (paso) {
      scrollBy(0, paso);
      mover(x, y);
    }
    cuadro = requestAnimationFrame(desplazar);
  };
  arrastrando = true;
  nodo.classList.add('arrastrada');
  agarrado.setPointerCapture(e.pointerId);
  agarrado.onpointermove = (ev) => {
    ({ clientX: x, clientY: y } = ev);
    mover(x, y);
  };
  agarrado.onlostpointercapture = () => { // Llega siempre: al levantar el dedo o si algo lo interrumpe.
    cancelAnimationFrame(cuadro);
    agarrado.onpointermove = agarrado.onlostpointercapture = null;
    nodo.classList.remove('arrastrada');
    arrastrando = false;
    soltar();
  };
  cuadro = requestAnimationFrame(desplazar);
}

// El artículo sigue al dedo y son los demás los que cambian de sitio: si se moviera él en la
// página, el navegador dejaría de avisar de por dónde va el dedo.
function arrastrar(e, li, mover) {
  const ul = li.parentElement;
  const agarre = e.clientY - li.getBoundingClientRect().top;
  const alEmpezar = li.previousElementSibling;

  const recolocar = (x, y) => {
    const dedo = y - agarre - ul.getBoundingClientRect().top + ul.offsetTop;
    const mitad = (otro) => otro.offsetTop + otro.offsetHeight / 2;
    // Cambian de sitio en cuanto el borde del que se mueve pasa de la mitad del otro.
    for (let otro; (otro = li.previousElementSibling) && dedo < mitad(otro);) saltar(otro, () => li.after(otro));
    for (let otro; (otro = li.nextElementSibling) && dedo + li.offsetHeight > mitad(otro);) saltar(otro, () => li.before(otro));
    const arriba = Math.max(ul.offsetTop, Math.min(dedo, ul.offsetTop + ul.offsetHeight - li.offsetHeight));
    li.style.transform = `translateY(${arriba - li.offsetTop}px)`;
  };
  const soltar = () => {
    li.style.transform = '';
    firmas.delete(ul); // Lo que se ve ya no es lo último pintado.
    if (li.previousElementSibling === alEmpezar) pintar();
    else mover(li.dataset.id, li.previousElementSibling?.dataset.id ?? null);
  };
  seguirDedo(e, li, recolocar, soltar);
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

function resaltar(nodo) {
  if (!nodo) return;
  nodo.classList.remove('resaltada');
  void nodo.offsetWidth; // Si aún se estaba resaltando, empieza otra vez.
  nodo.classList.add('resaltada');
  nodo.onanimationend = () => nodo.classList.remove('resaltada');
}

function borrarConDeshacer(ids, texto) {
  avisar(texto, volverAPoner(almacen.borrarArticulos(ids)));
}

/** Para deshacer un borrado. Pasado casi un minuto, sus fotos ya no estarán en GitHub: se vuelven a subir desde aquí. */
function volverAPoner(borrado) {
  const cuando = Date.now();
  return async () => {
    almacen.restaurar(borrado);
    if (Date.now() - cuando < 45_000) return;
    for (const { foto } of Object.values(borrado.articulos)) {
      const blob = foto && (await fotos.obtener(foto));
      if (blob) await fotos.guardar(foto, blob);
    }
  };
}

const aviso = $('#aviso');
const PARA_DESHACER = 15_000;
let relojAviso;
let hayVersionNueva = false;
let conTeclado = false; // Lo último que se ha usado es el teclado, y no el ratón o el dedo.

function avisar(texto, hacer, boton = 'Deshacer') {
  ($('dialog[open]') ?? document.body).append(aviso); // Con una ventana abierta, lo de fuera de ella queda tapado.
  aviso.replaceChildren(texto, ...(hacer ? [
    el('button', { type: 'button', className: 'hacer', onclick: () => { quitarAviso(); hacer(); } }, boton),
    el('button', { type: 'button', className: 'cerrar', 'aria-label': 'Quitar este aviso', onclick: quitarAviso }, '×'),
  ] : []));
  aviso.hidden = false;
  contarAviso(hacer ? PARA_DESHACER : 3000);
  // Con el teclado, si lo que se ha usado ya no está, se sigue por aquí. Al escribir no se quita el foco de su sitio.
  if (hacer && conTeclado && document.activeElement === document.body) $('.hacer', aviso).focus();
}

function contarAviso(ms) {
  clearTimeout(relojAviso);
  relojAviso = setTimeout(quitarAviso, ms);
}

function quitarAviso() {
  clearTimeout(relojAviso);
  const teniaElFoco = aviso.contains(document.activeElement);
  aviso.hidden = true;
  if (teniaElFoco) [...document.querySelectorAll('dialog[open] .cerrar, main .volver, #indice button, .nueva-columna')].find((b) => b.getClientRects().length)?.focus({ preventScroll: true });
  if (hayVersionNueva) avisarVersion();
}

// Mientras se está encima, con el ratón o con el teclado, no se va.
const esperando = () => $('.hacer', aviso) && !aviso.hidden;
for (const entra of ['pointerenter', 'focusin']) aviso.addEventListener(entra, () => esperando() && clearTimeout(relojAviso));
for (const sale of ['pointerleave', 'focusout']) aviso.addEventListener(sale, () => esperando() && contarAviso(PARA_DESHACER / 3));

addEventListener('pointerdown', () => (conTeclado = false), true);
addEventListener('keydown', (e) => {
  conTeclado = true;
  const escribe = e.target.closest?.('textarea, select, input:not([type=checkbox], [type=radio])'); // Ahí deshace lo escrito.
  if (e.key.toLowerCase() !== 'z' || !(e.ctrlKey || e.metaKey) || e.shiftKey || escribe || !esperando()) return;
  e.preventDefault();
  $('.hacer', aviso).click();
}, true);

// Si algo no cabe en el dispositivo se dice, y la pantalla vuelve a lo que de verdad está guardado. Las ventanas
// se cierran después de guardar: así, lo escrito sigue ahí.
function alFallar(error) {
  if (!(error instanceof almacen.ErrorSinSitio)) return;
  firmas = new WeakMap();
  pintar();
  avisar(error.message);
}
addEventListener('error', ({ error }) => alFallar(error));
addEventListener('unhandledrejection', ({ reason }) => alFallar(reason));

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

// --- Lo que ha cambiado otra persona ---
// Una ventana lo dice y se queda hasta que se cierra: en una lista larga, lo nuevo puede quedar donde
// no se ve. No impide seguir usando la lista. Además, en las tiendas queda marcado como «Nuevo».

const deOtros = $('#de-otros');
const CABEN = 5;
let porVer = []; // Como `novedades`, de fusion.js.

const viendo = (lista) => (ui.vista === 'notas' ? esNota(almacen.datos(), lista) : (ui.vista === 'futuras' ? futuraElegida().id : ui.lista) === lista);
/** Dónde está en la página: una nota tiene el id de su lista. */
const nodoDe = (id) => {
  const { cuerpo, lista } = almacen.datos().articulos[id] ?? {};
  return $(`[data-id="${cuerpo ? lista : id}"]`);
};

function apuntarDeOtros(cambios) {
  const datos = almacen.datos();
  // Lo de las tiendas se dice siempre. Lo de Futuras, el Menú y las Notas no corre prisa: solo si se están viendo.
  const interesa = ({ id, plato }) => {
    if (plato) return ui.vista === 'menu' && datos.menu[id].dia >= diaDe();
    const { lista } = datos.articulos[id];
    if (dNota.open && nota?.id === lista) return false; // Ya se ve en su ventana.
    return !datos.listas[lista]?.cerrada && (esTienda(datos, lista) || viendo(lista));
  };
  const ahora = cambios.filter(interesa);
  if (!ahora.length) return;
  const antes = new Map(porVer.map((n) => [n.id, n]));
  const ids = new Set(ahora.map((n) => n.id));
  // Si se añade y luego se cambia, aquí sigue siendo nuevo, y de quien lo añadió.
  porVer = [...porVer.filter((n) => !ids.has(n.id)), ...ahora.map((n) => (!n.nuevo && antes.get(n.id)?.nuevo ? antes.get(n.id) : n))];
  firmas.delete(deOtros);
  deOtros.hidden = true; // Al volver a enseñarse, se mueve: así se nota que hay algo más.
}

/** Lo que está por ver, junto por sitio y persona, y empezando por donde se está. Lo que entretanto se ha comprado o quitado ya no sale. */
function gruposDeOtros() {
  const { articulos, menu, listas } = almacen.datos();
  // Lo de una lista con contraseña no se enseña en otra pantalla: puede haber alguien mirando.
  const seDice = (a) => a && !a.hecho && (!estaProtegida(a.lista) || viendo(a.lista));
  porVer = porVer.filter(({ id, plato }) => (plato ? menu[id] : seDice(articulos[id])));
  const grupos = new Map();
  for (const { id, nuevo, plato, de } of porVer) {
    const deNota = !plato && esNota(almacen.datos(), articulos[id].lista);
    const donde = plato ? 'menu' : deNota ? 'notas' : articulos[id].lista;
    const clave = `${donde} ${nuevo} ${de ?? ''}`;
    if (!grupos.has(clave)) {
      const sitio = plato ? (nuevo ? 'l menú' : ' el menú') : deNota ? ' Notas' : ` ${almacen.buscarLista(donde)?.nombre}`;
      grupos.set(clave, { donde, nuevo, titulo: `${de ? `${de.slice(0, 20)} ha` : 'Han'} ${nuevo ? 'añadido a' : 'cambiado en'}${sitio}`, color: listas[donde]?.color ?? '', cosas: [] });
    }
    const { texto, cantidad, nota, dia, momento } = plato ? menu[id] : articulos[id];
    if (deNota) grupos.get(clave).cosas.push({ id, texto: tituloDeNota(listas[articulos[id].lista], articulos[id]) });
    else grupos.get(clave).cosas.push({ id, texto, cantidad, detalle: plato ? `${nombreDia(dia)}, ${MOMENTOS[momentoDe({ momento })].toLowerCase()}` : nota });
  }
  const puesto = (g) => (g.donde === ui.lista ? 0 : 2) + (g.nuevo ? 0 : 1);
  return [...grupos.values()].sort((a, b) => puesto(a) - puesto(b));
}

function pintarDeOtros() {
  const grupos = gruposDeOtros();
  deOtros.hidden = grupos.length === 0;
  ponerColor(deOtros, grupos[0]?.color);
  const firma = JSON.stringify(grupos);
  if (firmas.get(deOtros) === firma) return;
  firmas.set(deOtros, firma);
  deOtros.replaceChildren(
    ...grupos.flatMap(({ titulo, cosas }) => [
      el('h2', null, titulo),
      el('ul', null,
        ...cosas.slice(0, cosas.length > CABEN ? CABEN - 1 : CABEN).map(({ texto, cantidad, detalle }) => el('li', null,
          el('span', null, texto, detalle && el('small', null, detalle.replace(/https?:\/\/\S+/g, 'enlace').slice(0, 80))), cantidad && el('b', null, verCantidad(cantidad)))),
        cosas.length > CABEN && el('li', null, `y ${cosas.length - CABEN + 1} más`)),
    ]),
    el('footer', null,
      el('button', { type: 'button', onclick: cerrarDeOtros }, 'Entendido'),
      grupos.length > 0 && el('button', { type: 'button', className: 'ver', onclick: () => verDeOtros(grupos) }, 'Ver')));
}

function cerrarDeOtros() {
  porVer = [];
  pintarDeOtros();
}

/** Lleva hasta el primero y los resalta. Lo de otras tiendas ya se ha leído, y en Inicio sigue diciendo que hay algo nuevo. */
function verDeOtros([{ donde }]) {
  const datos = almacen.datos();
  const cosas = porVer.filter(({ id, plato }) => {
    const lista = datos.articulos[id]?.lista;
    return donde === 'menu' ? plato : !plato && (donde === 'notas' ? esNota(datos, lista) : lista === donde);
  });
  cerrarDeOtros();
  if (donde === 'menu') {
    ui.semana = lunesDe(almacen.datos().menu[cosas[0].id].dia);
    pintar();
  } else if (donde !== 'notas' && !esFutura(datos, donde) && ui.lista !== donde) entrar(donde);
  // Si hay algo añadido, va hasta ello antes que hasta lo cambiado.
  const nodos = cosas.map(({ id, nuevo }) => ({ nuevo, nodo: nodoDe(id) })).filter(({ nodo }) => nodo);
  const puesto = ({ nuevo, nodo }) => nodo.getBoundingClientRect().top + (nuevo ? 0 : 1e6);
  nodos.sort((a, b) => puesto(a) - puesto(b))[0]?.nodo.scrollIntoView({ block: 'center' });
  for (const { nodo } of nodos) resaltar(nodo);
}

// --- Casillas de una ventana ---

/**
 * Lo que incluye un artículo, o las casillas de una nota: se marcan, se quitan y se añaden, y `partes` es lo que hay.
 * `formulario` es el del campo para añadir. Después de cada cambio se llama a `alCambiar`.
 */
function crearCasillas(caja, formulario, alCambiar = () => {}) {
  const nueva = $('.anadir input', caja);
  let partes = [];

  const cambiar = (otras) => {
    partes = otras;
    pintarlas();
    alCambiar();
  };
  const pintarlas = () => $('ul', caja).replaceChildren(...partes.map((p) => {
    const casilla = el('input', { type: 'checkbox', checked: p.hecha, onchange: () => {
      partes = partes.map((otra) => (otra.id === p.id ? { ...otra, hecha: casilla.checked } : otra));
      alCambiar();
    } });
    return el('li', null, el('label', null, casilla, el('span', null, p.texto)),
      el('button', { type: 'button', className: 'icono', 'aria-label': `Quitar ${p.texto}`, onclick: () => {
        cambiar(partes.filter((otra) => otra.id !== p.id));
        nueva.focus();
      } }, '×'));
  }));
  const anadir = (textos) => {
    const hay = new Set(partes.map((p) => normal(p.texto)));
    const faltan = textos.filter((texto) => !hay.has(normal(texto)));
    nueva.value = '';
    cambiar([...partes, ...faltan.map((texto, i) => ({ id: almacen.nuevoId(Date.now() + i), texto: texto.slice(0, 100), hecha: false }))]);
  };
  /** Lo escrito sin pulsar «+» también cuenta. */
  const completar = () => nueva.value.trim() && anadir([nueva.value.trim()]);

  formulario.onsubmit = (e) => {
    e.preventDefault();
    completar();
    nueva.focus();
    nueva.scrollIntoView({ block: 'nearest' });
  };
  nueva.addEventListener('paste', (e) => {
    const textos = lineas(e.clipboardData?.getData('text/plain') ?? '');
    if (textos.length < 2) return;
    e.preventDefault();
    anadir(textos);
  });
  return {
    get partes() { return partes; },
    poner(otras) {
      partes = otras;
      pintarlas();
    },
    vaciarCampo: () => (nueva.value = ''),
    completar,
  };
}

// --- Ventana de artículo ---

const dArticulo = $('#d-articulo');
const fArticulo = $('form', dArticulo);
const incluye = crearCasillas($('#partes'), $('#f-parte'));
let editando; // { original, fotoNueva, sinFoto, vistaPrevia }

function abrirArticulo(original) {
  editando = { original };
  $('.principal', fArticulo).disabled = false;
  const nuevo = !original.id;
  $('#t-articulo').textContent = nuevo ? 'Añadir' : 'Editar';
  $('#borrar-articulo').hidden = nuevo;
  fArticulo.elements.texto.value = original.texto ?? '';
  fArticulo.elements.nota.value = original.nota ?? '';
  fArticulo.elements.cantidad.value = original.cantidad ?? '';
  fArticulo.elements.precio.value = original.precio === undefined ? '' : String(original.precio).replace('.', ',');
  const destino = (l) => el('label', l.color && { 'data-color': l.color },
    el('input', { type: 'radio', name: 'lista', value: l.id, checked: l.id === original.lista }), l.nombre, soloAqui(l.id));
  const tiendas = tiendasAbiertas();
  $('#destinos').replaceChildren(...tiendas.map(destino));
  $('#destinos').parentElement.hidden = tiendas.length === 0;
  $('#destinos-futuras').replaceChildren(...almacen.futuras().filter((l) => !l.cerrada).map(destino));
  fArticulo.elements.pasillo.replaceChildren(el('option', { value: '' }), ...enOrden().map((p) => el('option', { value: p }, PASILLOS[p])));
  fArticulo.elements.pasillo.value = original.pasillo ?? '';
  incluye.vaciarCampo();
  incluye.poner(partesDe(original));
  revisarArticulo();
  mostrarFoto(null);
  const ficha = editando;
  if (original.foto) fotos.enlace(original.foto).then((url) => {
    if (editando === ficha && !ficha.fotoNueva && !ficha.sinFoto) mostrarFoto(url, true);
  });
  abrir(dArticulo);
  if (nuevo) fArticulo.elements.texto.focus();
}

const tiendasAbiertas = () => almacen.listas().filter((l) => !l.cerrada);

/** Lo que depende de otra cosa de la misma ventana: de qué es el precio, y el pasillo si la lista los usa. */
function revisarArticulo() {
  const { texto, cantidad, precio, lista, pasillo } = fArticulo.elements;
  $('#precio-de').textContent = precioDe(cantidad.value);
  precio.setCustomValidity(Number.isNaN(leerPrecio(precio.value)) ? 'Escribe solo el importe, por ejemplo 59,99' : '');
  $('#partes').hidden = !esFutura(almacen.datos(), lista.value) && !incluye.partes.length;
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

function elegirFoto(campo) {
  const [archivo] = campo.files;
  campo.value = '';
  return archivo ? reducirFoto(archivo) : null;
}

async function reducirFoto(archivo) {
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

// Si se elige otra foto o se abre otro artículo mientras se procesa la imagen, descarta el resultado anterior.
async function procesarFoto(foto) {
  const ficha = editando;
  const boton = $('.principal', fArticulo);
  boton.disabled = true;
  ficha.procesando = foto;
  const blob = await foto;
  if (!dArticulo.open || ficha !== editando || ficha.procesando !== foto) return;
  boton.disabled = false;
  if (blob) ponerFotoNueva(blob);
}

// La cámara y la galería son dos botones: con uno solo, Android enseña nada más que la galería.
$('#hacer-foto').onchange = $('#elegir-foto').onchange = (e) => procesarFoto(elegirFoto(e.target));

$('#camara-futura').onchange = $('#foto-futura').onchange = async (e) => {
  const lista = futuraAbierta().id;
  const blob = await elegirFoto(e.target);
  if (blob && ui.vista === 'futuras' && lista === futuraElegida().id && !$('dialog[open]')) anadirFutura(blob);
};

function anadirFutura(blob) {
  const campo = $('#anadir-futura').elements.texto;
  abrirArticulo({ lista: futuraElegida().id, texto: campo.value });
  campo.value = '';
  ponerFotoNueva(blob);
}

/** En un ordenador, «Copiar imagen» en cualquier web y pegarla en Futuras o en la ventana de un artículo o de una nota. */
addEventListener('paste', async (e) => {
  const imagen = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
  if (!imagen || e.clipboardData.getData('text/plain').trim()) return; // Un texto copiado de Word trae también su imagen.
  const enFuturas = () => ui.vista === 'futuras' && !futuraElegida().cerrada && !$('dialog[open]');
  const enNota = dNota.open && !nota.cerrada;
  if (!dArticulo.open && !enNota && !enFuturas()) return;
  e.preventDefault();
  if (enNota) return procesarFotoDeNota(reducirFoto(imagen));
  if (dArticulo.open) return procesarFoto(reducirFoto(imagen));
  const blob = await reducirFoto(imagen);
  if (blob && enFuturas()) anadirFutura(blob);
});

$('#quitar-foto').onclick = () => {
  Object.assign(editando, { fotoNueva: null, sinFoto: true, procesando: null });
  $('.principal', fArticulo).disabled = false;
  mostrarFoto(null);
};

fArticulo.onsubmit = async (e) => {
  e.preventDefault();
  const ficha = editando;
  const { original, fotoNueva, sinFoto } = ficha;
  const { texto, nota, lista, precio, cantidad, pasillo } = fArticulo.elements;
  if (!texto.value.trim()) return texto.focus();

  let foto = sinFoto ? undefined : original.foto;
  const cifrar = estaProtegida(lista.value);
  const entraConFoto = foto && cifrar && !estaProtegida(original.lista); // Viene de una lista que ven todos.
  const cambiaDeSitio = foto && esDeAqui(lista.value) !== esDeAqui(original.lista); // La que se comparte se borra de GitHub, y la que no, hay que subirla.
  if (fotoNueva || entraConFoto || cambiaDeSitio) {
    const boton = $('.principal', fArticulo);
    boton.disabled = true;
    try {
      if (fotoNueva) {
        foto = cifrar ? candado.nuevaFoto(almacen.nuevoId()) : almacen.nuevoId();
        await fotos.guardar(foto, fotoNueva);
      } else foto = (await fotos.copias([foto], nombreDeFoto(lista.value)))[foto];
    } catch (error) {
      if (ficha === editando) boton.disabled = false;
      return avisar(!fotoNueva && error.name === 'Error' ? error.message : 'No queda sitio en este dispositivo para guardar la foto.');
    }
    if (!dArticulo.open || ficha !== editando || fotoNueva !== ficha.fotoNueva) return;
  }
  incluye.completar();

  const campos = {
    texto: texto.value.trim(),
    cantidad: leerCantidad(cantidad.value) || undefined,
    precio: leerPrecio(precio.value),
    nota: nota.value.trim() || undefined,
    pasillo: pasillo.value || undefined,
    foto,
    lista: lista.value,
    ...Object.fromEntries(Object.keys(camposDePartes(partesDe(original))).map((campo) => [campo, undefined])), // Las que se han quitado.
    ...camposDePartes(incluye.partes),
  };
  $('.principal', fArticulo).disabled = false; // Si no se puede guardar, hay que poder intentarlo otra vez.
  if (!original.id) {
    const { lista: destino, texto: nombre, ...extra } = campos;
    almacen.anadir(destino, nombre, extra);
    dArticulo.close();
    if (campos.lista !== original.lista) avisar(`Añadido en ${sitio(campos.lista)}`);
    return;
  }
  // Solo lo que ha cambiado, para no pisar lo que otra persona haya tocado mientras tanto.
  for (const clave of Object.keys(campos)) if (campos[clave] === original[clave]) delete campos[clave];
  if (!Object.keys(campos).length) return dArticulo.close();
  if (campos.lista) campos.hecho = false;
  const { id, ...respaldo } = original;
  almacen.editar(id, campos, respaldo);
  dArticulo.close();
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
const { nombre: campoNombre, color: campoColor, agrupar: campoAgrupar, candado: campoCandado, aqui: campoAqui } = $('form', dLista).elements;
campoAgrupar.onchange = () => listaEditada && almacen.editarLista(listaEditada, { agrupar: campoAgrupar.checked });
const decirQuienVe = () => {
  $('#campo-candado small').textContent = campoAqui.checked ? 'Quien use este dispositivo verá que existe, pero no lo que hay.' : 'Los demás verán que existe, pero no lo que hay.';
};
campoAqui.onchange = async () => {
  if (!listaEditada) return decirQuienVe(); // Al crearla se mira.
  const id = listaEditada;
  const aqui = campoAqui.checked;
  let editada = id; // Si entretanto se abre la ventana de otra, no se toca.
  const lista = almacen.buscarLista(id);
  if (!lista || !confirmarMudanza(lista, aqui)) return (campoAqui.checked = !aqui);
  campoAqui.disabled = true;
  try {
    await mudar(id, aqui, (destino) => {
      if (listaEditada === editada) listaEditada = editada = destino;
    });
    avisar(`${lista.nombre}: ${aqui ? 'ahora está solo en este dispositivo' : 'ahora la ven todos'}`);
  } catch (error) {
    if (listaEditada === editada) campoAqui.checked = !aqui;
    if (error instanceof almacen.ErrorSinSitio) throw error;
    avisar(error.message);
  } finally {
    campoAqui.disabled = false;
  }
};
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
  $('#campo-agrupar').hidden = futura || Boolean(lista?.cerrada);
  $('#campo-candado').hidden = Boolean(id);
  campoCandado.checked = false;
  campoAqui.checked = esDeAqui(id);
  campoAqui.closest('label').hidden = Boolean(lista?.cerrada);
  decirQuienVe();
  $('#candado-lista').hidden = !id || lista.cerrada;
  $('#duplicar-lista').hidden = !id || lista.cerrada || !almacen.articulosDe(id).length;
  $('#candado-lista').textContent = lista?.candado ? 'Cerrarla, o cambiar la contraseña' : 'Poner contraseña';
  campoAgrupar.checked = Boolean(lista?.agrupar);
  $('#mas-sugerencias').replaceChildren(...(id ? [] : sugerencias(futura)));
  abrir(dLista);
  if (!id) campoNombre.focus();
}

$('form', dLista).onsubmit = (e) => {
  e.preventDefault();
  const nombre = campoNombre.value.trim();
  if (!nombre) return campoNombre.focus();
  if (listaEditada) {
    if (nombre !== nombreAntes) almacen.editarLista(listaEditada, { nombre });
    return dLista.close();
  }
  const nueva = { nombre, color: campoColor.value, futura: deFuturas, agrupar: campoAgrupar.checked, aqui: campoAqui.checked };
  if (campoCandado.checked) return crearConCandado(nueva);
  crearLista(nueva);
};

function crearLista({ nombre, color, futura, agrupar, aqui }) {
  const id = almacen.crearLista(nombre, color, futura, agrupar, aqui);
  dLista.close();
  irAAnadir(id, futura);
  return id;
}

function irAAnadir(id, futura) {
  entrar(id);
  (futura ? $('#anadir-futura').elements.texto : $('.anadir input', secciones.get(id))).focus();
}

/** Primero la contraseña y luego la lista: si se cancela, no queda una sin ella. Si ya hay una que se llama así, se le pone a esa. */
function crearConCandado(nueva) {
  const hay = (nueva.futura ? almacen.futuras() : almacen.listas()).find((l) => !l.cerrada && esDeAqui(l.id) === nueva.aqui && normal(l.nombre) === normal(nueva.nombre));
  dLista.close();
  if (!hay) return abrirCandado(null, nueva);
  entrar(hay.id);
  abrirCandado(hay.id);
}

/** Botones para crear de un toque las listas habituales que aún no están. */
function sugerencias(futura = false) {
  const hay = new Set((futura ? almacen.futuras() : almacen.listas()).map((l) => normal(l.nombre)));
  return (futura ? SUGERENCIAS_FUTURAS : SUGERENCIAS).filter((nombre) => !hay.has(normal(nombre))).map((nombre) =>
    el('button', { type: 'button', onclick: () => {
      const nueva = { nombre, color: dLista.open ? campoColor.value : '', futura, agrupar: dLista.open && campoAgrupar.checked, aqui: dLista.open && campoAqui.checked };
      if (dLista.open && campoCandado.checked) return crearConCandado(nueva);
      const id = crearLista(nueva);
      avisar(`${nombre}: lista creada`, () => {
        if (almacen.articulosDe(id).length) return avisar('La lista ya tiene artículos. Puedes eliminarla desde el lápiz.');
        almacen.borrarLista(id);
      });
    } }, nombre));
}

$('#duplicar-lista').onclick = async ({ target: boton }) => {
  const id = listaEditada;
  if (!estaAbierta(id)) return dLista.close();
  boton.disabled = true;
  try {
    // En una lista con contraseña cada artículo tiene su foto, que se borra con él. En una que es solo de aquí, por si luego se comparte.
    const suyas = estaProtegida(id) || esDeAqui(id) ? almacen.articulosDe(id).map((a) => a.foto).filter(Boolean) : [];
    const nuevas = await fotos.copias(suyas, nombreDeFoto(id));
    if (!estaAbierta(id)) return dLista.close();
    const { id: nueva, deshacer } = almacen.duplicarLista(id, nuevas);
    dLista.close();
    entrar(nueva);
    $(`[data-id="${almacen.articulosDe(nueva)[0]?.id}"]`)?.closest('.lista')?.scrollIntoView({ block: 'nearest' });
    avisar(`${almacen.buscarLista(nueva).nombre}: lista creada`, () => {
      deshacer();
      if (esFutura(almacen.datos(), id)) elegirFutura(id);
    });
  } catch (error) {
    if (error instanceof almacen.ErrorSinSitio) throw error;
    avisar(error.message);
  } finally {
    boton.disabled = false;
  }
};

$('#borrar-lista').onclick = () => {
  const id = listaEditada;
  const { nombre, cerrada } = almacen.buscarLista(id) ?? {};
  if (cerrada && !confirm(`${nombre} tiene contraseña y no puedes ver lo que hay. ¿Eliminarla${esDeAqui(id) ? '' : ' para todos'}?`)) return;
  dLista.close();
  if (!nombre) return; // La acaba de borrar otra persona.
  const volver = volverAPoner(almacen.borrarLista(id));
  avisar(`${nombre}: lista eliminada`, () => {
    volver();
    entrar(id);
  });
};

// --- Notas ---

function pintarNotas() {
  const notas = almacen.notas();
  $('#sin-notas').hidden = notas.length > 0;
  rellenar($('#notas'), notas.map(({ demas, ...n }) => n), tarjetaDeNota);
}

function tarjetaDeNota({ id, lista, cuerpo, texto, foto, partes, fijada, candado: sal, cerrada }) {
  const [primera = '', ...resto] = texto.trim().split('\n');
  const deTitulo = lista.sinTitulo && !cerrada; // Si no lo tiene, hace de título la primera línea.
  const nombre = deTitulo ? tituloDeNota(lista, { nota: primera }) : lista.nombre;
  const cuerpoVisible = deTitulo && nombre === primera.trim() ? resto.join('\n').trim() : texto.trim();
  const li = el('li', { className: 'nota', onclick: (e) => !e.target.closest('a, label, button') && !String(getSelection()) && abrirNota(id) },
    el('h3', null, el('button', { type: 'button', className: 'abrir', onclick: () => abrirNota(id) }, nombre, ...marcas({ id, candado: sal, cerrada })), fijada && dibujo('#chincheta')),
    cerrada && el('p', { className: 'ayuda' }, 'Tiene contraseña.'),
    foto && imagen(foto),
    cuerpoVisible && el('p', { className: 'texto' }, ...conEnlaces(cuerpoVisible)),
    partes.length > 0 && partesDeTarjeta(cuerpo, () => abrirNota(id)));
  li.dataset.id = id;
  return li;
}

$('#nueva-nota').onclick = () => abrirNota();

const dNota = $('#d-nota');
const fNota = $('#f-nota');
const ESPERA_NOTA = 4000; // Lo que se tarda en guardar desde que se deja de escribir.
const campoDeNota = fNota.elements.texto;
const casillas = crearCasillas($('#casillas'), $('#f-casilla'), () => cambiarNota(true));
fNota.before(crearCerrada(() => nota.id));

/**
 * La que está en la ventana: { id, antes, foto, fotoNueva, vistaPrevia, cerrada, alAbrir, deOtro }. `antes` es como la
 * da el almacén, o nada si aún no se ha guardado: hasta que se cierre, por si se le quiere poner contraseña.
 */
let nota = null;
let relojNota;
let componiendo = false; // El teclado está a mitad de una palabra: si se toca el campo, la repite.

const enPlano = ({ titulo, texto, foto, fijada, partes }) => limpiar({ cuerpo: true, titulo, nota: texto, foto, fijada, ...camposDePartes(partes) });
const enVentana = () => ({ titulo: fNota.elements.titulo.value.trim(), texto: campoDeNota.value.trimEnd(), foto: nota.foto, fijada: fNota.elements.fijada.checked, partes: casillas.partes });
const estaVacia = ({ titulo, texto, foto, partes }) => !titulo && !texto.trim() && !foto && !nota.fotoNueva && !partes.length;

function abrirNota(id) {
  const antes = id && almacen.leerNota(id);
  if (id && !antes) return; // La acaba de eliminar otra persona.
  nota = { id: id ?? almacen.nuevoId(), antes, foto: antes?.foto, alAbrir: antes };
  casillas.vaciarCampo();
  ponerEnVentana(antes ?? { titulo: '', texto: '', fijada: false, partes: [] });
  if (!dNota.open) abrir(dNota);
  dNota.scrollTop = 0;
  crecer();
  if (nota.cerrada) $('.cerrada input', dNota).focus();
  else if (!id) campoDeNota.focus();
}

function ponerEnVentana({ titulo, texto, fijada, partes, cerrada = false }) {
  const { titulo: campoTitulo, fijada: campoFijada, aqui: campoDeAqui } = fNota.elements;
  nota.cerrada = cerrada;
  $('#t-nota').textContent = cerrada ? titulo || 'Nota' : nota.antes ? 'Nota' : 'Nueva nota';
  $('.cerrada', dNota).hidden = !cerrada;
  fNota.hidden = cerrada;
  if (cerrada) pintarCerrada($('.cerrada', dNota), almacen.buscarLista(nota.id));
  if (campoTitulo.value.trim() !== titulo) campoTitulo.value = titulo;
  if (campoDeNota.value.trimEnd() !== texto) escribirEnNota(texto);
  campoFijada.checked = fijada;
  campoDeAqui.checked = esDeAqui(nota.id);
  if (JSON.stringify(casillas.partes) !== JSON.stringify(partes)) casillas.poner(partes);
  $('#borrar-nota').hidden = !nota.antes;
  $('#candado-nota').textContent = nota.antes?.candado ? 'Cerrarla, o cambiar la contraseña' : 'Poner contraseña';
  pintarFotoDeNota();
}

/** Que lo escrito no se quede en la página después de cerrarla: puede tener contraseña. */
function vaciarVentana() {
  fNota.reset();
  casillas.vaciarCampo();
  casillas.poner([]);
  const img = $('#foto-nota');
  img.removeAttribute('src');
  delete img.dataset.foto;
}

/** Sin que se mueva por dónde se va escribiendo. */
function escribirEnNota(texto) {
  const { value: antes, selectionStart: donde } = campoDeNota;
  const enfocado = document.activeElement === campoDeNota;
  const sigue = texto.startsWith(antes.slice(0, donde)) ? donde : Math.max(0, texto.length - (antes.length - donde));
  campoDeNota.value = texto;
  if (enfocado) campoDeNota.setSelectionRange(sigue, sigue);
  crecer();
}

/** El campo es tan alto como lo escrito. Donde se puede, lo hace estilos.css. */
function crecer() {
  if (CSS.supports('field-sizing', 'content')) return;
  const { scrollTop } = dNota;
  campoDeNota.style.height = 'auto';
  campoDeNota.style.height = `${campoDeNota.scrollHeight}px`;
  dNota.scrollTop = scrollTop;
}

/** Lo que llega de otra persona con la nota abierta se junta con lo que se está escribiendo. */
function refrescarNota() {
  const ahora = almacen.leerNota(nota.id);
  const { antes } = nota;
  if (nota.cerrada && ahora?.cerrada) pintarCerrada($('.cerrada', dNota), almacen.buscarLista(nota.id)); // Puede haber algo esperando.
  if (!antes || JSON.stringify(ahora) === JSON.stringify(antes)) return;
  const mio = !nota.cerrada && enPlano(enVentana());
  if (!ahora) { // La ha eliminado otra persona. Si aquí se ha escrito algo más, al guardarlo vuelve.
    if (mio && !mismoRegistro(mio, enPlano(antes))) return;
    nota = null;
    dNota.close();
    vaciarVentana();
    return avisar(`${antes.titulo || 'La nota'}: la ha eliminado otra persona`);
  }
  if (ahora.cerrada || nota.cerrada) {
    const escrito = mio && enVentana();
    nota.cerrada = true;
    // Lo escrito espera a la contraseña nueva. Se guarda después: a mitad de una sincronización saldría sin cifrar.
    if (mio && !mismoRegistro(mio, enPlano(antes))) {
      const { id } = nota;
      queueMicrotask(() => almacen.guardarNota(id, antes, escrito));
    }
    quitarVistaPrevia(nota);
    nota.antes = nota.alAbrir = almacen.leerNota(nota.id);
    nota.foto = nota.antes.foto;
    return ponerEnVentana(nota.antes);
  }
  if (componiendo) return; // Se mirará al terminar la palabra.
  const junto = fusionarCampos(enPlano(antes), mio, enPlano(ahora));
  nota.deOtro ||= !mismoRegistro(junto, mio);
  nota.antes = ahora;
  if (nota.foto !== junto.foto) quitarVistaPrevia(nota);
  nota.foto = junto.foto;
  ponerEnVentana({ titulo: junto.titulo ?? '', texto: junto.nota ?? '', fijada: Boolean(junto.fijada), partes: partesDe(junto) });
}

/** Se guarda sola: al momento lo que es de un toque, y al dejar de escribir el texto. La que es nueva, al cerrarla. */
function cambiarNota(yaMismo) {
  clearTimeout(relojNota);
  if (!nota?.antes) return;
  if (yaMismo) guardarNota();
  else relojNota = setTimeout(() => (componiendo ? cambiarNota() : guardarNota()), ESPERA_NOTA);
}

/** Devuelve si queda guardada. */
function guardarNota() {
  clearTimeout(relojNota);
  if (!nota || nota.cerrada) return true;
  const { id, antes } = nota;
  const campos = enVentana();
  if (estaVacia(campos)) return false;
  if (!antes || !mismoRegistro(enPlano(campos), enPlano(antes))) {
    if (!almacen.guardarNota(id, antes, campos)) {
      avisar('No se ha guardado: otra persona la ha eliminado y le había cambiado la contraseña.');
      return false;
    }
    if (nota?.id === id && !antes) {
      nota.antes = almacen.leerNota(id);
      ponerEnVentana(nota.antes);
    }
  }
  if (nota?.fotoNueva) subirFotoDeNota(nota);
  return true;
}

/** Con la nota ya guardada, para saber si tiene que ir cifrada. */
async function subirFotoDeNota(ficha) {
  const { id, fotoNueva, subiendo } = ficha;
  if (subiendo === fotoNueva) return;
  ficha.subiendo = fotoNueva;
  const foto = estaProtegida(id) ? candado.nuevaFoto(almacen.nuevoId()) : almacen.nuevoId();
  try {
    await fotos.guardar(foto, fotoNueva);
  } catch {
    ficha.subiendo = null;
    return avisar('No queda sitio en este dispositivo para guardar la foto.');
  }
  const ahora = almacen.leerNota(id);
  if (ficha.fotoNueva !== fotoNueva || !ahora || ahora.cerrada) return;
  Object.assign(ficha, { foto, fotoNueva: null });
  almacen.guardarNota(id, ahora, { ...ahora, foto });
}

function pintarFotoDeNota() {
  const { foto, fotoNueva, vistaPrevia } = nota;
  const img = $('#foto-nota');
  const hay = Boolean(foto || fotoNueva);
  $('#quitar-foto-nota').hidden = !hay;
  $('#elegir-foto-nota + span').textContent = hay ? 'Cambiar foto' : 'Elegir foto';
  if (img.dataset.foto === (vistaPrevia ?? foto ?? '')) return; // La que se acaba de poner ya se está viendo.
  img.dataset.foto = vistaPrevia ?? foto ?? '';
  img.hidden = !vistaPrevia;
  if (vistaPrevia) img.src = vistaPrevia;
  else if (foto) fotos.enlace(foto).then((url) => {
    if (!url || img.dataset.foto !== foto) return;
    img.src = url;
    img.hidden = false;
  });
}

async function procesarFotoDeNota(foto) {
  const ficha = nota;
  ficha.procesando = foto;
  const blob = await foto;
  if (!blob || ficha !== nota || ficha.procesando !== foto) return;
  quitarVistaPrevia(ficha);
  Object.assign(ficha, { fotoNueva: blob, vistaPrevia: URL.createObjectURL(blob) });
  pintarFotoDeNota();
  cambiarNota(true);
}

function quitarVistaPrevia(ficha) {
  if (ficha.vistaPrevia) URL.revokeObjectURL(ficha.vistaPrevia);
  ficha.vistaPrevia = undefined;
}

$('#hacer-foto-nota').onchange = $('#elegir-foto-nota').onchange = (e) => procesarFotoDeNota(elegirFoto(e.target));
$('#quitar-foto-nota').onclick = () => {
  quitarVistaPrevia(nota);
  Object.assign(nota, { foto: undefined, fotoNueva: null, procesando: null });
  pintarFotoDeNota();
  cambiarNota(true);
};

fNota.elements.aqui.onchange = async ({ target }) => {
  const ficha = nota;
  const { id, antes } = ficha;
  const aqui = target.checked;
  if (!antes) return (ficha.id = almacen.nuevoIdDeLista(aqui)); // Aún no se ha guardado en ningún sitio.
  if (!confirmarMudanza({ nombre: antes.titulo || 'La nota', candado: antes.candado }, aqui)) return (target.checked = !aqui);
  clearTimeout(relojNota); // Lo que se acaba de escribir se guarda ya en su sitio nuevo.
  target.disabled = true;
  try {
    const destino = await mudar(id, aqui, (nuevo) => {
      if (nota === ficha) Object.assign(ficha, { id: nuevo, subiendo: null });
    });
    if (nota === ficha) {
      ficha.alAbrir = almacen.leerNota(destino);
      guardarNota();
    }
    avisar(aqui ? 'Ahora la nota está solo en este dispositivo' : 'Ahora la nota la ven todos');
  } catch (error) {
    if (nota === ficha) target.checked = !aqui;
    if (error instanceof almacen.ErrorSinSitio) throw error;
    avisar(error.message);
  } finally {
    target.disabled = false;
  }
};

fNota.oninput = ({ target }) => {
  if (target.name === 'aqui') return;
  if (target === campoDeNota) crecer();
  cambiarNota(target.type === 'checkbox');
};
campoDeNota.addEventListener('compositionstart', () => (componiendo = true));
campoDeNota.addEventListener('compositionend', () => {
  componiendo = false;
  if (dNota.open) refrescarNota();
});
fNota.onsubmit = (e) => {
  e.preventDefault();
  if (document.activeElement === fNota.elements.titulo) return campoDeNota.focus();
  dNota.close();
};

// Se cierre como se cierre, queda guardada. Si no cabe en el dispositivo, vuelve a abrirse con lo escrito.
dNota.addEventListener('close', () => {
  if (!nota) return;
  const ficha = nota;
  const { id, alAbrir, deOtro, cerrada } = ficha;
  componiendo = false;
  if (cerrada) {
    nota = null;
    return vaciarVentana();
  }
  try {
    casillas.completar();
    const vacia = estaVacia(enVentana());
    if (vacia && ficha.antes) {
      nota = null;
      avisar('Nota vacía: eliminada', volverAPoner(almacen.borrarLista(id)));
    } else if (!vacia) guardarNota();
  } catch (error) {
    abrir(dNota);
    throw error;
  }
  vaciarVentana();
  if (!nota) return;
  nota = null;
  quitarVistaPrevia(ficha);
  // No hay «Cancelar»: si se ha quitado algo de lo que decía, se puede deshacer. Si ha escrito otro a la vez, no: se perdería lo suyo.
  const ahora = almacen.leerNota(id);
  if (!alAbrir || deOtro || !ahora || ahora.cerrada || !seHaQuitado([comoArticulo(alAbrir)], [comoArticulo(ahora)])) return;
  avisar('Nota guardada', () => almacen.guardarNota(id, almacen.leerNota(id), alAbrir));
});
const comoArticulo = ({ texto, partes }) => ({ nota: texto, ...camposDePartes(partes) });

$('#borrar-nota').onclick = () => {
  if (!guardarNota()) return dNota.close(); // Se ha quedado vacía.
  const { id, antes } = nota;
  nota = null;
  dNota.close();
  vaciarVentana();
  avisar(`${antes.titulo || 'Nota'}: eliminada`, volverAPoner(almacen.borrarLista(id)));
};

$('#candado-nota').onclick = () => {
  casillas.completar();
  const ficha = nota;
  const { titulo, fijada } = enVentana();
  if (ficha.antes && !guardarNota()) return dNota.close();
  nota = null;
  dNota.close();
  if (ficha.antes) {
    vaciarVentana();
    return abrirCandado(ficha.id);
  }
  abrirCandado(null, { nombre: titulo || almacen.NOTA.nombre, sinTitulo: !titulo, apunte: true, futura: true, fijada, aqui: esDeAqui(ficha.id), ficha });
};

/** Era nueva, y lo escrito sigue en la ventana: se guarda ahora que ya tiene contraseña. */
function notaConContrasena(id, ficha) {
  nota = { ...ficha, id, antes: almacen.leerNota(id) };
  guardarNota();
  abrirNota(id);
}

function volverALaNota(ficha) {
  nota = ficha;
  abrir(dNota);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && dNota.open) guardarNota();
});

// --- Ventana de la contraseña ---

const dCandado = $('#d-candado');
const fCandado = $('#f-candado');
let listaDelCandado;
let porCrear = null; // La lista nueva que espera a tener contraseña: { nombre, color, futura, agrupar }, o una nota: { nombre, apunte, …, ficha }.
conVer(fCandado);

/** De la lista `id` o, si es null, de la `nueva` que se va a crear con ella. */
function abrirCandado(id, nueva = null) {
  if (!nueva && !estaAbierta(id)) return;
  const { nombre, candado: tiene } = nueva ?? almacen.buscarLista(id);
  listaDelCandado = id;
  porCrear = nueva;
  fCandado.reset();
  $('.error', fCandado).hidden = true;
  $('#t-candado').textContent = `Contraseña de ${nombre}`;
  $('#ven-los-demas').hidden = nueva ? Boolean(nueva.aqui) : esDeAqui(id);
  $('#ve-quien-lo-use').hidden = !$('#ven-los-demas').hidden;
  $('#lo-que-ven').textContent = (nueva ?? almacen.datos().listas[id])?.apunte ? 'que hay una nota y su título' : 'el nombre de la lista';
  $('#con-candado').hidden = $('h3', fCandado).hidden = !tiene;
  $('#ya-visto').hidden = Boolean(tiene || nueva) || esDeAqui(id) || !sincro.leerEstado().repo || !almacen.articulosDe(id).length;
  $('.principal', fCandado).textContent = tiene ? 'Cambiar contraseña' : nueva && !nueva.apunte ? 'Crear lista' : 'Poner contraseña';
  abrir(dCandado);
  if (!tiene) fCandado.elements.contrasena.focus();
}

fCandado.onsubmit = async (e) => {
  e.preventDefault();
  const { contrasena, repetida } = fCandado.elements;
  const id = listaDelCandado;
  const nueva = porCrear;
  let destino;
  const hecho = await conEspera(fCandado, 'Cifrando…', async () => {
    const pega = candado.pegaDe(contrasena.value);
    if (pega) throw new Error(pega);
    if (contrasena.value.trim() !== repetida.value.trim()) throw new Error('No has escrito lo mismo las dos veces.');
    const nuevo = candado.nuevoCandado();
    const clave = await candado.claveDe(nuevo, contrasena.value);
    if (nueva) {
      if (dCandado.open && porCrear === nueva) destino = almacen.crearConCandado(nueva, nuevo, clave);
      return;
    }
    const cifradas = {};
    while (!destino) { // Si mientras se cifran las fotos llega otra, también.
      if (!estaAbierta(id)) throw new Error('Otra persona acaba de cambiar esta lista.');
      const suyas = estaProtegida(id) ? [] : almacen.articulosDe(id).map((a) => a.foto).filter((foto) => foto && !cifradas[foto]);
      Object.assign(cifradas, await fotos.cifradas(suyas, almacen.nuevoId));
      destino = almacen.ponerCandado(id, nuevo, clave, cifradas);
    }
  });
  if (!hecho || !destino) return;
  porCrear = null;
  fCandado.reset();
  if (dCandado.open) dCandado.close();
  if (nueva?.apunte) notaConContrasena(destino, nueva.ficha);
  else if (nueva) irAAnadir(destino, nueva.futura);
  else if (destino !== id) elegirFutura(destino);
  avisar(`${almacen.buscarLista(destino).nombre}: ya tiene contraseña`);
};

dCandado.addEventListener('close', () => {
  if (porCrear?.apunte) volverALaNota(porCrear.ficha);
  else if (porCrear) avisar(`${porCrear.nombre} no se ha creado: faltaba la contraseña`);
  porCrear = null;
});

$('#candado-lista').onclick = () => {
  dLista.close();
  abrirCandado(listaEditada);
};

$('#quitar-candado').onclick = () => {
  const { nombre } = almacen.buscarLista(listaDelCandado) ?? {};
  if (!nombre || !confirm(`Lo que hay en ${nombre} lo ${esDeAqui(listaDelCandado) ? 'verá quien use este dispositivo' : 'verán todos los que comparten las listas'}. ¿Quitar la contraseña?`)) return;
  dCandado.close();
  almacen.quitarCandado(listaDelCandado);
  avisar(`${nombre}: ya no tiene contraseña`);
};

$('#cerrar-aqui').onclick = async () => {
  const { nombre } = almacen.buscarLista(listaDelCandado);
  const cerrada = await cerrarAqui(listaDelCandado);
  const error = $('.error', fCandado);
  error.textContent = 'Tiene cambios que aún no se han enviado. Prueba cuando haya conexión.';
  error.hidden = cerrada;
  if (!cerrada) return error.scrollIntoView({ block: 'nearest' });
  dCandado.close();
  avisar(`${nombre}: cerrada en este dispositivo`);
};

const archivosDePapelera = () => new Set(almacen.fotosDePapelera().archivos);

/** Devuelve si se ha podido: con cambios sin enviar, no. */
async function cerrarAqui(id) {
  const suyas = await almacen.cerrarLista(id);
  if (!suyas) return false;
  await fotos.cerrar(suyas, archivosDePapelera()).then(limpiarFotos).catch(() => {}); // Alguna suya puede haberse quedado suelta.
  return true;
}

/** Quita de este dispositivo las que ya no usa nada, tampoco la papelera. */
function limpiarFotos() {
  const { local, sueltos } = almacen.leerEstado();
  const { ids, archivos } = almacen.fotosDePapelera();
  const enUso = fotosDe({ articulos: Object.assign({}, local.articulos, ...Object.values(sueltos)) });
  return fotos.limpiarSobrantes(new Set([...enUso, ...ids]), Object.values(local.listas).some((l) => l.cerrada), new Set(archivos));
}

/** Las que están abiertas en este dispositivo, cuando hace rato que no se usa. */
async function cerrarSolas() {
  if (dNota.open && estaProtegida(nota.id)) guardarNota();
  const abiertas = () => [...almacen.listas(), ...almacen.futuras(), ...almacen.notas().map((n) => almacen.buscarLista(n.id))].filter((l) => l.candado && !l.cerrada);
  const cerradas = [];
  for (const { id, nombre } of abiertas()) {
    if (!estaAbierta(id) || (await cerrarAqui(id))) cerradas.push({ id, nombre }); // Si comparten contraseña, se cierran a la vez.
  }
  if (!cerradas.length) return;
  // Lo que se estuviera viendo de ellas, tampoco se queda.
  if (dArticulo.open && cerradas.some(({ id }) => id === editando.original.lista)) dArticulo.close();
  if (dLista.open && cerradas.some(({ id }) => id === listaEditada)) dLista.close();
  if (dRecuperar.open) dRecuperar.close();
  quitarAviso();
  const notas = cerradas.filter(({ id }) => esNota(almacen.datos(), id)).length;
  const cuantas = `${cerradas.length} ${notas === cerradas.length ? 'notas' : notas ? 'listas y notas' : 'listas'}`;
  avisar(cerradas.length === 1 ? `${cerradas[0].nombre} se ha cerrado sola` : `${cuantas} se han cerrado solas`);
}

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
  fModelo.hidden = cuantos === 0 || Boolean(lista.candado);
  $('#no-modelo').hidden = !lista.candado;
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
  const hay = almacen.modeloDe(fModelo.elements.nombre.value, listaDeModelos);
  $('.principal', fModelo).textContent = hay ? 'Cambiar el que hay' : 'Guardar modelo';
}
fModelo.oninput = revisarModelo;

function modelo({ id, nombre, articulos }) {
  const nodo = el('details', { open: modelosAbiertos.has(id), ontoggle: () => (nodo.open ? modelosAbiertos.add(id) : modelosAbiertos.delete(id)) },
    el('summary', null, el('span', { className: 'nombre' }, nombre, soloAqui(id), el('small', null, articulos.length === 1 ? '1 artículo' : `${articulos.length} artículos`)),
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
  const { ids, deshacer } = almacen.usarModelo(id, listaDeModelos);
  dModelos.close();
  if (!ids.length) return avisar(`Todo lo de ${nombre} ya estaba`);
  avisar(ids.length === 1 ? '1 artículo añadido' : `${ids.length} artículos añadidos`, deshacer);
  for (const nuevo of ids) resaltar($(`[data-id="${nuevo}"]`));
}

fModelo.onsubmit = (e) => {
  e.preventDefault();
  const nombre = fModelo.elements.nombre.value.trim();
  if (!nombre) return fModelo.elements.nombre.focus();
  const deshacer = almacen.guardarModelo(nombre, listaDeModelos);
  dModelos.close();
  avisar(`${nombre}: modelo guardado`, deshacer);
};

// --- Menú ---

const FIJOS = ['comida', 'cena']; // Las que se ofrecen siempre; las demás solo salen si tienen algo.

function pintarMenu() {
  const hoy = diaDe();
  const lunes = ui.semana ?? lunesDe(hoy);
  const platos = almacen.platos();
  const deLaSemana = (l) => platos.filter((p) => lunesDe(p.dia) === l);
  $('.semana b').textContent = nombreSemana(lunes, hoy);
  $('.semana small').textContent = fechasSemana(lunes);
  $('#sin-menu').hidden = platos.length > 0;
  $('#repetir-semana').hidden = deLaSemana(lunes).length > 0 || deLaSemana(masDias(lunes, -7)).length === 0 || masDias(lunes, 6) < hoy;
  const hay = deLaSemana(lunes).length > 0;
  ui.moviendo &&= hay;
  $('#vista-menu').classList.toggle('moviendo', ui.moviendo);
  $('#mover-platos').hidden = $('#enviar-menu').hidden = !hay || ui.moviendo;
  // Al mover platos, un desayuno tiene que poder ir a cualquier día.
  const usados = ui.moviendo ? deLaSemana(lunes).map(momentoDe) : [];
  const dias = semanaDe(lunes).map((dia) => {
    const suyos = platos.filter((p) => p.dia === dia);
    const pasado = dia < hoy;
    const momentos = Object.keys(MOMENTOS).filter((m) => suyos.some((p) => momentoDe(p) === m) || (!pasado && (FIJOS.includes(m) || usados.includes(m))));
    return { dia, esHoy: dia === hoy, pasado, platos: suyos, momentos };
  });
  rellenar($('#dias'), dias.filter((d) => !d.pasado || d.platos.length), diaDelMenu); // De los días pasados, solo los que tienen algo.
  $('#semana-vacia').hidden = $('#dias').childElementCount > 0;

  const conIngredientes = platosPorComprar();
  const cuantos = porComprar(conIngredientes).faltan.length;
  $('.pie').hidden = conIngredientes.length === 0 || ui.moviendo;
  $('#pasar').className = `ancho ${cuantos ? 'principal' : 'boton'}`;
  $('#pasar').textContent = !cuantos ? 'Ingredientes ya repasados' : `Pasar ${cuantos === 1 ? '1 ingrediente' : `${cuantos} ingredientes`} a la compra`;
}

function diaDelMenu({ dia, esHoy, pasado, platos, momentos }) {
  const nombre = nombreDia(dia);
  const hueco = (momento) => {
    const suyos = platos.filter((p) => momentoDe(p) === momento);
    return el('div', { className: 'momento', 'data-dia': dia, 'data-momento': momento }, el('h4', null, MOMENTOS[momento]),
      el('div', null, ...suyos.map(plato), !suyos.length && el('button', { type: 'button', className: 'discreto', 'aria-label': `Añadir ${momento} del ${nombre}`,
        onclick: () => abrirPlato({ dia, momento }) }, 'Añadir')));
  };
  const li = el('li', { className: `dia${esHoy ? ' hoy' : ''}${pasado ? ' pasado' : ''}` },
    el('div', { className: 'cabecera' }, el('h3', null, nombre, esHoy && el('small', null, 'Hoy')),
      el('button', { type: 'button', className: 'icono', 'aria-label': `Añadir otro plato al ${nombre}`,
        onclick: () => abrirPlato({ dia, momento: FIJOS.find((m) => !platos.some((p) => momentoDe(p) === m)) ?? 'comida' }) }, '+')),
    ...momentos.map(hueco));
  li.dataset.id = dia;
  return li;
}

function plato(p) {
  const ingredientes = leerIngredientes(p.ingredientes).map((i) => i.texto).join(', ');
  const nodo = el('div', { className: 'plato' },
    el('button', { type: 'button', className: 'abrir', onclick: () => abrirPlato(p) }, p.texto,
      ingredientes && el('small', null, p.personas ? `Para ${p.personas} · ${ingredientes}` : ingredientes)),
    asa(p.texto, (e, donde) => arrastrarPlato(e, donde, p), (e, donde) => moverPlatoConTeclas(e, donde, p)),
    p.nota && el('p', null, ...conEnlaces(p.nota)));
  nodo.dataset.id = p.id;
  return nodo;
}

// --- Mover platos ---

function moverPlatos(si) {
  ui.moviendo = si;
  pintar();
  $(si ? '#vista-menu .listo' : '#mover-platos').focus({ preventScroll: true });
}

function moverPlato({ id, ...antes }, { dia, momento }) {
  const cambios = { ...(dia !== antes.dia && { dia }), ...(momento !== momentoDe(antes) && { momento }) };
  avisar(`${antes.texto}: ${nombreDia(dia)}, ${MOMENTOS[momento].toLowerCase()}`, almacen.ponerPlato(id, cambios, antes));
}

/** Va detrás del dedo, sin salirse de los días, y se marca el momento donde quedaría. */
function arrastrarPlato(e, nodo, plato) {
  const momentos = [...document.querySelectorAll('#dias .momento')];
  const propio = nodo.closest('.momento');
  const { clientX, clientY } = e;
  const alEmpezar = scrollY;
  const [caja, suyo] = [$('#dias'), nodo].map((n) => n.getBoundingClientRect());
  const entre = (minimo, valor, maximo) => Math.max(minimo, Math.min(valor, maximo));
  let destino = propio;
  propio.classList.add('destino');
  seguirDedo(e, nodo, (x, y) => {
    const dx = entre(caja.left - suyo.left, x - clientX, caja.right - suyo.right);
    const dy = entre(caja.top - suyo.top, y - clientY + scrollY - alEmpezar, caja.bottom - suyo.bottom);
    nodo.style.transform = `translate(${dx}px, ${dy}px)`;
    const lejos = (momento) => {
      const r = momento.getBoundingClientRect();
      return Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
    };
    destino.classList.remove('destino');
    destino = momentos.reduce((a, b) => (lejos(b) < lejos(a) ? b : a));
    destino.classList.add('destino');
  }, () => {
    destino.classList.remove('destino');
    if (destino !== propio) return moverPlato(plato, destino.dataset); // Desde donde se ha soltado se desliza a su sitio.
    nodo.animate([{ transform: nodo.style.transform || 'none' }, { transform: 'none' }], { duration: 150, easing: 'ease-out' });
    nodo.style.transform = '';
    pintar();
  });
}

function moverPlatoConTeclas(e, nodo, plato) {
  const paso = { ArrowUp: -1, ArrowDown: 1 }[e.key];
  if (!paso) return;
  e.preventDefault();
  const momentos = [...document.querySelectorAll('#dias .momento')];
  const destino = momentos[momentos.indexOf(nodo.closest('.momento')) + paso];
  if (destino) moverPlato(plato, destino.dataset);
}

$('#mover-platos').onclick = () => moverPlatos(true);
$('#vista-menu .listo').onclick = () => moverPlatos(false);

$('#enviar-menu').onclick = async () => {
  const copiado = await mandar({ text: textoMenu(almacen.platos(), ui.semana ?? lunesDe(diaDe())) });
  if (copiado) avisar('Menú copiado: pégalo donde quieras', () => open('https://web.whatsapp.com/', '_blank', 'noopener'), 'Abrir WhatsApp');
  else if (copiado === false) avisar('No se ha podido copiar');
};

/** Lo de hoy, a la vista en Inicio. */
function pintarHoy() {
  const hoy = diaDe();
  const deHoy = porMomento(almacen.platos().filter((p) => p.dia === hoy));
  $('#hoy').hidden = deHoy.length === 0;
  rellenar($('#hoy > span'), deHoy, ([momento, textos]) => el('span', null, el('small', null, momento), el('b', null, textos)));
}
$('#hoy').onclick = () => ver({ vista: 'menu', lista: null });

function irAHoy() {
  const hoy = $('.dia.hoy');
  if (hoy && hoy.getBoundingClientRect().bottom > innerHeight - 90) hoy.scrollIntoView();
}

function cambiarSemana(semanas) {
  ui.semana = masDias(ui.semana ?? lunesDe(diaDe()), 7 * semanas);
  pintar();
  scrollTo(0, 0);
}

$('#semana-antes').onclick = () => cambiarSemana(-1);
$('#semana-despues').onclick = () => cambiarSemana(1);
$('#repetir-semana').onclick = () => {
  const lunes = ui.semana ?? lunesDe(diaDe());
  avisar('Semana repetida', almacen.repetirSemana(lunes));
};

const dPlato = $('#d-plato');
const fPlato = $('form', dPlato);
let platoEditado;
let puestoSolo = ''; // Los ingredientes que ha puesto la aplicación, por si se elige otro plato.

$('#momentos').append(...Object.entries(MOMENTOS).map(([value, nombre]) =>
  el('label', null, el('input', { type: 'radio', name: 'momento', value }), nombre)));

function abrirPlato(original) {
  platoEditado = original;
  puestoSolo = '';
  $('#t-plato').textContent = original.id ? 'Editar plato' : 'Añadir al menú';
  $('#quitar-plato').hidden = !original.id;
  for (const campo of ['texto', 'ingredientes', 'nota', 'dia']) fPlato.elements[campo].value = original[campo] ?? '';
  fPlato.elements.momento.value = momentoDe(original);
  ponerPersonas(original.personas);
  pintarPlatosConocidos(!original.id);
  abrir(dPlato);
  if (!original.id) fPlato.elements.texto.focus();
}

/** Los de otras veces, para no volver a escribirlos: se elige uno y vienen también sus ingredientes. */
function pintarPlatosConocidos(si = true) {
  const { texto } = fPlato.elements;
  const conocidos = si ? sugerirPlatos(almacen.datos().menu, texto.value) : [];
  $('#platos-conocidos').replaceChildren(...conocidos.map((p) =>
    el('button', { type: 'button', onclick: () => {
      texto.value = p.texto;
      ponerConocido(p);
      pintarPlatosConocidos(false);
    } }, p.texto)));
}

// Para cuántas personas son los ingredientes. Se ajustan siempre a partir de lo último que se escribió: así, al subir y
// volver a bajar quedan como estaban.
let receta = { personas: undefined, ingredientes: '' };
const campoPersonas = $('#cuantas-personas');
const MAS_PERSONAS = 99;

$('#son-para .opciones').append(...[1, 2, 3, 4, 5, 6, 8].map((n) =>
  el('button', { type: 'button', 'aria-label': n === 1 ? '1 persona' : `${n} personas`, onclick: () => {
    ponerPersonas(n);
    $('#para .pasos button:last-child').focus();
  } }, String(n))));

/** Las cantidades que hay escritas son para esas personas. Sin decirlo, se pregunta. */
function ponerPersonas(personas) {
  const ingredientes = fPlato.elements.ingredientes.value;
  receta = { personas, ingredientes };
  campoPersonas.value = personas ?? '';
  $('#personas').hidden = !ingredientes.trim();
  $('#son-para').hidden = Boolean(personas);
  $('#para').hidden = !personas;
  $('#para .ayuda button').textContent = `No eran para ${personas}`;
}

function ajustarA(personas) {
  const { ingredientes } = fPlato.elements;
  const nuevos = ajustar(receta.ingredientes, personas / receta.personas);
  if (ingredientes.value === puestoSolo) puestoSolo = nuevos;
  ingredientes.value = nuevos;
  campoPersonas.value = personas;
}

fPlato.elements.ingredientes.oninput = () => ponerPersonas(Number(campoPersonas.value) || undefined);
campoPersonas.onchange = () => {
  const personas = Math.min(MAS_PERSONAS, Math.round(Number(campoPersonas.value)));
  ajustarA(personas > 0 ? personas : receta.personas);
};
campoPersonas.onkeydown = (e) => {
  if (e.key !== 'Enter') return;
  e.preventDefault(); // Que se vea cómo quedan antes de guardar.
  campoPersonas.onchange();
};
$('#para .pasos').onclick = ({ target }) => {
  const paso = { '−': -1, '+': 1 }[target.textContent];
  if (paso) ajustarA(Math.max(1, Math.min(MAS_PERSONAS, Number(campoPersonas.value) + paso)));
};
$('#para .ayuda button').onclick = () => {
  ajustarA(receta.personas);
  ponerPersonas(undefined);
  $('#son-para button').focus();
};

function ponerConocido({ ingredientes = '', nota = '', personas }) {
  const campos = fPlato.elements;
  if (campos.ingredientes.value !== puestoSolo) return; // Lo que ha escrito la persona no se toca.
  campos.ingredientes.value = puestoSolo = ingredientes;
  ponerPersonas(personas);
  if (!campos.nota.value) campos.nota.value = nota;
}

fPlato.elements.texto.oninput = () => pintarPlatosConocidos();
fPlato.elements.texto.onchange = ({ target }) => {
  const mismo = sugerirPlatos(almacen.datos().menu, target.value, Infinity).find((p) => normal(p.texto) === normal(target.value));
  if (mismo && !platoEditado.id) ponerConocido(mismo);
};

fPlato.onsubmit = (e) => {
  e.preventDefault();
  const { texto, ingredientes, nota, momento, dia } = fPlato.elements;
  if (!texto.value.trim()) return texto.focus();
  const { id, ...original } = platoEditado;
  const campos = {
    texto: texto.value.trim(),
    ingredientes: ingredientes.value.trim() || undefined,
    personas: (ingredientes.value.trim() && Number(campoPersonas.value)) || undefined,
    nota: nota.value.trim() || undefined,
    momento: momento.value,
    dia: dia.value,
  };
  // Solo lo que ha cambiado, para no pisar lo que otra persona haya tocado mientras tanto.
  if (id) for (const clave of Object.keys(campos)) if (campos[clave] === original[clave]) delete campos[clave];
  if (!Object.keys(campos).length) return dPlato.close();
  if (campos.dia) ui.semana = lunesDe(campos.dia); // Que se vea dónde ha quedado.
  almacen.ponerPlato(id, campos, original);
  dPlato.close();
};

$('#quitar-plato').onclick = () => {
  dPlato.close();
  avisar(`${platoEditado.texto}: eliminado`, almacen.quitarPlato(platoEditado.id));
};

// --- Del menú a la compra ---

const dCompra = $('#d-compra');
const fCompra = $('form', dCompra);
const PRIMERA = 'Supermercado'; // La tienda que se crea si aún no hay ninguna.
let destino = localStorage.getItem('compra:destino'); // La última tienda elegida.
const marcados = new Map(); // Lo que la persona ha marcado o desmarcado: clave -> sí o no.

/** Los platos con ingredientes de la semana que se ve, sin contar los días pasados. */
function platosPorComprar() {
  const hoy = diaDe();
  const lunes = ui.semana ?? lunesDe(hoy);
  return almacen.platos().filter((p) => p.ingredientes && p.dia >= hoy && lunesDe(p.dia) === lunes);
}

function abrirCompra() {
  marcados.clear();
  pintarCompra();
  abrir(dCompra);
}

/** Lo que se ve en la ventana, y si va marcado: de entrada, lo que no está ya en ninguna tienda. */
function ingredientesPorPasar() {
  const { faltan, repasados } = porComprar(platosPorComprar());
  const tiendas = tiendasAbiertas();
  const pendientes = tiendas.flatMap((l) => almacen.articulosDe(l.id).filter((a) => !a.hecho).map((a) => ({ ...a, tienda: l.nombre })));
  const mirar = (grupo, repasado) => grupo.map((i) => {
    const ya = pendientes.find((a) => enSingular(a.texto) === i.clave);
    const id = `${repasado} ${i.clave}`;
    return { ...i, id, ya: ya && `Ya está en ${ya.tienda}${ya.cantidad ? `: ${verCantidad(ya.cantidad)}` : ''}`, marcado: marcados.get(id) ?? (!ya && !repasado) };
  });
  return { faltan: mirar(faltan, false), repasados: mirar(repasados, true) };
}

function pintarCompra() {
  const tiendas = tiendasAbiertas();
  const tienda = tiendas.find((l) => l.id === destino) ?? tiendas[0] ?? { id: '', nombre: PRIMERA };
  rellenar($('#destinos-compra'), tiendas.length ? tiendas : [tienda], (l) => el('label', l.color && { 'data-color': l.color },
    el('input', { type: 'radio', name: 'tienda', value: l.id, onchange: () => {
      destino = l.id;
      pintarCompra();
    } }), l.nombre, soloAqui(l.id)));
  // Con una única tienda, elements.tienda es el propio input, no un grupo de botones.
  for (const opcion of fCompra.querySelectorAll('[name="tienda"]')) opcion.checked = opcion.value === tienda.id;

  const { faltan, repasados } = ingredientesPorPasar();
  const sinMarca = (grupo) => grupo.map(({ marcado, ...i }) => i); // Marcar no vuelve a pintar la lista.
  rellenar($('#faltan'), sinMarca(faltan), ingrediente);
  rellenar($('#ya-repasados ul'), sinMarca(repasados), ingrediente);
  const todos = [...faltan, ...repasados];
  for (const casilla of dCompra.querySelectorAll('.elegir input')) casilla.checked = todos.find((i) => i.id === casilla.value).marcado;
  $('#ya-repasados').hidden = repasados.length === 0;
  $('.ayuda', dCompra).hidden = faltan.length === 0;
  const cuantos = todos.filter((i) => i.marcado).length;
  const boton = $('.principal', fCompra);
  boton.textContent = cuantos ? `Añadir ${cuantos} a ${tienda.nombre}` : faltan.length ? 'Ya lo tengo todo' : 'Añadir';
  boton.disabled = !cuantos && !faltan.length;
}

function ingrediente({ id, texto, cantidad, platos, ya }) {
  return el('li', null, el('label', null,
    el('input', { type: 'checkbox', value: id, onchange: ({ target }) => {
      marcados.set(id, target.checked);
      pintarCompra();
    } }),
    el('span', null, texto, el('small', null, ya ?? platos.join(', '))),
    cantidad && el('b', null, verCantidad(cantidad))));
}

fCompra.onsubmit = (e) => {
  e.preventDefault();
  const { faltan, repasados } = ingredientesPorPasar();
  const elegidos = [...faltan, ...repasados].filter((i) => i.marcado);
  const platos = platosPorComprar().map((p) => p.id);
  const tienda = fCompra.elements.tienda.value || (elegidos.length ? almacen.crearLista(PRIMERA) : '');
  const deshacer = almacen.pasarALaCompra(tienda, elegidos, platos);
  dCompra.close();
  localStorage.setItem('compra:destino', (destino = tienda));
  const cuantos = elegidos.length === 1 ? '1 artículo añadido' : `${elegidos.length} artículos añadidos`;
  avisar(elegidos.length ? `${cuantos} a ${almacen.buscarLista(tienda).nombre}` : 'Ingredientes repasados', deshacer);
};

$('#pasar').onclick = abrirCompra;

// --- Compartir ---

const dCompartir = $('#d-compartir');
let invitacionHecha = null; // La que se está enseñando: { codigo, enlace }.
const fConectar = $('#f-conectar');

/** Lo que no se ha podido enviar porque a su lista le han cambiado la contraseña. */
function sinEnviar() {
  const nombres = almacen.retenidos().map(({ nombre }) => `«${nombre}»`);
  return nombres.length ? `, menos lo que has cambiado en ${nombres.join(' y ')}: se enviará al abrirla con su contraseña nueva` : '';
}

/** «Faltan 3 cambios por enviar». */
const faltaEnviar = (cuantos) => (cuantos === 1 ? 'Falta 1 cambio por enviar' : `Faltan ${cuantos} cambios por enviar`);

function pintarEstado() {
  const { tipo, repo, hora, mensaje, espera, revisarLlave } = sincro.leerEstado();
  const cuantos = almacen.porEnviar();
  const boton = $('#estado');
  boton.hidden = !['error', 'sin-conexion'].includes(tipo);
  $('#compartir').hidden = !boton.hidden; // Los dos abren la misma ventana.
  $('span', boton).textContent = (espera ? 'En espera' : tipo === 'error' ? 'No se comparte' : 'Sin conexión') + (cuantos ? ` · ${cuantos}` : '');
  boton.classList.toggle('error', tipo === 'error' && !espera);
  // Si todo va bien basta una marca, o cuántos cambios se están enviando.
  const envio = $('#envio');
  envio.hidden = !cuantos && tipo !== 'al-dia';
  envio.textContent = cuantos || '✓';
  envio.classList.toggle('faltan', cuantos > 0);
  if (tipo === 'local') envio.hidden = true;
  $('#compartir').setAttribute('aria-label', envio.hidden ? 'Compartir' : `Compartir. ${cuantos ? faltaEnviar(cuantos) : 'Todo enviado'}`);
  $('#sin-enviar').hidden = !cuantos || tipo === 'local';
  $('#sin-enviar').textContent = `${faltaEnviar(cuantos)}${tipo === 'sin-conexion' ? ' cuando haya conexión' : ''}.`;
  pintarQuien();

  $('#error-sincro').hidden = tipo !== 'error';
  $('#error-sincro').textContent = mensaje ?? '';
  $('#conectada').hidden = tipo === 'local';
  $('#invitar').hidden = Boolean(revisarLlave || invitacionHecha);
  $('#invitacion').hidden = Boolean(revisarLlave || !invitacionHecha);
  $('#sin-conectar').hidden = tipo !== 'local' && !revisarLlave;
  $('#resumen-conexion').textContent = {
    pendiente: `Conectando con ${repo}…`,
    'al-dia': `Guardada en ${repo}. ${cuantos ? 'Mirado' : 'Todo enviado y al día'} a las ${new Date(hora).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}${sinEnviar()}.`,
    'sin-conexion': `Sin conexión con ${repo}. Puedes seguir usando la lista: los cambios se enviarán solos.`,
    error: `Conectada a ${repo}.`,
  }[tipo] ?? '';
}

/** Al compartir la lista, se pregunta una vez cómo se llama quien usa este dispositivo. Luego está en Ajustes. */
const fQuien = $('#quien');
const pintarQuien = () => (fQuien.hidden = sincro.leerEstado().tipo === 'local' || ajustes.leer().nombre !== null);

function ponerNombre(nombre) {
  ajustes.cambiar({ nombre });
  pintarQuien();
}

fQuien.onsubmit = (e) => {
  e.preventDefault();
  const nombre = fQuien.elements.nombre.value.trim();
  if (!nombre) return fQuien.elements.nombre.focus();
  ponerNombre(nombre);
  avisar(`Hola, ${nombre}. Puedes cambiarlo en Ajustes`);
};
$('.icono', fQuien).onclick = () => ponerNombre('');

function abrirCompartir(abierto) {
  const { repo, revisarLlave } = sincro.leerEstado();
  $('#con-invitacion').open = abierto === 'invitacion';
  $('#con-repositorio').open = Boolean(revisarLlave);
  invitacionHecha = null;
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
    const confirmado = await sincro.conectar(datos, (repo) =>
      (formulario === fConectar && !almacen.leerEstado().repo) ||
      confirm(`Se añadirán tus listas locales, fotos, sugerencias y menú a ${repo}${Object.keys(almacen.datos().listas).some(esDeAqui) ? ', salvo lo que es solo de este dispositivo' : ''}. Quienes compartan ese repositorio podrán verlos y cambiarlos. ¿Quieres continuar?`));
    if (!confirmado) return false;
    const { tipo, mensaje } = sincro.leerEstado();
    if (tipo === 'error') throw new Error(mensaje);
    if (tipo === 'sin-conexion') throw new Error('Conexión guardada. La lista se sincronizará cuando vuelva la red.');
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
  const leida = sincro.leerInvitacion(e.target.elements.enlace.value);
  if (!leida) {
    $('#error-sincro').textContent = 'Ese enlace no es una invitación. Cópialo entero, desde https hasta el final.';
    $('#error-sincro').hidden = false;
    return;
  }
  if (leida.sello) {
    e.target.reset();
    dCompartir.close();
    return abrirUnirse(leida);
  }
  if (await conectar(e.target, $('#error-sincro'), leida)) {
    e.target.reset();
    dCompartir.close();
    avisar('Ya compartís la lista');
  }
};

/** Con el «Compartir» del móvil y, donde no lo hay, copiándolo: solo entonces devuelve si se ha podido. */
async function mandar(datos) {
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try {
      return await navigator.share(datos);
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  return navigator.clipboard.writeText(datos.url ?? datos.text).then(() => true, () => false);
}

/** Lo dice un momento en el propio botón. */
function decirEn(boton, texto) {
  const { textContent: antes } = boton;
  boton.textContent = texto;
  boton.disabled = true;
  setTimeout(() => Object.assign(boton, { textContent: antes, disabled: false }), 2000);
}

$('#invitar').onclick = async ({ target: boton }) => {
  boton.disabled = true;
  try {
    invitacionHecha = await sincro.invitar();
    $('.codigo b').textContent = invitacionHecha.codigo;
  } catch (e) {
    $('#error-sincro').textContent = `No se ha podido preparar la invitación. ${e.message}`;
    $('#error-sincro').hidden = false;
    return;
  } finally {
    boton.disabled = false;
  }
  pintarEstado();
  $('#mandar-enlace').focus();
};

$('#mandar-enlace').onclick = async ({ target }) => {
  const copiado = await mandar({ title: 'Lista de la compra', text: 'Únete a la lista de la compra. Te pedirá un código, que te doy aparte:', url: invitacionHecha.enlace });
  if (copiado !== undefined) decirEn(target, copiado ? 'Enlace copiado' : 'No se ha podido copiar');
};

$('#copiar-codigo').onclick = async ({ target }) => {
  const copiado = await navigator.clipboard.writeText(invitacionHecha.codigo).then(() => true, () => false);
  decirEn(target, copiado ? 'Copiado' : 'No se puede');
};

$('#desconectar').onclick = () => {
  sincro.desconectar();
  dCompartir.close();
  avisar('Este dispositivo ya no comparte la lista');
};

// --- Invitación recibida por enlace ---

const dUnirse = $('#d-unirse');
const fUnirse = $('form', dUnirse);
let invitacion; // { sello } hasta que se escribe su código, y después { repo, llave }.

function mirarInvitacion() {
  if (!location.hash.startsWith('#unir=')) return;
  const leida = sincro.leerInvitacion(location.hash);
  history.replaceState(history.state ?? { ...ui }, '', location.pathname); // No se queda en el historial.
  if (!leida) return avisar('La invitación está incompleta. Pide que te la envíen otra vez.');
  abrirUnirse(leida);
}

function abrirUnirse(leida) {
  invitacion = leida;
  fUnirse.reset();
  pintarUnirse();
  if (!dUnirse.open) abrir(dUnirse);
}

/** Si va a sustituir a otra lista, se avisa antes. */
const sustituye = () => {
  const { repo } = sincro.leerEstado();
  return Boolean(repo) && repo !== invitacion.repo;
};

function pintarUnirse() {
  const { sello, repo } = invitacion;
  $('#texto-unirse').textContent =
    sello ? 'Escribe el código que te ha dado quien te invita. Si no lo tienes, pídeselo.'
    : sustituye() ? `Se guarda en ${repo}. En este dispositivo sustituirá a la que tienes ahora (${sincro.leerEstado().repo}).`
    : `Se guarda en ${repo}. Los cambios que hagas los verá quien la comparte contigo.`;
  $('#pide-codigo').hidden = fUnirse.elements.codigo.disabled = !sello;
  $('.error', dUnirse).hidden = true;
}

fUnirse.onsubmit = async (e) => {
  e.preventDefault();
  const { sello } = invitacion;
  if (sello) {
    const { codigo } = fUnirse.elements;
    let abierta;
    const vale = await conEspera(fUnirse, 'Comprobando…', async () => (abierta = await sincro.abrirInvitacion(sello, codigo.value)));
    if (!dUnirse.open || invitacion.sello !== sello) return;
    if (!vale) return codigo.select();
    invitacion = abierta;
    pintarUnirse();
    if (sustituye()) return;
  }
  if (await conectar(e.target, $('.error', dUnirse), invitacion)) {
    dUnirse.close();
    avisar('Ya compartís la lista');
  }
};

// --- Producto enviado desde otra aplicación, con su «Compartir» ---
// Android se lo manda a sw.js, como dice manifest.webmanifest, y de ahí llega en la dirección. Hasta que el
// móvil se entera de una versión nueva, aún puede venir directamente, sin foto.

async function mirarCompartido() {
  const { fotos: cuantas = 0, ...datos } = Object.fromEntries(new URLSearchParams(location.search));
  const { texto, nota } = leerCompartido(datos);
  if (!texto && !nota && !cuantas) return;
  history.replaceState(history.state, '', location.pathname);
  ver({ vista: 'futuras', lista: null });
  abrirArticulo({ lista: futuraAbierta().id, texto, nota });
  if (!cuantas) return;
  await procesarFoto(fotos.recogerCompartida().catch(() => null).then(reducirFoto));
  if (!dArticulo.open || !editando.fotoNueva) return;
  if (cuantas > 1) avisar('De varias fotos solo llega la primera');
}

// --- Ajustes ---

const dAjustes = $('#d-ajustes');
const fAjustes = $('#f-ajustes');

/** Lo que devuelve termina cuando se sabe lo que ocupa. */
function abrirAjustes() {
  const { tema, letra, pantalla, nombre, recordar, cierre: cuanto } = ajustes.leer();
  const campos = fAjustes.elements;
  campos.nombre.value = nombre ?? '';
  campos.tema.value = tema;
  campos.letra.value = letra;
  campos.pantalla.checked = pantalla;
  campos.recordar.value = recordar;
  campos.cierre.value = cuanto;
  pintarUltimaCopia();
  for (const plegable of dAjustes.querySelectorAll('details')) plegable.open = false;
  decirDeCopia('');
  const espacioDicho = pintarEspacio();
  pintarColores();
  pintarOlvidar();
  abrir(dAjustes);
  return espacioDicho;
}

fAjustes.onchange = ({ target }) => {
  if (target.closest('.colores') || target.name === 'nombre') return; // Cada paleta y el nombre se ocupan de lo suyo.
  ajustes.cambiar({ [target.name]: target.type === 'checkbox' ? target.checked : target.value });
  revisarPantalla();
  pintarRecordatorio();
  cierre.apuntarUso(); // El tiempo cuenta desde ahora.
  if (target.name === 'letra') target.closest('fieldset').scrollIntoView({ block: 'nearest' }); // Al crecer todo, se iría de la vista.
};
// Los de la copia están fuera del formulario, aunque son suyos.
$('#copias fieldset').onchange = (e) => fAjustes.onchange(e);
{
  // GitHub pone a todos los archivos la fecha en la que se publicaron. Si no la dice, aquí sale la de ahora: no vale.
  const publicada = new Date(document.lastModified);
  $('#version').hidden = !(performance.timeOrigin - publicada > 5000);
  $('#version').textContent = `Versión del ${publicada.toLocaleString('es', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`;
}
fAjustes.elements.nombre.oninput = ({ target }) => ponerNombre(target.value.trim());
fAjustes.onsubmit = (e) => {
  e.preventDefault();
  document.activeElement.blur(); // Que se cierre el teclado.
};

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

/** Lo que recomienda GitHub como mucho para un repositorio, y en una sola carpeta. */
const MAXIMO = { kb: 10 * 1024 ** 2, fotos: 3000 };
const seLlena = ({ kb, fotos: cuantas }) => kb > MAXIMO.kb * 0.8 || cuantas > MAXIMO.fotos * 0.8;

const miles = (n) => n.toLocaleString('es', { useGrouping: 'always' });

function enMegas(kb) {
  if (kb < 1024) return 'menos de 1 MB';
  const [cuanto, unidad] = kb < 1000 * 1024 ? [Math.round(kb / 1024), 'MB'] : [Math.round(kb / 1024 ** 2 * 10) / 10, 'GB'];
  return `${cuanto.toLocaleString('es')} ${unidad}`;
}

async function pintarEspacio() {
  const texto = $('#espacio .ayuda');
  const { repo } = sincro.leerEstado();
  $('#espacio').hidden = $('#de-github').hidden = !repo;
  if (!repo) return;
  texto.textContent = 'Mirándolo…';
  try {
    const hay = await sincro.espacio();
    const cuantas = hay.fotos === 1 ? '1 foto' : `${miles(hay.fotos)} fotos`;
    texto.textContent = `Ocupa ${enMegas(hay.kb)}, con ${cuantas}. GitHub recomienda no pasar de ${enMegas(MAXIMO.kb)} ni de ${miles(MAXIMO.fotos)} fotos: ${
      seLlena(hay) ? 'queda poco. Guarda una copia, conecta la aplicación a un repositorio nuevo y recupérala allí.' : 'queda sitio de sobra.'}`;
  } catch (e) {
    texto.textContent = `Ahora no se puede mirar. ${e.message}`;
  }
}

/** Una vez por semana se mira solo, por si se acerca al límite. */
async function vigilarEspacio() {
  const CLAVE = 'compra:espacio';
  const SEMANA = 7 * 24 * 60 * 60_000;
  if (sincro.leerEstado().tipo !== 'al-dia' || Date.now() - Number(localStorage.getItem(CLAVE)) < SEMANA) return;
  localStorage.setItem(CLAVE, Date.now());
  const hay = await sincro.espacio().catch(() => null);
  if (hay && seLlena(hay)) {
    avisar('Queda poco sitio en GitHub', async () => {
      await irAAjustes('#espacio');
      $('#espacio').scrollIntoView(); // Al llegar el dato, el texto ha crecido.
    }, 'Ver');
  }
}

function irAAjustes(donde) {
  const espacioDicho = abrirAjustes();
  $(donde).scrollIntoView();
  return espacioDicho;
}

// --- Ayuda ---

const dAyuda = $('#d-ayuda');
for (const hueco of dAyuda.querySelectorAll('[data-dibujo]')) {
  const { dibujo: cual } = hueco.dataset;
  const suyo = !cual.startsWith('#') ? $(`${cual} svg`, $('#plantilla-lista').content) : !$(cual).content && $('svg', $(cual));
  hueco.append(suyo ? suyo.cloneNode(true) : dibujo(cual));
}

/** Se abre por lo de la pantalla en la que se está. */
function abrirAyuda() {
  if (dAjustes.open) dAjustes.close();
  const de = enInicio() ? null : ui.vista;
  for (const tema of dAyuda.querySelectorAll('details')) tema.open = tema.dataset.de === de;
  abrir(dAyuda);
  dAyuda.scrollTop = 0;
  $('details[open]', dAyuda)?.scrollIntoView({ block: 'nearest' });
}

for (const boton of document.querySelectorAll('.pedir-ayuda')) boton.onclick = abrirAyuda;

const DE_LA_AYUDA = {
  futuras: () => ver({ vista: 'futuras', lista: null }),
  menu: () => ver({ vista: 'menu', lista: null }),
  notas: () => ver({ vista: 'notas', lista: null }),
  compartir: () => abrirCompartir(),
  copias: () => irAAjustes('#copias'),
  papelera: () => abrirPapelera(),
  buscar: () => abrirBuscar(),
  cierre: () => irAAjustes('#cierre-solo'),
  recordar: () => irAAjustes('#copias fieldset'),
  candado: () => {
    abrirLista(null, ui.vista === 'futuras');
    campoCandado.checked = true;
  },
  aqui: () => {
    abrirLista(null, ui.vista === 'futuras');
    campoAqui.checked = true;
    decirQuienVe();
  },
};
for (const boton of dAyuda.querySelectorAll('[data-ir]')) {
  boton.onclick = () => {
    dAyuda.close();
    DE_LA_AYUDA[boton.dataset.ir]();
  };
}

// --- Buscar ---

const dBuscar = $('#d-buscar');
const { texto: campoBuscar } = $('form', dBuscar).elements;

function abrirBuscar() {
  campoBuscar.value = '';
  pintarBuscar();
  abrir(dBuscar);
  campoBuscar.focus();
}

function pintarBuscar() {
  const notas = almacen.notas();
  const todas = [...almacen.listas(), ...almacen.futuras()];
  const escrito = campoBuscar.value.trim();
  const hallado = buscar([
    ...todas.filter((l) => !l.cerrada).map((l) => ({ ...l, articulos: almacen.articulosDe(l.id) })),
    { id: 'notas', nombre: 'Notas', articulos: notas.filter((n) => !n.cerrada).map((n) => ({ ...comoArticulo(n), id: n.id, texto: tituloDeNota(n.lista, comoArticulo(n)) })) },
  ], escrito);
  const cerradas = [...todas, ...notas.map((n) => ({ ...n.lista, cerrada: n.cerrada }))].filter((l) => l.cerrada).map((l) => (l.sinTitulo ? 'una nota' : l.nombre));
  const cuantos = hallado.reduce((suma, { articulos }) => suma + articulos.length, 0);
  $('[role=status]', dBuscar).textContent = !escrito ? '' : !cuantos ? 'No está en ninguna lista ni nota.' : cuantos === 1 ? '1 resultado' : `${cuantos} resultados`;
  $('#sin-mirar').hidden = !escrito || !cerradas.length;
  $('#sin-mirar').textContent = `No se ha mirado en ${cerradas.join(', ')}: hay que abrir${cerradas.length === 1 ? 'la' : 'las'} antes con su contraseña.`;
  rellenar($('#hallado'), hallado.map(({ lista: { id, nombre, color, futura }, articulos }) => ({ id, nombre, color, futura, articulos })), ({ id, nombre, color, futura, articulos }) =>
    el('section', color && { 'data-color': color },
      el('h3', null, el('span', { className: color ? 'punto' : 'punto vacio' }), futura ? `${nombre} (Futuras)` : nombre, soloAqui(id)),
      el('ul', null, ...articulos.map((a) => el('li', null,
        el('button', { type: 'button', onclick: () => irA(id, a.id) },
          el('span', null, a.texto, a.hecho && el('small', null, 'Comprado')), a.cantidad && el('b', null, verCantidad(a.cantidad))))))));
}

campoBuscar.oninput = pintarBuscar;
$('form', dBuscar).onsubmit = (e) => {
  e.preventDefault();
  campoBuscar.blur(); // Que se cierre el teclado y se vea lo que hay.
};
$('#buscar').onclick = abrirBuscar;

/** Entra en la lista y enseña dónde está ese artículo. */
function irA(lista, id) {
  dBuscar.close();
  if (lista === 'notas') {
    ver({ vista: 'notas', lista: null });
    return abrirNota(id);
  }
  entrar(lista);
  const nodo = [...document.querySelectorAll(`[data-id="${id}"]`)].find((n) => n.getClientRects().length);
  nodo?.scrollIntoView({ block: 'center' });
  resaltar(nodo);
}

// --- Papelera ---

const dPapelera = $('#d-papelera');

function abrirPapelera() {
  if (dAjustes.open) dAjustes.close();
  abrir(dPapelera);
  pintarPapelera();
}

const relativo = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });
const haceCuanto = (momento) => relativo.format(-Math.round((new Date(`${diaDe()}T00:00Z`) - new Date(`${diaDe(new Date(momento))}T00:00Z`)) / 86_400_000), 'day');

function pintarPapelera() {
  const { entradas, cerradas } = almacen.papelera();
  $('.enlaces .ver-papelera').hidden = !entradas.length && !cerradas.length;
  if (!dPapelera.open) return;
  const { listas } = almacen.datos();
  const filas = entradas.map((e) => {
    const { tipo, id, registro, lista, en, articulos } = e;
    const cuantos = Object.keys(articulos ?? {}).length;
    const de = lista === FUTURAS ? 'Varios' : (listas[lista] ?? en)?.nombre ?? 'Una lista que ya no está';
    const detalle = tipo === 'plato' ? `Menú, ${nombreDia(registro.dia)}`
      : tipo === 'articulo' ? de
      : registro.apunte ? (registro.cerrada ? 'Nota con contraseña' : 'Nota')
      : registro.cerrada ? 'Lista con contraseña' : `Lista entera, ${cuantos === 1 ? '1 cosa' : cuantos ? `${cuantos} cosas` : 'vacía'}`;
    return { tipo, id, nombre: nombreEnPapelera(e), cantidad: registro.cantidad, detalle: `${detalle} · ${haceCuanto(e.cuando)}` };
  });
  $('.nada', dPapelera).hidden = filas.length > 0 || cerradas.length > 0;
  $('#vaciar-papelera').hidden = !filas.length && !cerradas.length;
  $('#papelera-cerradas').hidden = !cerradas.length;
  $('#papelera-cerradas').textContent = cerradas.map(({ nombre, cuantos }) => `Hay ${cuantos === 1 ? '1 cosa' : `${cuantos} cosas`} de ${nombre}. Para verlo, abre antes la lista con su contraseña.`).join(' ');
  rellenar($('ul', dPapelera), filas, ({ tipo, id, nombre, cantidad, detalle }) =>
    el('li', null,
      el('span', null, nombre, cantidad && el('b', null, ` ${verCantidad(cantidad)}`), el('small', null, detalle)),
      el('button', { type: 'button', className: 'boton', 'aria-label': `Recuperar ${nombre}`, onclick: (ev) => sacar(tipo, id, ev.target) }, 'Recuperar')));
}

const nombreEnPapelera = ({ tipo, registro, articulos = {} }) =>
  (tipo !== 'lista' ? registro.texto : registro.apunte ? tituloDeNota(registro, Object.values(articulos).find((a) => a.cuerpo)) : registro.nombre);

async function sacar(tipo, id, boton) {
  const buscada = () => almacen.papelera().entradas.find((e) => e.tipo === tipo && e.id === id);
  const entrada = buscada();
  if (!entrada) return;
  boton.disabled = true;
  const preparada = { ...entrada };
  try {
    if (tipo === 'articulo') preparada.registro = await conSuFoto(entrada.registro, entrada.lista);
    if (tipo === 'lista') preparada.articulos = Object.fromEntries(await Promise.all(Object.entries(entrada.articulos ?? {}).map(async ([a, r]) => [a, await conSuFoto(r, id)])));
  } catch {
    boton.disabled = false;
    return avisar('No queda sitio en este dispositivo para las fotos.');
  }
  if (!buscada()) return; // Entretanto ha vuelto, o se ha cerrado su lista.
  const deshacer = almacen.sacarDePapelera(preparada);
  const nombre = nombreEnPapelera(entrada);
  avisar(entrada.registro.cerrada ? `${nombre}: recuperada. Se abre con la contraseña que tenía` : `${nombre}: vuelve a estar`, deshacer);
  if (conTeclado) ($('ul button', dPapelera) ?? $('.cerrar', dPapelera)).focus();
}

/** De GitHub se habrá borrado ya: se vuelve a subir desde aquí. Si no está en el dispositivo, vuelve sin foto. */
async function conSuFoto({ foto, ...registro }, lista) {
  const blob = foto && (await fotos.obtener(foto));
  if (!blob) return registro;
  const suya = estaProtegida(lista) && !candado.partirFoto(foto).clave ? candado.nuevaFoto(almacen.nuevoId()) : foto;
  await fotos.guardar(suya, blob);
  return { ...registro, foto: suya };
}

$('#vaciar-papelera').onclick = () => {
  if (!confirm('Lo que hay en la papelera de este dispositivo ya no se podrá recuperar desde aquí. ¿Vaciarla?')) return;
  almacen.vaciarPapelera();
  $('.cerrar', dPapelera).focus();
};
for (const boton of document.querySelectorAll('.ver-papelera')) boton.onclick = abrirPapelera;

/**
 * Deja lista la papelera después de cada cambio: cifra lo que no puede quedar a la vista y guarda aquí las fotos de lo
 * que se acaba de borrar, que de GitHub desaparecen en un minuto.
 */
const fotosMiradas = new Set();
async function cuidarPapelera() {
  const suyas = await almacen.sellarPapelera();
  if (suyas.length) await fotos.cerrar(suyas, archivosDePapelera());
  for (const id of almacen.fotosDePapelera().ids) {
    if (fotosMiradas.has(id)) continue;
    fotosMiradas.add(id);
    await fotos.obtener(id);
  }
}

// --- Copias de seguridad ---

const CLAVE_COPIA = 'compra:copia'; // { guardada, aplazada }: cuándo se guardó la última y cuándo se dijo «ahora no».
const APLAZA = 7; // Días.

function leerUltimaCopia() {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_COPIA)) ?? {};
  } catch {
    return {};
  }
}

function apuntarCopia(cambios) {
  localStorage.setItem(CLAVE_COPIA, JSON.stringify({ ...leerUltimaCopia(), ...cambios }));
  pintarRecordatorio();
  pintarUltimaCopia();
}

function pintarUltimaCopia() {
  const { guardada } = leerUltimaCopia();
  $('#ultima-copia').hidden = !guardada;
  $('#ultima-copia').textContent = `La última la guardaste aquí ${haceCuanto(guardada ?? 0)}.`;
}

/** Solo lo ve quien lo ha pedido en Ajustes, cuando ya toca. */
function pintarRecordatorio() {
  const cada = Number(ajustes.leer().recordar);
  const { guardada = 0, aplazada = 0 } = leerUltimaCopia();
  const hace = (momento) => (Date.now() - momento) / 86_400_000;
  const toca = cada > 0 && hace(guardada) >= cada && hace(aplazada) >= Math.min(APLAZA, cada);
  $('#recordatorio').hidden = !toca || iguales(almacen.datos(), vacio());
  $('#recordatorio small').textContent = guardada ? `La última la guardaste ${haceCuanto(guardada)}.` : 'Aún no has guardado ninguna en este dispositivo.';
}

$('#recordatorio .icono').onclick = () => {
  apuntarCopia({ aplazada: Date.now() });
  avisar('Te lo recordaré dentro de una semana');
};
$('#recordatorio .principal').onclick = ({ target }) => guardarCopia(target);

const dRecuperar = $('#d-recuperar');
const errorCopia = $('#copias .error');
const fRecuperar = $('form', dRecuperar);
let copia; // De dónde se recupera: { datos, foto(archivo), archivos(), grupos }.

function decirDeCopia(texto) {
  if (texto && !dAjustes.open) return avisar(texto);
  errorCopia.textContent = texto;
  errorCopia.hidden = !texto;
  if (texto) errorCopia.scrollIntoView({ block: 'nearest' });
}

$('#guardar-copia').onclick = ({ target }) => guardarCopia(target);

/** Desde Ajustes o desde el recordatorio. */
async function guardarCopia(boton) {
  boton.disabled = true;
  decirDeCopia('');
  try {
    const { local, claves } = almacen.leerEstado();
    const ids = [...fotosDe(local)];
    const contenido = {};
    for (const [i, id] of ids.entries()) {
      boton.textContent = `Preparando ${i + 1} de ${ids.length}…`;
      const { archivo, clave } = candado.partirFoto(id);
      const blob = await fotos.obtener(id);
      if (blob) contenido[archivo] = await fotos.enBase64(clave ? await candado.cifrarFoto(blob, clave) : blob);
    }
    const faltan = ids.length - Object.keys(contenido).length;
    const faltanCerradas = await fotosDeCerradas(local, contenido, (cuantas) => (boton.textContent = `Preparando ${cuantas}…`));
    const url = URL.createObjectURL(new Blob(escribirCopia(await candado.cerrar(local, claves), contenido), { type: 'application/json' }));
    el('a', { href: url, download: `lista-compra-${diaDe()}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    boton.textContent = 'Copia guardada';
    apuntarCopia({ guardada: Date.now() });
    if (!dAjustes.open) avisar('Copia guardada');
    const pegas = [
      faltan && `${faltan === 1 ? 'falta una foto que no se ha podido' : `faltan ${faltan} fotos que no se han podido`} descargar`,
      faltanCerradas && 'pueden faltar fotos de las listas con contraseña que tienes cerradas',
    ].filter(Boolean);
    if (pegas.length) decirDeCopia(`En la copia ${pegas.join(' y ')}. Haz otra cuando haya conexión.`);
  } catch (e) {
    boton.textContent = 'Guardar copia';
    decirDeCopia(`No se ha podido hacer la copia. ${e.message}`);
  } finally {
    boton.disabled = false;
    setTimeout(() => (boton.textContent = 'Guardar copia'), 3000);
  }
}

/**
 * Añade a `contenido` las fotos de las listas sin abrir. No se sabe cuáles son: van todas las que no son de otra,
 * cifradas como están. Devuelve si puede faltar alguna.
 */
async function fotosDeCerradas(local, contenido, decir) {
  if (!Object.values(local.listas).some((l) => l.cerrada)) return false;
  for (const [archivo, blob] of Object.entries(await fotos.cerradasAqui())) contenido[archivo] ??= await fotos.enBase64(blob);
  if (!sincro.leerEstado().repo) return false;
  const conocidas = new Set([...fotosDe(local)].map((foto) => candado.partirFoto(foto).archivo));
  try {
    const faltan = (await sincro.fotosEnGitHub()).filter((archivo) => !contenido[archivo] && !conocidas.has(archivo));
    for (const [i, archivo] of faltan.entries()) {
      decir(`${i + 1} de ${faltan.length}`);
      const blob = await sincro.bajarFoto(archivo);
      if (blob) contenido[archivo] = await fotos.enBase64(blob);
    }
    return false;
  } catch {
    return true;
  }
}

$('#abrir-copia').onchange = async ({ target }) => {
  const [archivo] = target.files;
  target.value = '';
  if (!archivo) return;
  decirDeCopia('');
  let leida;
  try {
    leida = leerCopia(await archivo.text());
  } catch (e) {
    return decirDeCopia(e.message);
  }
  const { fecha, fotos: suyas } = leida;
  const { datos } = await candado.abrir(leida.datos, almacen.leerEstado().claves);
  dAjustes.close();
  $('#t-recuperar').textContent = 'Recuperar de una copia';
  $('#que-dia').hidden = true;
  buscando = null;
  ofrecer({
    datos,
    grupos: loQueFalta(datos, almacen.datos(), almacen.nuevoId),
    foto: async (cual) => (suyas[cual] ? fotos.deBase64(suyas[cual]) : null),
    archivos: async () => Object.keys(suyas),
  });
  $('#de-cuando').textContent = [
    fecha && `Copia del ${new Date(fecha).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' })}.`,
    copia.grupos.length ? QUE_HACER : 'Todo lo que hay en ella sigue estando: no hay nada que recuperar.',
  ].filter(Boolean).join(' ');
  abrir(dRecuperar);
};

const QUE_HACER = 'Marca lo que quieras recuperar. Lo que tienes ahora no se borra ni se cambia.';

/** Enseña lo que se puede recuperar, o nada mientras no se sabe. */
function ofrecer(nueva) {
  const TIPOS = ['tienda', 'futura', 'modelo', 'menu', 'nota'];
  copia = nueva;
  copia?.grupos.sort((a, b) => TIPOS.indexOf(a.tipo) - TIPOS.indexOf(b.tipo));
  $('ul', dRecuperar).replaceChildren(...(copia?.grupos ?? []).map(grupoDeCopia));
  $('footer', dRecuperar).hidden = !copia?.grupos.length;
  $('.error', dRecuperar).hidden = true;
  revisarRecuperar();
}

// De otro día: lo que dice el historial de GitHub.

let buscando = null; // El día que se está mirando, para no hacer caso de lo que llegue tarde de otro.

$('#otro-dia').onclick = () => {
  dAjustes.close();
  $('#t-recuperar').textContent = 'Recuperar de otro día';
  $('#que-dia').hidden = false;
  fRecuperar.elements.dia.value = '1';
  fRecuperar.elements.fecha.max = diaDe();
  fRecuperar.elements.fecha.value = '';
  abrir(dRecuperar);
  elegirDia();
};
$('#que-dia').onchange = elegirDia;

function elegirDia() {
  const { dia, fecha } = fRecuperar.elements;
  fecha.closest('label').hidden = dia.value !== '';
  if (dia.value) return buscarDia(masDias(diaDe(), -dia.value));
  if (fecha.value && fecha.validity.valid) return buscarDia(fecha.value);
  buscando = null;
  ofrecer(null);
  $('#de-cuando').textContent = '';
  fecha.focus();
}

async function buscarDia(dia) {
  buscando = dia;
  ofrecer(null);
  $('#de-cuando').textContent = 'Buscando cómo estaba…';
  const [ano, mes, numero] = dia.split('-').map(Number);
  const justoAntesDe = (cuantos) => new Date(ano, mes - 1, numero + cuantos, 0, 0, -1);
  let hallado;
  let error;
  try {
    hallado = await sincro.deEntonces(justoAntesDe(0), justoAntesDe(1));
  } catch (e) {
    error = e;
  }
  if (buscando !== dia || !dRecuperar.open) return;
  if (error) {
    $('#de-cuando').textContent = '';
    $('.error', dRecuperar).textContent = `No se ha podido mirar. ${error.message}`;
    $('.error', dRecuperar).hidden = false;
    return;
  }
  // Nada va marcado: lo que falta de hace tiempo casi siempre se quitó a propósito. Y de una lista que está
  // cerrada aquí no se sabe si le falta algo: no se dice nada de ella.
  const grupos = hallado && loQueFalta(hallado.datos, almacen.datos(), almacen.nuevoId)
    .filter((g) => !g.sinAbrir).map((g) => ({ ...g, conviene: false }));
  ofrecer(hallado && { ...hallado, grupos });
  const cuando = new Date(ano, mes - 1, numero).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long', ...(ano !== new Date().getFullYear() && { year: 'numeric' }) }).replace(',', '');
  $('#de-cuando').textContent = !hallado ? `El ${cuando} aún no había nada guardado. Prueba con un día más reciente.`
    : grupos.length ? `Esto estaba el ${cuando} y ahora no. ${QUE_HACER}`
    : `Todo lo que había el ${cuando} sigue estando.`;
}

/** Una lista, con lo que le falta dentro para poder elegir solo una parte. */
function grupoDeCopia(grupo) {
  const { id: suId, nombre, tipo, eliminada, cerrada, bloqueada, cambiada, mudada, cuantos, conviene } = grupo;
  const cosas = bloqueada || tipo === 'nota' ? [] : Object.entries(grupo.menu ?? grupo.articulos ?? {}).map(([id, c]) =>
    [id, grupo.menu ? `${c.texto}, ${nombreDia(c.dia)}` : c.texto, c.cantidad && verCantidad(c.cantidad)]);
  const cuantas = (tipo === 'menu' ? (cuantos === 1 ? '1 plato' : `${cuantos} platos`) : cuantos === 1 ? '1 cosa' : `${cuantos} cosas`);
  const cual = cosas.length === 1 ? `: ${cosas[0][1]}` : '';
  const detalle = bloqueada ? 'Tiene contraseña. Ábrela antes para recuperar lo suyo'
    : cerrada ? 'Con contraseña: se abre con la que tenía'
    : cambiada ? 'Decía algo que ahora no pone. Vuelve aparte, como otra nota'
    : mudada ? 'Ahora es solo de este dispositivo. Si la recuperas, volverán a verla todos'
    : tipo === 'nota' ? 'Ahora no está'
    : eliminada ? `Ahora no está · ${cuantos ? cuantas + cual : 'vacía'}`
    : `${cuantas} que ya no ${cuantos === 1 ? 'está' : 'están'}${cual}`;
  const casilla = (props) => el('input', { type: 'checkbox', checked: conviene, ...props });

  const sueltas = cosas.length > 1 ? cosas.map(([id]) => casilla({ value: id, onchange: () => {
    const marcadas = sueltas.filter((s) => s.checked).length;
    todas.checked = marcadas === sueltas.length;
    todas.indeterminate = marcadas > 0 && !todas.checked;
    revisarRecuperar();
  } })) : [];
  const todas = casilla({ disabled: bloqueada, onchange: () => {
    for (const suelta of sueltas) suelta.checked = todas.checked;
    revisarRecuperar();
  } });
  grupo.elegido = () => {
    if (!todas.checked && !todas.indeterminate) return null;
    return sueltas.length ? soloDe(grupo, sueltas.filter((s) => s.checked).map((s) => s.value)) : grupo;
  };
  return el('li', null,
    el('label', null, todas, el('span', null, nombre + ({ futura: ' (Futuras)', modelo: ' (lista modelo)', nota: ' (nota)' }[tipo] ?? ''), soloAqui(suId), el('small', null, detalle))),
    sueltas.length > 0 && el('details', null, el('summary', null, 'Elegir cuáles'),
      ...cosas.map(([, texto, cantidad], i) => el('label', null, sueltas[i], el('span', null, texto), cantidad && el('b', null, cantidad)))));
}

function revisarRecuperar() {
  $('.principal', dRecuperar).disabled = !copia?.grupos.some((g) => g.elegido());
}

fRecuperar.onsubmit = async (e) => {
  e.preventDefault();
  const elegidos = copia.grupos.map((g) => g.elegido()).filter(Boolean);
  const hecho = await conEspera(fRecuperar, 'Recuperando…', () => recuperarFotos(elegidos).catch((error) => {
    throw error.name === 'QuotaExceededError' ? new Error('No queda sitio en este dispositivo para las fotos.') : error;
  }));
  if (!hecho || !dRecuperar.open) return;
  const deshacer = almacen.recuperar(elegidos);
  dRecuperar.close();
  const cuantos = elegidos.reduce((suma, g) => suma + g.cuantos, 0);
  avisar(cuantos === 1 ? '1 cosa recuperada' : cuantos ? `${cuantos} cosas recuperadas` : 'Lista recuperada', deshacer);
};

/** Pone en este dispositivo las fotos de lo que se va a recuperar; de aquí se suben solas. */
async function recuperarFotos(elegidos) {
  for (const { id, lista, articulos = {} } of elegidos) {
    for (const [cual, a] of Object.entries(articulos)) {
      if (!a.foto) continue;
      const { archivo, clave } = candado.partirFoto(a.foto);
      const guardada = await copia.foto(archivo);
      const blob = guardada ? (clave ? await candado.descifrarFoto(guardada, clave).catch(() => null) : guardada) : await fotos.obtener(a.foto);
      // Si ahora la lista tiene contraseña, la foto también tiene que ir cifrada.
      const foto = (estaProtegida(id) || lista?.candado) && !clave ? candado.nuevaFoto(almacen.nuevoId()) : a.foto;
      if (blob && (guardada || foto !== a.foto)) await fotos.guardar(foto, blob);
      articulos[cual] = { ...a, foto: blob || foto === a.foto ? foto : undefined };
      if (!articulos[cual].foto) delete articulos[cual].foto;
    }
  }
  if (!elegidos.some((g) => g.cerrada)) return;
  // De las que vuelven cerradas no se sabe qué fotos son suyas: se guardan las que no son de ninguna otra.
  const conocidas = new Set([...fotosDe(copia.datos)].map((foto) => candado.partirFoto(foto).archivo));
  for (const archivo of await copia.archivos()) {
    const contenido = !conocidas.has(archivo) && (await copia.foto(archivo));
    if (contenido) await fotos.guardarCerrada(archivo, contenido);
  }
}

// --- Arranque ---

for (const boton of document.querySelectorAll('[data-vista]')) {
  const { vista } = boton.dataset;
  boton.onclick = () => {
    if (vista === 'menu' && ui.vista === 'menu') return mostrar(ui); // Vuelve a la semana de hoy.
    ver(vista === 'compra' ? INICIO : { vista, lista: null });
  };
}
$('#grupos').after(crearCerrada(() => futuraElegida().id));
for (const volver of document.querySelectorAll('main > section > .encabezado .volver')) volver.onclick = () => ver(INICIO);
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
  // Tocar fuera cierra, salvo donde se perdería lo escrito.
  if ([dArticulo, dPlato, dCandado, dUnirse].includes(dialogo)) continue;
  const fuera = (e) => {
    const r = dialogo.getBoundingClientRect();
    return e.target === dialogo && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
  };
  // Hay que empezar y acabar fuera: así no se cierra al seleccionar texto, ni se pulsa lo que hay detrás.
  let empezo = false;
  dialogo.addEventListener('pointerdown', (e) => (empezo = fuera(e)));
  dialogo.addEventListener('click', (e) => empezo && fuera(e) && dialogo.close());
}

almacen.firmarComo(() => ajustes.leer().nombre);
almacen.alCambiar(({ deOtros: cambios }) => {
  apuntarDeOtros(cambios);
  pintar();
  pintarEstado();
  cuidarPapelera().catch(() => {});
  for (const { id } of cambios) resaltar(nodoDe(id));
});
document.addEventListener('visibilitychange', () => {
  // En pantalla ancha están todas a la vista: se dan por vistas al dejar la aplicación.
  if (document.hidden && ancha.matches) almacen.darPorVisto();
  pintar(); // Al volver puede ser ya otro día.
  pintarRecordatorio();
});
await cierre.iniciar(() => Number(ajustes.leer().cierre), cerrarSolas);
sincro.iniciar(() => {
  pintarEstado();
  vigilarEspacio();
});
$('#sin-arrancar').remove();
ajustes.aplicar(); // La primera vez aún no estaba la cabecera.
$('.barra').hidden = $('main').hidden = false;
if (!history.state) history.replaceState(INICIO, '');
else if (history.state.dialogo) history.back(); // Se ha recargado con una ventana abierta.
revisarPantalla();
pintar();
pintarEstado();
pintarRecordatorio();
const alEnsanchar = () => ancha.matches && ui.lista && irAInicio(); // Al girar una tableta, por ejemplo.
ancha.addEventListener('change', alEnsanchar);
alEnsanchar();
mirarInvitacion();
addEventListener('hashchange', mirarInvitacion);
mirarCompartido();
cuidarPapelera().then(limpiarFotos).catch(() => {});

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
