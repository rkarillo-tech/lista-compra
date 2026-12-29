// Entender lo que se escribe o se pega. Sin DOM ni red: se prueba con `npm test`.

// «[26/12/26, 10:31] Ana: Leche», lo que da WhatsApp al copiar varios mensajes.
const MENSAJE = /^\[[^\]]*\d{1,2}:\d{2}[^\]]*\] [^:]+: /;
// «- Leche», «• Leche», «[ ] Leche», «1. Leche». Un número solo no: «2 kg de naranjas».
const VINETA = /^(?:(?:[-–—*•·▪◦‣○●☐☑✓✔✅⬜]\uFE0F?|\[[ xX]?\])\s*|\d{1,2}[.)]\s+)/u;

/** Un artículo por línea, sin viñetas, números de orden ni quién lo escribió. */
export function lineas(texto) {
  return texto.replace(/[\u200E\u200F]/g, '').split(/[\r\n]+/).map(sinAdornos).filter(Boolean);
}

function sinAdornos(linea) {
  let limpia = linea.trim().replace(MENSAJE, '').replace(/^\*(.+)\*$/, '$1');
  while (VINETA.test(limpia)) limpia = limpia.replace(VINETA, '');
  return limpia.trim().slice(0, 200);
}

/** «59,99», «1.200», «60 €»… Devuelve undefined si está vacío y NaN si no se entiende. */
export function leerPrecio(texto) {
  const limpio = texto.replace(/\s|€|euros?/gi, '');
  if (!limpio) return undefined;
  const [, enteros, decimales = '0'] = limpio.match(/^(\d{1,3}(?:[.,]\d{3})+|\d{1,7})(?:[.,](\d{1,2}))?$/) ?? [];
  return enteros ? Number(`${enteros.replace(/[.,]/g, '')}.${decimales}`) : NaN;
}

// --- Cantidades: «2», «1,5 kg», «3 latas» ---

const UNIDADES = {
  kg: 'kg|kgs|k|kilo|kilos|kilogramo|kilogramos', g: 'g|gr|grs|gramo|gramos',
  l: 'l|lt|lts|litro|litros', ml: 'ml|mililitro|mililitros', cl: 'cl|centilitro|centilitros',
};
const ENVASES = 'docena|paquete|bote|brick|brik|lata|botella|bolsa|caja|bandeja|manojo|barra|pack|tarro|sobre|garrafa|tableta|malla|saco|loncha|rebanada|unidad|ud';
const ENVASE = new RegExp(`^(?:${ENVASES})$`, 'i');
const NUMEROS = { medio: '½', media: '½', un: '1', una: '1', dos: '2', tres: '3', cuatro: '4', cinco: '5', seis: '6' };
const UNIDAD = `${Object.values(UNIDADES).join('|')}|(?:${ENVASES})(?:es|s)?`;

// «2 kg de naranjas», «medio kilo de carne». Una bolsa de basura no es una cantidad de basura.
const CON_UNIDAD = new RegExp(`^(\\d{1,4}(?:[.,]\\d{1,3})?|½|${Object.keys(NUMEROS).join('|')})\\s*(${UNIDAD})\\.?\\s+(?!(?:de\\s+)?(?:basura|congelar))(?:de\\s+)?(\\S.*)$`, 'iu');
// «2 leches», «2x leches». No lo son «3 en 1» ni «7 Up».
const DELANTE = /^([1-9]\d?)(?:\s?[x×]\s+|\s+)(?!en\s|de\s|up$)(\p{L}.*)$/iu;
// «½ cebolla», «1,5 cebollas»: salen al ajustar un plato a otras personas.
const PARTIDA = /^(½|\d{1,2}[.,]\d{1,2})\s+(\p{L}{2}.*)$/iu;
// «leche x2», «leche (2)».
const DETRAS = /^(.*\p{L}.*?)\s+[x×(]\s?([1-9]\d?)\)?$/iu;

