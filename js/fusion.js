// Formato del archivo lista.json y fusión de cambios. Sin DOM ni red: se prueba con `npm test`.

import { juntarTextos } from './juntar.js';

// Hay listas de tiendas y listas de Futuras, que llevan `futura: true`. Los artículos con
// `lista: FUTURAS` son los de la lista de Futuras que hay siempre, aunque no esté en `listas`.
//
// Cada nota es también una lista, con `apunte: true`: así puede tener contraseña, ir a la papelera o a una copia
// como las demás. Su nombre es el título, y dentro hay un solo artículo, con `cuerpo: true`: su `nota` es el texto,
// y lo que incluye, las casillas. Lleva además `futura: true` porque quien tenga una versión anterior la ve en Futuras.
export const FUTURAS = 'futuras';
export const esNota = (datos, id) => datos.listas[id]?.apunte === true;
export const esFutura = (datos, id) => id === FUTURAS || (datos.listas[id]?.futura === true && !esNota(datos, id));
/** Una lista donde se compra: ni de Futuras, ni una nota, ni una lista modelo, que lleva `modelo: true`. */
export const esTienda = (datos, id) => !esFutura(datos, id) && !esNota(datos, id) && !datos.listas[id]?.modelo;

// Las que son solo de un dispositivo se reconocen por su id, y todo lo suyo lo lleva en `lista`: así se sabe que no se
// puede enviar aunque la lista ya no esté. `venia` es el id que tenía cuando se compartía.
const DE_AQUI = 'aqui-';
export const esDeAqui = (id) => typeof id === 'string' && id.startsWith(DE_AQUI);
export const idDeAqui = (id) => DE_AQUI + id;
const apartar = (datos, aqui) => {
  const suyos = (mapa) => mapa && Object.fromEntries(Object.entries(mapa).filter(([, r]) => esDeAqui(r.lista) === aqui));
  return {
    listas: Object.fromEntries(Object.entries(datos.listas).filter(([id]) => esDeAqui(id) === aqui)),
    articulos: suyos(datos.articulos),
    habituales: suyos(datos.habituales),
    menu: aqui ? {} : datos.menu,
  };
};
/** Lo que se puede enviar. */
export const compartido = (datos) => apartar(datos, false);
/** Lo que no sale de este dispositivo. */
export const soloDeAqui = (datos) => apartar(datos, true);

const ID_VALIDO = /^[\w-]{1,60}$/;
const CANDADO_VALIDO = /^[\w-]+\.[\w-]+$/; // Cómo es, en candado.js.
const DIA_VALIDO = /^\d{4}-\d{2}-\d{2}$/;
function diaValido(dia) {
  if (typeof dia !== 'string' || !DIA_VALIDO.test(dia)) return false;
  const fecha = new Date(`${dia}T00:00Z`);
  return Number.isFinite(fecha.getTime()) && fecha.toISOString().slice(0, 10) === dia;
}

export const vacio = () => ({ listas: {}, articulos: {}, habituales: {}, menu: {} });

export class ErrorArchivo extends Error {}

/** Quita los campos vacíos para que el archivo quede corto y legible. */
export function limpiar(registro) {
  return Object.fromEntries(
    Object.entries(registro).filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== false),
  );
}

