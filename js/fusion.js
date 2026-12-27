// Formato del archivo lista.json y fusión de cambios. Sin DOM ni red: se prueba con `npm test`.

// Hay listas de tiendas y listas de Futuras, que llevan `futura: true`. Los artículos con
// `lista: FUTURAS` son los de la lista de Futuras que hay siempre, aunque no esté en `listas`.
export const FUTURAS = 'futuras';
export const esFutura = (datos, id) => id === FUTURAS || datos.listas[id]?.futura === true;
/** Una lista donde se compra: ni de Futuras ni una lista modelo, que lleva `modelo: true`. */
export const esTienda = (datos, id) => !esFutura(datos, id) && !datos.listas[id]?.modelo;

const ID_VALIDO = /^[\w-]{1,60}$/;

export const vacio = () => ({ listas: {}, articulos: {}, habituales: {} });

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
  for (const [id, l] of Object.entries(crudo.listas)) {
    if (!idValido(id) || !esObjeto(l) || typeof l.nombre !== 'string') continue;
    datos.listas[id] = limpiar({
      ...l,
      creada: Number(l.creada) || 0,
      color: cadena(l.color),
      pasillos: cadena(l.pasillos),
      ...Object.fromEntries(['futura', 'oculta', 'modelo', 'agrupar'].map((c) => [c, l[c] === true])),
    });
  }
  for (const [id, a] of Object.entries(crudo.articulos)) {
    if (!idValido(id) || !esObjeto(a) || typeof a.texto !== 'string' || !idValido(a.lista)) continue;
    datos.articulos[id] = limpiar({
      ...a,
      creado: Number(a.creado) || 0,
      hecho: a.hecho === true,
      nota: cadena(a.nota),
      cantidad: cadena(a.cantidad),
      pasillo: cadena(a.pasillo),
      foto: idValido(a.foto) ? a.foto : '',
      orden: numero(a.orden),
      precio: numero(a.precio),
    });
  }
  if (esObjeto(crudo.habituales)) {
    for (const [id, h] of Object.entries(crudo.habituales)) {
      if (!idValido(id) || !esObjeto(h) || typeof h.texto !== 'string') continue;
      datos.habituales[id] = limpiar({ ...h, comprado: Number(h.comprado) || 0, orden: numero(h.orden), precio: numero(h.precio), pasillo: cadena(h.pasillo) });
    }
  } else {
    delete datos.habituales; // Lo ha escrito una versión anterior, que no los conoce: no es que se hayan borrado.
  }
  return { datos, rev: Number(crudo.rev) || 0 };
}

export function escribirArchivo(datos, rev) {
  const ordenar = (mapa, campo) =>
    Object.fromEntries(Object.entries(mapa).sort(([, a], [, b]) => (a[campo] ?? 0) - (b[campo] ?? 0)));
  return (
    JSON.stringify(
      {
        rev,
        listas: ordenar(datos.listas, 'creada'),
        articulos: ordenar(datos.articulos, 'creado'),
        habituales: ordenar(datos.habituales, 'comprado'),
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
 * - Si los dos cambiaron el mismo campo, gana el local.
 * - Si uno borra algo que el otro ha editado, se conserva. Cambiarlo de sitio no cuenta como editar.
 */
export function fusionar(base, local, remoto) {
  const listas = fusionarMapa(base.listas, local.listas, remoto.listas);
  const articulos = fusionarMapa(base.articulos, local.articulos, remoto.articulos);
  const habituales = fusionarMapa(base.habituales, local.habituales, remoto.habituales ?? base.habituales);

  // Un artículo nunca se queda sin lista: si la borraron mientras tanto, vuelve.
  for (const a of Object.values(articulos)) {
    if (a.lista === FUTURAS || listas[a.lista]) continue;
    listas[a.lista] =
      local.listas[a.lista] ??
      remoto.listas[a.lista] ??
      base.listas[a.lista] ?? { nombre: 'Sin nombre', creada: a.creado };
  }
  return { listas, articulos, habituales };
}

function fusionarMapa(base, local, remoto) {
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

function fusionarCampos(base, local, remoto) {
  const salida = {};
  for (const campo of new Set([...Object.keys(remoto), ...Object.keys(local)])) {
    salida[campo] = local[campo] === base[campo] ? remoto[campo] : local[campo];
  }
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
  mismoMapa(a.habituales ?? {}, b.habituales ?? {});

/**
 * Al unirse por primera vez a una lista compartida, «Mercadona» de este dispositivo
 * y «Mercadona» de la compartida pasan a ser la misma lista. Una tienda y una de Futuras o modelo, no.
 */
export function unirPorNombre(local, remoto) {
  const clave = (l) => `${l.futura === true} ${l.modelo === true} ${normal(l.nombre)}`;
  const porNombre = new Map(Object.entries(remoto.listas).map(([id, l]) => [clave(l), id]));
  const cambio = {};
  const listas = {};
  for (const [id, l] of Object.entries(local.listas)) {
    const destino = remoto.listas[id] ? undefined : porNombre.get(clave(l));
    if (destino) cambio[id] = destino;
    else listas[id] = l;
  }
  const recolocar = (mapa) =>
    Object.fromEntries(
      Object.entries(mapa).map(([id, r]) => [id, cambio[r.lista] ? { ...r, lista: cambio[r.lista] } : r]),
    );
  return { listas, articulos: recolocar(local.articulos), habituales: recolocar(local.habituales) };
}

/** Lo que está por comprar en una tienda y antes no lo estaba: añadido, movido o desmarcado. */
export function llegados(antes, despues) {
  const pendiente = (a) => Boolean(a) && !a.hecho && esTienda(despues, a.lista);
  return Object.keys(despues.articulos).filter((id) => {
    const viejo = antes.articulos[id];
    const nuevo = despues.articulos[id];
    return pendiente(nuevo) && !(pendiente(viejo) && viejo.lista === nuevo.lista);
  });
}

export const fotosDe = (datos) =>
  new Set(Object.values(datos.articulos).map((a) => a.foto).filter(Boolean));

export const normal = (texto) => texto.trim().toLocaleLowerCase('es');

const numero = (v) => (Number.isFinite(v) && v >= 0 ? v : undefined);
const cadena = (v) => (typeof v === 'string' ? v : '');
const esObjeto = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const idValido = (v) => typeof v === 'string' && ID_VALIDO.test(v) && v !== '__proto__';