/** Separa la cantidad de lo escrito: «2 kg de naranjas» es { cantidad: '2 kg', texto: 'Naranjas' }. */
export function separar(escrito) {
  const limpio = escrito.trim();
  const [, n, unidad, resto] = limpio.match(CON_UNIDAD) ?? [];
  if (n) return { cantidad: leerCantidad(`${NUMEROS[n.toLowerCase()] ?? n} ${unidad}`), texto: mayuscula(resto) };
  const [, delante, detrasDe] = limpio.match(DELANTE) ?? limpio.match(PARTIDA) ?? [];
  if (delante) return { cantidad: leerCantidad(delante), texto: mayuscula(detrasDe) };
  const [, delanteDe, detras] = limpio.match(DETRAS) ?? [];
  if (detras) return { cantidad: leerCantidad(detras), texto: delanteDe };
  return { cantidad: '', texto: limpio };
}

const mayuscula = (texto) => texto[0].toLocaleUpperCase('es') + texto.slice(1);

/** { valor, unidad } de una cantidad que empieza por un número, o null. */
function medir(cantidad = '') {
  const [, numero, unidad] = cantidad.trim().match(/^(\d{1,4}(?:[.,]\d{1,3})?|½)\s*(.*)$/) ?? [];
  if (!numero) return null;
  const corta = Object.keys(UNIDADES).find((u) => UNIDADES[u].split('|').includes(unidad.toLowerCase().replace(/\.$/, '')));
  return { valor: numero === '½' ? 0.5 : Number(numero.replace(',', '.')), unidad: corta ?? unidad };
}

/** «latas» es «lata». */
const enUno = (unidad) => unidad.replace(/^unidades$/i, 'unidad').replace(/s$/i, '');

function escribir(valor, unidad) {
  const uno = enUno(unidad);
  const varios = uno === 'unidad' ? 'unidades' : `${uno}s`;
  const numero = valor === 0.5 ? '½' : String(Math.round(valor * 1000) / 1000).replace('.', ',');
  return `${numero} ${ENVASE.test(uno) ? (valor > 1 ? varios : uno) : unidad}`.trim();
}

/** Escrita siempre igual: «2kilos» es «2 kg». Una sola unidad no se dice. */
export function leerCantidad(texto) {
  const medida = medir(texto);
  if (!medida) return texto.trim();
  return medida.valor === 0 || (medida.valor === 1 && !medida.unidad) ? '' : escribir(medida.valor, medida.unidad);
}

/** Lo que hacen los botones − y +. `sentido` es -1 o 1. */
export function sumarCantidad(cantidad, sentido) {
  if (!cantidad.trim()) return sentido > 0 ? '2' : '';
  const medida = medir(cantidad);
  if (!medida) return cantidad;
  const nuevo = medida.valor + sentido * ({ g: 100, ml: 100, cl: 10 }[medida.unidad] ?? 1);
  if (nuevo > 0) return leerCantidad(escribir(nuevo, medida.unidad));
  return medida.unidad ? cantidad : '';
}

// --- Multiplicar lo que lleva un plato, para más o menos personas ---

const FRACCIONES = { '¼': 0.25, '½': 0.5, '¾': 0.75, '1/4': 0.25, '1/2': 0.5, '3/4': 0.75, '1/3': 1 / 3, '2/3': 2 / 3 };
const NUMERO = `\\d{1,4}(?:[.,]\\d{1,3})?|½`;
const ALGUNO = `[1-3]/[2-4]|[¼¾]|${NUMERO}`;
const EN_LETRA = Object.keys(NUMEROS).join('|');
const CON_MEDIDA = new RegExp(`^(${ALGUNO}|${EN_LETRA})\\s*(${UNIDAD})(?![\\p{L}\\d])`, 'iu');
const MEDIDA_DETRAS = new RegExp(`^(.*\\p{L}.*?[\\s:(])(${ALGUNO})\\s*(${UNIDAD})(\\.?\\)?)$`, 'iu');
const ENTRE_DOS = /^(\d{1,3})(\s*[-–]\s*|\s+[oa]\s+)(\d{1,3})(?=\s+\p{L})/iu;
const SUELTAS = new RegExp(`^(${ALGUNO}|${EN_LETRA})\\s+(?!(?:en|poco|poquito|pel[ií]n|up)(?:\\s|$))(\\p{L}.*)$`, 'iu');
const POR = /^(.*\p{L}.*?\s*[x×(]\s?)(\d{1,3})(?=\)?$)/iu;