export function leerArchivo(texto) {
  let crudo;
  try {
    crudo = JSON.parse(texto);
  } catch {
    throw new ErrorArchivo('lista.json no se puede leer: tiene un error de formato.');
  }
  if (!esObjeto(crudo) || !esObjeto(crudo.listas) || !esObjeto(crudo.articulos)) {
    throw new ErrorArchivo('lista.json no tiene el formato de esta aplicación.');
  }

  const datos = vacio();
  const rotos = { listas: {}, articulos: [], habituales: [], menu: [] }; // Lo que está mal escrito: ver `reparar`.
  for (const [id, l] of Object.entries(crudo.listas)) {
    const conCandado = CANDADO_VALIDO.test(l?.candado) && cadena(l.cerrada) !== '';
    const aMedias = !conCandado && (l?.candado !== undefined || l?.cerrada !== undefined); // Se vería vacía y sin contraseña.
    if (!idValido(id) || !esObjeto(l) || !cadena(l.nombre).trim() || aMedias) {
      rotos.listas[id] = { ...(CANDADO_VALIDO.test(l?.candado) && { candado: l.candado }), ...(cadena(l?.cerrada) && { cerrada: l.cerrada }) };
      continue;
    }
    datos.listas[id] = limpiar({
      ...l,
      id: undefined,
      creada: Number(l.creada) || 0,
      color: cadena(l.color),
      pasillos: cadena(l.pasillos),
      venia: idValido(l.venia) ? l.venia : undefined,
      ...Object.fromEntries(['futura', 'oculta', 'modelo', 'agrupar', 'apunte', 'sinTitulo', 'fijada'].map((c) => [c, l[c] === true])),
      candado: undefined,
      cerrada: undefined,
      copia: undefined,
      ...(conCandado && { candado: l.candado, cerrada: l.cerrada, copia: l.copia === true }),
    });
  }
  datos.articulos = leerArticulos(crudo.articulos, rotos.articulos);
  if (esObjeto(crudo.habituales)) datos.habituales = leerHabituales(crudo.habituales, rotos.habituales);
  else delete datos.habituales; // Lo ha escrito una versión anterior, que no los conoce: no es que se hayan borrado.
  if (esObjeto(crudo.menu)) {
    for (const [id, p] of Object.entries(crudo.menu)) {
      if (!idValido(id) || !esObjeto(p) || !cadena(p.texto).trim() || !diaValido(p.dia)) {
        rotos.menu.push(id);
        continue;
      }
      datos.menu[id] = limpiar({
        ...p,
        id: undefined,
        creado: Number(p.creado) || 0,
        ...firma(p),
        ...Object.fromEntries(['momento', 'ingredientes', 'repasado', 'nota'].map((c) => [c, cadena(p[c])])),
        personas: Number.isInteger(p.personas) && p.personas > 0 ? p.personas : undefined,
      });
    }
  }
  return { datos, rotos, rev: Number(crudo.rev) || 0, menuDesde: esObjeto(crudo.menu) ? Number(crudo.menuDesde) || 0 : Infinity };
}

/**
 * Lo que está mal escrito en el archivo se toma de `base`, lo último que se sincronizó: si no, parecería que
 * alguien lo ha borrado. Devuelve { datos, reparado, perdidos }: `perdidos` es lo que aquí no se conoce.
 */
export function reparar({ datos, rotos }, base) {
  const salida = Object.fromEntries(Object.entries(datos).map(([parte, mapa]) => [parte, { ...mapa }]));
  const perdidos = [];
  let reparado = false;
  for (const [id, { candado: suyo, cerrada }] of Object.entries(rotos.listas)) {
    const conocida = base.listas[id];
    if (!conocida) {
      perdidos.push(id);
      continue;
    }
    const candado = suyo ?? conocida.candado;
    // Si lo cifrado no se puede leer, candado.js usa lo que ya había en este dispositivo.
    salida.listas[id] = candado ? { ...conocida, candado, cerrada: cerrada ?? conocida.cerrada ?? 'rota' } : conocida;
    reparado = true;
  }
  for (const parte of ['articulos', 'habituales', 'menu']) {
    for (const id of rotos[parte]) {
      if (base[parte][id]) {
        salida[parte][id] = base[parte][id];
        reparado = true;
      } else if (parte !== 'habituales') perdidos.push(id);
    }
  }
  if (!datos.habituales) delete salida.habituales;
  return { datos: salida, reparado, perdidos };
}

function leerArticulos(crudos, rotos = []) {
  const salida = {};
  for (const [id, a] of Object.entries(crudos)) {
    if (!idValido(id) || !esObjeto(a) || !cadena(a.texto).trim() || !idValido(a.lista)) {
      rotos.push(id);
      continue;
    }
    salida[id] = limpiar({
      ...a,
      ...Object.fromEntries(Object.keys(a).filter((c) => c.startsWith(PARTE)).map((c) => [c, cadena(a[c])])),
      id: undefined,
      creado: Number(a.creado) || 0,
      hecho: a.hecho === true,
      cuerpo: a.cuerpo === true,
      nota: cadena(a.nota),
      cantidad: cadena(a.cantidad),
      pasillo: cadena(a.pasillo),
      ...firma(a),
      foto: idValido(a.foto) ? a.foto : '',
      orden: numero(a.orden),
      precio: numero(a.precio),
    });
  }
  return salida;
}

