// El menú: qué se come cada día y qué hay que comprar para ello. Sin DOM ni red: se prueba con `npm test`.
//
// Cada plato lleva su `dia` («2026-12-28»), su `momento` y, si se quiere, sus `ingredientes`, uno por
// línea, y para cuántas `personas` son. En `repasado` queda cómo eran al pasarlos a la compra: solo se vuelve a proponer lo nuevo o lo que falte
// si la cantidad ha subido.

import { normal } from './fusion.js';
import { enSingular, sinTildes } from './habituales.js';
import { enteras, juntarCantidades, leerCantidad, lineas, multiplicar, restarCantidades, separar } from './texto.js';

export const PLATOS = 500; // Los que se guardan: más de medio año. Al pasarse, se olvidan los más antiguos.

export const MOMENTOS = { desayuno: 'Desayuno', comida: 'Comida', merienda: 'Merienda', cena: 'Cena' };
export const momentoDe = (plato) => (Object.hasOwn(MOMENTOS, plato.momento ?? '') ? plato.momento : 'comida');

// --- Días: siempre como «2026-12-28», que se ordenan y se comparan como cualquier texto ---

const fecha = (dia) => new Date(`${dia}T00:00Z`);
const formato = (opciones) => {
  const f = new Intl.DateTimeFormat('es', { ...opciones, timeZone: 'UTC' });
  return (dia) => f.format(fecha(dia)).replace('.', '');
};
const semanal = formato({ weekday: 'long' });
const numero = formato({ day: 'numeric' });
const mes = formato({ month: 'long' });
const mesCorto = formato({ month: 'short' });

/** El día de hoy donde está este dispositivo. */
export const diaDe = (f = new Date()) =>
  [f.getFullYear(), f.getMonth() + 1, f.getDate()].map((n) => String(n).padStart(2, '0')).join('-');

export function masDias(dia, cuantos) {
  const f = fecha(dia);
  f.setUTCDate(f.getUTCDate() + cuantos);
  return f.toISOString().slice(0, 10);
}

export const lunesDe = (dia) => masDias(dia, -((fecha(dia).getUTCDay() + 6) % 7));

/** Los siete días que empiezan ese lunes. */
export const semanaDe = (lunes) => Array.from({ length: 7 }, (_, n) => masDias(lunes, n));

/** «lunes 28» */
export const nombreDia = (dia) => `${semanal(dia)} ${numero(dia)}`;

export function nombreSemana(lunes, hoy = diaDe()) {
  const esta = lunesDe(hoy);
  const conocidas = { [esta]: 'Esta semana', [masDias(esta, 7)]: 'La semana que viene', [masDias(esta, -7)]: 'La semana pasada' };
  return conocidas[lunes] ?? `Semana del ${numero(lunes)} de ${mes(lunes)}`;
}

/** «28 dic – 3 ene», «4 – 10 ene» */
export function fechasSemana(lunes) {
  const domingo = masDias(lunes, 6);
  const [desde, hasta] = [lunes, domingo].map((d) => `${numero(d)} ${mesCorto(d)}`);
  return `${mesCorto(lunes) === mesCorto(domingo) ? numero(lunes) : desde} – ${hasta}`;
}

/** Lo de un día, junto por momentos y en su orden: [['Comida', 'Lentejas, ensalada'], …] */
export const porMomento = (platos) =>
  Object.keys(MOMENTOS)
    .map((m) => [MOMENTOS[m], platos.filter((p) => momentoDe(p) === m).map((p) => p.texto).join(', ')])
    .filter(([, textos]) => textos);

/** La semana como texto, para mandarla por WhatsApp: allí lo que va entre asteriscos sale en negrita. De la de hoy, sin lo ya pasado. */
export function textoMenu(platos, lunes, hoy = diaDe()) {
  const deLaSemana = platos.filter((p) => lunesDe(p.dia) === lunes);
  const porVenir = deLaSemana.filter((p) => p.dia >= hoy);
  const valen = porVenir.length ? porVenir : deLaSemana;
  const dias = semanaDe(lunes).map((dia) => {
    const filas = porMomento(valen.filter((p) => p.dia === dia)).map(([momento, textos]) => `${momento}: ${textos}`);
    const nombre = nombreDia(dia);
    return filas.length && [`*${nombre[0].toUpperCase()}${nombre.slice(1)}*`, ...filas].join('\n');
  });
  return [`*Menú de la semana, ${fechasSemana(lunes)}*`, ...dias.filter(Boolean)].join('\n\n');
}

