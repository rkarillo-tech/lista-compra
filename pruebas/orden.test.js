import assert from 'node:assert/strict';
import test from 'node:test';
import { sitioDe } from '../js/habituales.js';
import { colocar, porOrden } from '../js/orden.js';

const crear = (...textos) => ({
  articulos: Object.fromEntries(textos.map((texto, i) => [texto, { lista: 'm', texto, creado: 1e12 + i }])),
  habituales: {},
});
const ver = (datos) => Object.entries(datos.articulos).filter(([, a]) => a.lista === 'm').sort(porOrden).map(([id]) => id).join('');

test('sin mover nada, van según se añaden', () => assert.equal(ver(crear('a', 'b', 'c')), 'abc'));

test('se puede llevar arriba, abajo y en medio', () => {
  const datos = crear('a', 'b', 'c', 'd');
  colocar(datos, 'c', null);
  assert.equal(ver(datos), 'cabd');
  colocar(datos, 'c', 'd');
  assert.equal(ver(datos), 'abdc');
  colocar(datos, 'a', 'b');
  assert.equal(ver(datos), 'badc');
});

test('lo que se añade después de ordenar queda al final', () => {
  const datos = crear('a', 'b', 'c');
  colocar(datos, 'a', 'c');
  datos.articulos.z = { lista: 'm', texto: 'z', creado: 1e12 + 5000 };
  assert.equal(ver(datos), 'bcaz');
});

test('no toca otras listas', () => {
  const datos = crear('a', 'b');
  datos.articulos.x = { lista: 'f', texto: 'x', creado: 1 };
  colocar(datos, 'b', null);
  assert.deepEqual(datos.articulos.x, { lista: 'f', texto: 'x', creado: 1 });
});

test('dos artículos con el mismo sitio se pueden separar', () => {
  const datos = crear('a', 'b', 'c');
  for (const id of 'ab') datos.articulos[id].orden = 1e12;
  colocar(datos, 'c', 'a');
  assert.equal(ver(datos), 'acb');
});

test('mover muchas veces siempre deja justo el orden pedido', () => {
  const datos = crear(...'abcdefgh');
  datos.habituales.h = { lista: 'm', texto: 'ausente', orden: 1e12 + 3.5, comprado: 1 };
  let fila = [...'abcdefgh'];
  let azar = 7;
  const al = (n) => (azar = (azar * 48271) % 2147483647) % n;
  for (let i = 0; i < 3000; i++) {
    // La mitad de las veces se insiste en el mismo hueco, que es como se agota.
    const id = i % 2 ? fila[al(8)] : fila[2];
    fila = fila.filter((x) => x !== id);
    const tras = i % 2 ? al(8) : 1;
    colocar(datos, id, fila[tras - 1] ?? null);
    fila.splice(tras, 0, id);
    assert.equal(ver(datos), fila.join(''), `paso ${i}`);
  }
  assert.ok(Object.values(datos.articulos).every((a) => a.orden > 0 && a.orden < 1e12 + 1e5), 'nada se va al futuro');
});

test('el recorrido se recuerda: lo habitual guarda su sitio, también al recolocar', () => {
  const datos = crear('pan', 'leche', 'sal');
  datos.habituales = { h: { lista: 'm', texto: 'Leche', comprado: 1 }, otra: { lista: 'f', texto: 'Leche', comprado: 1 } };
  colocar(datos, 'leche', null);
  assert.equal(sitioDe(datos.habituales, 'm', 'leche'), datos.articulos.leche.orden);
  assert.equal(sitioDe(datos.habituales, 'f', 'leche'), undefined);
});