function leerHabituales(crudos, rotos = []) {
  const salida = {};
  for (const [id, h] of Object.entries(crudos)) {
    if (!idValido(id) || !esObjeto(h) || !cadena(h.texto).trim()) {
      rotos.push(id);
      continue;
    }
    salida[id] = limpiar({ ...h, comprado: Number(h.comprado) || 0, orden: numero(h.orden), precio: numero(h.precio), pasillo: cadena(h.pasillo) });
  }
  return salida;
}

/** Lo que había dentro de una lista con contraseña, ya descifrado. */
export function leerContenido(texto, lista) {
  const { articulos, habituales } = JSON.parse(texto);
  const suyos = (mapa) => Object.fromEntries(Object.entries(mapa).map(([id, r]) => [id, { ...r, lista }]));
  return { articulos: leerArticulos(suyos(articulos)), habituales: leerHabituales(suyos(habituales)) };
}

// --- Lo que incluye un artículo ---
// Cada cosa es un campo del artículo: `parte:<id>`, con su nombre y, si está hecha, la marca delante. Así, si
// dos personas marcan a la vez cosas distintas, se juntan los dos cambios.

const PARTE = 'parte:';
const HECHA = '✓ ';

/** [{ id, texto, hecha }], en el orden en que se añadieron. */
export const partesDe = (articulo) =>
  Object.keys(articulo).filter((c) => c.startsWith(PARTE)).sort().map((c) => {
    const hecha = articulo[c].startsWith(HECHA);
    return { id: c.slice(PARTE.length), texto: hecha ? articulo[c].slice(HECHA.length) : articulo[c], hecha };
  });

/** Los campos con los que se guardan. */
export const camposDePartes = (partes) =>
  Object.fromEntries(partes.map(({ id, texto, hecha }) => [PARTE + id, (hecha ? HECHA : '') + texto]));

/** Cómo se llama una nota donde haya que nombrarla: sin título, lo primero que dice. Sin `cuerpo`, no se cuenta nada de ella. */
export function tituloDeNota({ nombre, sinTitulo }, cuerpo) {
  if (!sinTitulo || !cuerpo) return nombre;
  const linea = (cuerpo.nota ?? '').split('\n').map((l) => l.trim()).find(Boolean) ?? partesDe(cuerpo)[0]?.texto;
  return !linea ? nombre : linea.length > 60 ? `${linea.slice(0, 59).trimEnd()}…` : linea;
}

/**
 * Una versión anterior al menú lo quita del archivo cada vez que guarda. `menuDesde` es el `rev` en el
 * que otra lo volvió a poner: si este dispositivo lo conocía de antes (`rev`), lo que falte no es que
 * se haya borrado. Devuelve la base con la que hay que fusionar para que no se pierda.
 */
export function baseSinMenuPerdido(base, rev, { datos, menuDesde }) {
  if (menuDesde <= rev) return base;
  return { ...base, menu: Object.fromEntries(Object.entries(base.menu).filter(([id]) => datos.menu[id])) };
}

export function escribirArchivo(datos, rev, menuDesde = 0) {
  const ordenar = (mapa, campo) =>
    Object.fromEntries(Object.entries(mapa).sort(([, a], [, b]) => (a[campo] ?? 0) - (b[campo] ?? 0)));
  return (
    JSON.stringify(
      {
        rev,
        ...(menuDesde && { menuDesde }),
        listas: ordenar(datos.listas, 'creada'),
        articulos: ordenar(datos.articulos, 'creado'),
        habituales: ordenar(datos.habituales, 'comprado'),
        menu: Object.fromEntries(Object.entries(datos.menu).sort(([, a], [, b]) => (a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : 0))),
      },
      null,
      2,
    ) + '\n'
  );
}

