import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { euros, importe, leerPrecio, separar, verCantidad } from '../js/texto.js';

const pagina = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const sinEspacios = (texto) => texto.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const ejemplos = (id) => [...pagina.split(`id="${id}"`)[1].split('</dl>')[0].matchAll(/<dt>(.*?)<\/dt><dd>(.*?)<\/dd>/g)].map(([, a, b]) => [sinEspacios(a), sinEspacios(b)]);

test('los ejemplos de la ayuda son lo que hace la aplicación', () => {
  const cantidades = ejemplos('ejemplos-cantidad');
  assert.ok(cantidades.length >= 3);
  for (const [escrito, queda] of cantidades) {
    const { texto, cantidad } = separar(escrito);
    assert.equal(sinEspacios(`${texto} ${verCantidad(cantidad)}`), queda);
  }
  const precios = ejemplos('ejemplos-precio');
  assert.ok(precios.length >= 2);
  for (const [escrito, queda] of precios) {
    const [, cantidad, precio] = escrito.match(/, (.+) a (.+)$/);
    assert.equal(sinEspacios(euros(importe({ cantidad, precio: leerPrecio(precio) }))), queda);
  }
});