// --- Platos ---

/**
 * Platos ya puestos otras veces con alguna palabra que empieza por lo escrito; sin nada escrito, los
 * últimos. De cada uno, la última vez que se puso con ingredientes.
 */
export function sugerirPlatos(menu, escrito = '', cuantos = 4) {
  const busca = sinTildes(escrito);
  const vistos = new Map();
  const recientes = Object.values(menu).sort((a, b) => (a.dia < b.dia ? 1 : a.dia > b.dia ? -1 : (b.creado ?? 0) - (a.creado ?? 0)));
  for (const { texto, ingredientes, personas, nota } of recientes) {
    const antes = vistos.get(normal(texto));
    const receta = { ingredientes, ...(personas && { personas }) };
    if (!antes) vistos.set(normal(texto), { texto, ...receta, nota });
    else if (!antes.ingredientes) Object.assign(antes, { ...receta, nota: antes.nota ?? nota });
  }
  return [...vistos.values()].filter((p) => ` ${sinTildes(p.texto)}`.includes(` ${busca}`)).slice(0, cuantos);
}

/** Cada ingrediente en su línea o separados por comas: [{ texto, cantidad }]. La de «1,5 kg» no separa. */
export const leerIngredientes = (texto = '') =>
  lineas(texto.replace(/;|,(?!\d)/g, '\n').replace(/(^|\D),/g, '$1\n')).map((linea) => {
    const { cantidad, texto: nombre } = separar(linea);
    return { texto: nombre, cantidad: cantidad || (nombre === linea ? '' : '1') }; // El 1 no se enseña, pero cuenta al sumar.
  });

/** Los mismos para más o para menos gente: `veces` es 2 para el doble. No toca nada más que las cantidades. */
export const ajustar = (ingredientes, veces) =>
  ingredientes.replace(/(\d),(?=\d)/g, '$1\0').replace(/[^\n;,]+/g, (uno) => multiplicar(uno.replaceAll('\0', ','), veces));

/** Los de un plato por su nombre, con lo repetido sumado. */
function juntos(ingredientes) {
  const salida = new Map();
  for (const { texto, cantidad } of ingredientes) {
    const clave = enSingular(texto);
    const otro = salida.get(clave);
    salida.set(clave, { texto: otro?.texto ?? texto, cantidad: juntarCantidades(otro?.cantidad, cantidad) });
  }
  return salida;
}

/**
 * Lo que hace falta para unos platos, sin repetir y con las cantidades sumadas.
 * `faltan`: lo que aún no se ha pasado a la compra. `repasados`: lo que ya se pasó o ya se tenía.
 */
export function porComprar(platos) {
  const faltan = new Map();
  const repasados = new Map();
  for (const plato of platos) {
    const antes = juntos(leerIngredientes(plato.repasado));
    for (const [clave, { texto, cantidad }] of juntos(leerIngredientes(plato.ingredientes))) {
      const poner = (grupo, suya) => {
        const otro = grupo.get(clave);
        grupo.set(clave, {
          clave,
          texto: otro?.texto ?? texto,
          cantidad: juntarCantidades(otro?.cantidad, suya),
          platos: [...new Set([...(otro?.platos ?? []), plato.texto])],
        });
      };
      const repasado = antes.get(clave);
      if (!repasado) {
        poner(faltan, cantidad);
        continue;
      }
      const falta = restarCantidades(cantidad, repasado.cantidad);
      if (falta) poner(faltan, falta);
      if (!falta) poner(repasados, cantidad);
      else if (falta !== cantidad) poner(repasados, repasado.cantidad);
    }
  }
  const listo = (grupo) => [...grupo.values()].map((i) => ({ ...i, cantidad: enteras(leerCantidad(i.cantidad)) })); // Media cebolla no se compra.
  return { faltan: listo(faltan), repasados: listo(repasados) };
}