/**
 * Fusión a tres bandas. `base` es lo último que se sincronizó, y sirve para saber
 * quién cambió qué: por eso no hacen falta relojes ni marcas de borrado.
 * - Si solo uno cambió un campo, gana ese cambio.
 * - Si los dos cambiaron el mismo campo, gana el local. Del texto de una nota se juntan los cambios de los dos.
 * - Si uno borra algo que el otro ha editado, se conserva. Cambiarlo de sitio no cuenta como editar.
 */
export function fusionar(base, local, remoto) {
  const listas = fusionarMapa(base.listas, local.listas, remoto.listas);
  const articulos = fusionarMapa(base.articulos, local.articulos, remoto.articulos);
  const habituales = fusionarMapa(base.habituales, local.habituales, remoto.habituales ?? base.habituales);
  const menu = fusionarMapa(base.menu, local.menu, remoto.menu);

  // Un artículo nunca se queda sin lista: si la borraron mientras tanto, vuelve.
  for (const a of Object.values(articulos)) {
    if (a.lista === FUTURAS || listas[a.lista]) continue;
    listas[a.lista] =
      local.listas[a.lista] ??
      remoto.listas[a.lista] ??
      base.listas[a.lista] ?? { nombre: 'Sin nombre', creada: a.creado };
  }
  // Lo que se compró en una lista con contraseña no se queda a la vista cuando la eliminan. En una que es solo de aquí, tampoco.
  for (const [id, { lista }] of Object.entries(habituales)) {
    if (!listas[lista] && (esDeAqui(lista) || [base, local, remoto].some((d) => d.listas[lista]?.candado))) delete habituales[id];
  }
  return { listas, articulos, habituales, menu };
}

export function fusionarMapa(base, local, remoto) {
  const salida = {};
  for (const id of new Set([...Object.keys(remoto), ...Object.keys(local)])) {
    const b = base[id];
    const l = local[id];
    const r = remoto[id];
    if (l && r) salida[id] = fusionarCampos(b ?? {}, l, r);
    else if (!b || !mismoRegistro({ ...(l ?? r), orden: 0 }, { ...b, orden: 0 })) salida[id] = l ?? r;
  }
  return salida;
}

export function fusionarCampos(base, local, remoto) {
  const salida = {};
  for (const campo of new Set([...Object.keys(remoto), ...Object.keys(local)])) {
    salida[campo] = local[campo] === base[campo] ? remoto[campo] : local[campo];
  }
  if (local.cuerpo || remoto.cuerpo) salida.nota = juntarTextos(base.nota, local.nota, remoto.nota);
  // Las cantidades de un plato son para unas personas: van juntas.
  if (remoto.ingredientes !== base.ingredientes) {
    if (local.ingredientes !== base.ingredientes) salida.personas = local.personas;
    else if (remoto.personas !== base.personas) salida.personas = remoto.personas;
  }
  // La firma es una sola cosa: el nombre va siempre con su momento.
  const { de, tocado } = local.tocado === base.tocado ? remoto : local;
  Object.assign(salida, { de, tocado });
  return limpiar(salida);
}

export function mismoRegistro(a, b) {
  const campos = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...campos].every((c) => a[c] === b[c]);
}

function mismoMapa(a, b) {
  const ids = Object.keys(a);
  return ids.length === Object.keys(b).length && ids.every((id) => b[id] && mismoRegistro(a[id], b[id]));
}

export const iguales = (a, b) =>
  mismoMapa(a.listas, b.listas) &&
  mismoMapa(a.articulos, b.articulos) &&
  mismoMapa(a.habituales ?? {}, b.habituales ?? {}) &&
  mismoMapa(a.menu, b.menu);

/**
 * Al unirse por primera vez a una lista compartida, «Mercadona» de este dispositivo
 * y «Mercadona» de la compartida pasan a ser la misma lista. Una tienda y una de Futuras o modelo, no;
 * tampoco una que lleve contraseña. Dos notas con el mismo título siguen siendo dos. Las que son solo de un
 * dispositivo no se juntan con ninguna: lo suyo pasaría a verse.
 */
