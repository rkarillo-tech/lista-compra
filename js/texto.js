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

const moneda = new Intl.NumberFormat('es-ES', {
  style: 'currency', currency: 'EUR', useGrouping: 'always', trailingZeroDisplay: 'stripIfInteger',
});
export const euros = (importe) => moneda.format(importe);

/** Suma en céntimos, para que 0,1 + 0,2 sean 0,3. */
export const sumar = (importes) => importes.reduce((total, n) => total + Math.round(n * 100), 0) / 100;