const valorDe = (numero) => {
  const n = NUMEROS[numero.toLowerCase()] ?? numero;
  return FRACCIONES[n] ?? Number(n.replace(',', '.'));
};
/** Lo que se cuenta, de medio en medio y hacia arriba: que no falte. Al casi entero no se le suma otro medio. */
const aMedios = (valor) => Math.max(0.5, Math.ceil(valor * 2 - 0.05) / 2);
const enCifras = (valor) => (valor === 0.5 ? '½' : String(valor).replace('.', ','));

const NO_CONCUERDA = /^(?:de|del|al|a|con|sin|en|para|por|tipo|y|o|muy|bien|más|poco)$/i;
const enPlural = (palabra) => palabra
  .replace(/([áéíó])n$/i, (_, vocal) => `${{ á: 'a', é: 'e', í: 'i', ó: 'o' }[vocal.toLowerCase()]}n`)
  .replace(/z$/i, 'c').replace(/([aeiouáéó])$/i, '$1s').replace(/([cdlnr])$/i, '$1es');
const enSingularDe = (palabra) => palabra
  .replace(/([io])nes$/i, (_, vocal) => `${{ i: 'í', o: 'ó' }[vocal.toLowerCase()]}n`)
  .replace(/([aeiou])ces$/i, '$1z').replace(/([aeiouáéíóú][dlnr])es$/i, '$1').replace(/([aeiou])s$/i, '$1');

/** «cebolla morada de Ana» con 3 es «cebollas moradas de Ana». */
function concordar(nombre, antes, ahora) {
  if (antes > 1 === ahora > 1) return nombre;
  const palabras = nombre.split(' ');
  const corte = palabras.findIndex((p) => NO_CONCUERDA.test(p) || !/^\p{L}+$/u.test(p));
  return palabras.map((p, i) => (corte >= 0 && i >= corte ? p : ahora > 1 ? enPlural(p) : enSingularDe(p))).join(' ');
}

function medida(numero, unidad, veces) {
  const { unidad: corta } = medir(`1 ${unidad}`);
  const valor = valorDe(numero) * veces;
  if (!UNIDADES[corta]) return escribir(aMedios(valor), corta);
  const [mayor, cuantas] = MAYORES[corta] ?? [];
  if (mayor && valor >= cuantas) return escribir(Math.round(valor / cuantas * 100) / 100, mayor);
  if (!mayor) return valor < 1 && { kg: 'g', l: 'ml' }[corta] && valor !== 0.5 ? medida(String(valor * 1000), { kg: 'g', l: 'ml' }[corta], 1) : escribir(Math.round(valor * 100) / 100, corta);
  return escribir(valor >= 100 ? Math.round(valor / 5) * 5 : Math.max(1, Math.round(valor)), corta);
}

/** «200 g de chorizo», para el doble, es «400 g de chorizo». Lo que no lleva cantidad, como «sal», se queda igual. */
export function multiplicar(ingrediente, veces) {
  const limpio = sinAdornos(ingrediente);
  if (!limpio || veces === 1) return ingrediente;
  const donde = ingrediente.indexOf(limpio);
  const cuantos = (numero) => aMedios(valorDe(numero) * veces);
  const contar = (numero) => enCifras(cuantos(numero));
  const [cambiado] = [
    [ENTRE_DOS, (_, uno, y, otro) => contar(uno) + y + contar(otro)],
    [CON_MEDIDA, (_, numero, unidad) => medida(numero, unidad, veces)],
    [MEDIDA_DETRAS, (_, antes, numero, unidad, despues) => antes + medida(numero, unidad, veces) + despues],
    [SUELTAS, (_, numero, nombre) => `${contar(numero)} ${concordar(nombre, valorDe(numero), cuantos(numero))}`],
    [POR, (_, antes, numero) => antes + contar(numero)],
  ].filter(([forma]) => forma.test(limpio)).map(([forma, hacer]) => limpio.replace(forma, hacer));
  return cambiado === undefined ? ingrediente : ingrediente.slice(0, donde) + cambiado + ingrediente.slice(donde + limpio.length);
}

/** Para comprar, lo que se cuenta tiene que ser entero: 1,5 cebollas son 2. */
export function enteras(cantidad) {
  const m = medir(cantidad);
  if (!m || Number.isInteger(m.valor) || !(m.unidad === '' || ENVASE.test(enUno(m.unidad))) || /^docena$/i.test(enUno(m.unidad))) return cantidad;
  return leerCantidad(escribir(Math.ceil(m.valor), m.unidad));
}