export function unirPorNombre(local, remoto) {
  const clave = (l) => `${l.futura === true} ${l.modelo === true} ${l.candado ?? ''} ${normal(l.nombre)}`;
  const sola = (id, l) => l.apunte || esDeAqui(id);
  const porNombre = new Map(Object.entries(remoto.listas).filter(([id, l]) => !sola(id, l)).map(([id, l]) => [clave(l), id]));
  const cambio = {};
  const listas = {};
  for (const [id, l] of Object.entries(local.listas)) {
    const destino = remoto.listas[id] || sola(id, l) ? undefined : porNombre.get(clave(l));
    if (destino) cambio[id] = destino;
    else listas[id] = l;
  }
  const recolocar = (mapa) =>
    Object.fromEntries(
      Object.entries(mapa).map(([id, r]) => [id, cambio[r.lista] ? { ...r, lista: cambio[r.lista] } : r]),
    );
  return { listas, articulos: recolocar(local.articulos), habituales: recolocar(local.habituales), menu: local.menu };
}

/**
 * Lo que ha hecho otra persona y conviene que se vea: [{ id, nuevo, plato, de }].
 * `de` es quién lo ha hecho, si se sabe: solo vale si se ha firmado con este cambio, y no con uno anterior.
 * Es `nuevo` lo que hay que comprar y antes no: añadido, movido o desmarcado. Lo demás ha cambiado de
 * nombre, cantidad o nota. Marcar algo como comprado o quitarlo no cuenta: al comprar a medias, sería continuo.
 */
export function novedades(antes, despues) {
  const cambia = (viejo, nuevo, campos) => campos.some((c) => viejo[c] !== nuevo[c]);
  const salida = [];
  const apuntar = (id, nuevo, plato, viejo, { de, tocado }) =>
    salida.push({ id, nuevo, plato, ...(de && tocado !== viejo?.tocado && { de }) });
  for (const [id, a] of Object.entries(despues.articulos)) {
    const viejo = antes.articulos[id];
    if (a.hecho || despues.listas[a.lista]?.modelo) continue;
    if (!viejo || viejo.hecho || viejo.lista !== a.lista) apuntar(id, true, false, viejo, a);
    else if (cambia(viejo, a, ['texto', 'cantidad', 'nota'])) apuntar(id, false, false, viejo, a);
  }
  for (const [id, p] of Object.entries(despues.menu)) {
    const viejo = antes.menu[id];
    if (!viejo) apuntar(id, true, true, viejo, p);
    else if (cambia(viejo, p, ['texto', 'dia', 'momento', 'ingredientes', 'nota'])) apuntar(id, false, true, viejo, p);
  }
  return salida;
}

/**
 * Apunta quién ha hecho lo que los demás van a ver como novedad: `de`, su nombre, y `tocado`, cuándo.
 * Sin nombre se quita lo que hubiera, para que no parezca que lo ha hecho otro.
 */
export function firmar(antes, despues, base, nombre, ahora = Date.now()) {
  for (const { id, plato } of novedades(antes, despues)) {
    const mapa = plato ? 'menu' : 'articulos';
    const registro = despues[mapa][id];
    if (base[mapa][id] && mismoRegistro(base[mapa][id], registro)) continue; // Se ha deshecho antes de enviarlo.
    despues[mapa][id] = limpiar({ ...registro, de: nombre, tocado: nombre && ahora });
  }
}

export const fotosDe = (datos) =>
  new Set(Object.values(datos.articulos).map((a) => a.foto).filter(Boolean));

export const normal = (texto) => texto.trim().toLocaleLowerCase('es');

const numero = (v) => (Number.isFinite(v) && v >= 0 ? v : undefined);
const firma = ({ de, tocado }) => ({ de: cadena(de), tocado: numero(tocado) });
const cadena = (v) => (typeof v === 'string' ? v : '');
const esObjeto = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const idValido = (v) => typeof v === 'string' && ID_VALIDO.test(v) && v !== '__proto__';
