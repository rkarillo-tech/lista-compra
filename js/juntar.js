// Junta lo que dos personas han cambiado a la vez en el mismo texto. Sin DOM ni red: se prueba con `npm test`.

const iguales = (a, b) => a.length === b.length && a.every((linea, i) => linea === b[i]);
const empieza = (a, b) => b.every((linea, i) => a[i] === linea);
const acaba = (a, b) => b.every((linea, i) => a[a.length - b.length + i] === linea);

/** Qué línea de `otro` es cada una de `base`: base -> otro. Las que no están, no salen. */
function emparejar(base, otro) {
  const pares = new Map();
  let desde = 0;
  let [fin, finOtro] = [base.length, otro.length];
  while (desde < fin && desde < finOtro && base[desde] === otro[desde]) pares.set(desde, desde++);
  while (fin > desde && finOtro > desde && base[fin - 1] === otro[finOtro - 1]) pares.set(--fin, --finOtro);
  // En lo que queda en medio, la mayor cantidad de líneas que siguen estando y en el mismo orden.
  const [alto, ancho] = [fin - desde, finOtro - desde];
  if (alto * ancho > 4e6) return pares; // Demasiado distintos para compararlos en un móvil.
  const tabla = Array.from({ length: alto + 1 }, () => new Uint16Array(ancho + 1));
  for (let i = alto - 1; i >= 0; i -= 1) {
    for (let j = ancho - 1; j >= 0; j -= 1) {
      tabla[i][j] = base[desde + i] === otro[desde + j] ? tabla[i + 1][j + 1] + 1 : Math.max(tabla[i + 1][j], tabla[i][j + 1]);
    }
  }
  for (let i = 0, j = 0; i < alto && j < ancho;) {
    if (base[desde + i] === otro[desde + j]) pares.set(desde + i++, desde + j++);
    else if (tabla[i + 1][j] >= tabla[i][j + 1]) i += 1;
    else j += 1;
  }
  return pares;
}

/** Un trozo que no es igual en los tres. */
function resolver(base, mio, suyo) {
  if (iguales(mio, base) || iguales(mio, suyo)) return suyo;
  if (iguales(suyo, base)) return mio;
  if (!mio.length) return suyo; // Si uno borra lo que el otro ha cambiado, se conserva.
  if (!suyo.length) return mio;
  // Uno ha seguido escribiendo lo del otro.
  const [a, b] = [mio.join('\n'), suyo.join('\n')];
  if (a.startsWith(b)) return mio;
  if (b.startsWith(a)) return suyo;
  if (base.length) {
    if (base.length === mio.length && base.length === suyo.length && base.length > 1) return base.flatMap((linea, i) => resolver([linea], [mio[i]], [suyo[i]]));
    // Uno ha añadido delante o detrás de lo que el otro ha cambiado.
    if (empieza(suyo, base)) return [...mio, ...suyo.slice(base.length)];
    if (empieza(mio, base)) return [...suyo, ...mio.slice(base.length)];
    if (acaba(suyo, base)) return [...suyo.slice(0, -base.length), ...mio];
    if (acaba(mio, base)) return [...mio.slice(0, -base.length), ...suyo];
  }
  return [...suyo, ...mio.filter((linea) => !linea.trim() || !suyo.includes(linea))]; // Las dos versiones, una debajo de otra.
}

/** `base` es como estaba antes de que lo cambiaran los dos. Si han cambiado la misma línea, quedan las dos. */
export function juntarTextos(base = '', mio = '', suyo = '') {
  if (mio === suyo || mio === base) return suyo;
  if (suyo === base) return mio;
  const [b, m, s] = [base, mio, suyo].map((texto) => texto.split('\n'));
  const [enMio, enSuyo] = [emparejar(b, m), emparejar(b, s)];
  const salida = [];
  let [i, j, k] = [0, 0, 0];
  for (let t = 0; t <= b.length; t += 1) {
    const [hastaM, hastaS] = t === b.length ? [m.length, s.length] : [enMio.get(t), enSuyo.get(t)];
    if (hastaM === undefined || hastaS === undefined) continue;
    salida.push(...resolver(b.slice(i, t), m.slice(j, hastaM), s.slice(k, hastaS)));
    if (t < b.length) salida.push(b[t]);
    [i, j, k] = [t + 1, hastaM + 1, hastaS + 1];
  }
  return salida.join('\n');
}