const MAYORES = { g: ['kg', 1000], ml: ['l', 1000], cl: ['l', 100] };

/** Suma dos cantidades de lo mismo: «500 g» y «1 kg» son «1,5 kg». Las que no se pueden sumar van las dos. */
export function juntarCantidades(una = '', otra = '') {
  if (!una || !otra) return una || otra;
  const medidas = [medir(una), medir(otra)];
  const enMayor = medidas.map((m) => {
    const [unidad, cuantas] = MAYORES[m?.unidad] ?? [];
    return unidad ? { valor: m.valor / cuantas, unidad } : m;
  });
  for (const [a, b] of [medidas, enMayor]) {
    if (a && b && enUno(a.unidad) === enUno(b.unidad)) return escribir(a.valor + b.valor, a.unidad);
  }
  return una === otra ? una : `${una} y ${otra}`;
}

/**
 * Lo que falta para llegar a una cantidad si ya se tiene otra: de «5» a quien tiene «2», «3»; vacío si no falta
 * nada. Si no se pueden comparar, falta toda. Lo que no lleva cantidad es una unidad.
 */
export function restarCantidades(una, otra = '') {
  const [a, b] = [una || '1', otra || '1'].map((cantidad) => {
    const m = medir(cantidad);
    const [unidad, cuantas] = MAYORES[m?.unidad] ?? [];
    return unidad ? { valor: m.valor / cuantas, unidad } : m;
  });
  if (!a || !b || enUno(a.unidad) !== enUno(b.unidad)) return una === otra ? '' : una || '1';
  const falta = Math.round((a.valor - b.valor) * 1000) / 1000;
  if (falta <= 0) return '';
  const menor = falta < 1 && { kg: 'g', l: 'ml' }[a.unidad];
  return menor ? escribir(falta * 1000, menor) : escribir(falta, a.unidad);
}

/** Para enseñarla: «×2», «1,5 kg». */
export const verCantidad = (cantidad) => (/^\d+$/.test(cantidad) ? `×${cantidad}` : cantidad);

// El precio es del conjunto si es un envase o se han juntado medidas incompatibles.
const precioDelConjunto = (unidad) => ['g', 'ml', 'cl'].includes(unidad) || /(^| )y /.test(unidad);

/** De qué es el precio que se apunta. Con gramos o mililitros, el de todo; así viene en el envase. */
export function precioDe(cantidad) {
  const { valor = 1, unidad = '' } = medir(cantidad) ?? {};
  if (unidad === 'kg') return 'Precio por kilo (€)';
  if (unidad === 'l') return 'Precio por litro (€)';
  return valor === 1 || precioDelConjunto(unidad) ? 'Precio (€)' : 'Precio de cada uno (€)';
}

/** Lo que cuesta un artículo, contando su cantidad. */
export function importe({ precio, cantidad }) {
  const { valor = 1, unidad = '' } = medir(cantidad) ?? {};
  const centimos = Math.round(precio * 100);
  const milesimas = precioDelConjunto(unidad) ? 1000 : Math.round((valor || 1) * 1000);
  return Math.round(centimos * milesimas / 1000) / 100;
}

// --- Lo que se manda desde otra aplicación con «Compartir» ---

/** Un producto de una tienda: su nombre, sin el de la tienda, y su enlace. */
export function leerCompartido({ titulo = '', texto = '', enlace = '' }) {
  const direccion = [enlace, texto, titulo].map((t) => t.match(/https?:\/\/\S+/)?.[0]).find(Boolean) ?? '';
  const [entero] = [titulo, texto].map((t) => t.replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const [primero = ''] = (entero ?? '').split(/ [|·–—:-] /);
  return { texto: (primero.length > 3 ? primero : entero ?? '').slice(0, 200), nota: direccion.slice(0, 1000) };
}

// --- Dinero ---

const moneda = new Intl.NumberFormat('es-ES', {
  style: 'currency', currency: 'EUR', useGrouping: 'always', trailingZeroDisplay: 'stripIfInteger',
});
export const euros = (importe) => moneda.format(importe);

/** Suma en céntimos, para que 0,1 + 0,2 sean 0,3. */
export const sumar = (importes) => importes.reduce((total, n) => total + Math.round(n * 100), 0) / 100;
