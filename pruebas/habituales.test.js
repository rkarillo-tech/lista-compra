import assert from 'node:assert/strict';
import test from 'node:test';
import { FUTURAS } from '../js/fusion.js';
import { recordar, sugerir } from '../js/habituales.js';

const datos = {
  listas: { m: { nombre: 'Mercadona' }, f: { nombre: 'Farmacia' } },
  articulos: {},
  habituales: {
    1: { lista: 'm', texto: 'Leche', comprado: 1 },
    2: { lista: 'm', texto: 'Lentejas', comprado: 5 },
    3: { lista: 'f', texto: 'Leche corporal', comprado: 9 },
    4: { lista: 'm', texto: '2 kg de naranjas', comprado: 3 },
    5: { lista: 'm', texto: 'Café', comprado: 2 },
    6: { lista: 'm', texto: 'Café de leche', comprado: 8 },
  },
};
const con = (articulos) => ({ ...datos, articulos });

test('sugiere primero lo de esta lista y lo que empieza así', () => {
  assert.deepEqual(sugerir(datos, 'm', 'le'), ['Lentejas', 'Leche', 'Café de leche', 'Leche corporal']);
  assert.equal(sugerir(datos, 'f', 'le')[0], 'Leche corporal');
});

test('no hacen falta tildes ni mayúsculas, y vale cualquier palabra', () => {
  assert.deepEqual(sugerir(datos, 'm', 'CAFE'), ['Café de leche', 'Café']);
  assert.deepEqual(sugerir(datos, 'm', 'nar'), ['2 kg de naranjas']);
  assert.deepEqual(sugerir(datos, 'm', 'aranjas'), []);
});

test('sin escribir nada no sugiere', () => {
  assert.deepEqual(sugerir(datos, 'm', ''), []);
  assert.deepEqual(sugerir(datos, 'm', '  '), []);
});

test('no sugiere lo que ya está por comprar en esa lista', () => {
  const conLeche = con({ a: { lista: 'm', texto: 'leche', creado: 1 } });
  assert.equal(sugerir(conLeche, 'm', 'le').includes('Leche'), false);
  assert.equal(sugerir(conLeche, 'f', 'le').includes('Leche'), true);
});

test('también sugiere lo marcado que aún no se ha quitado, una sola vez', () => {
  const marcado = con({
    a: { lista: 'm', texto: 'Lejía', creado: 1, hecho: true },
    b: { lista: 'm', texto: 'leche', creado: 1, hecho: true },
    c: { lista: FUTURAS, texto: 'Lechera', creado: 1 },
  });
  const nombres = sugerir(marcado, 'm', 'le', 10);
  assert.ok(nombres.includes('Lejía'));
  assert.equal(nombres.filter((n) => n.toLowerCase() === 'leche').length, 1);
  assert.equal(nombres.includes('Lechera'), false);
});

test('comprar lo mismo otra vez no lo repite', () => {
  const h = {};
  recordar(h, 'a', { texto: 'Leche', lista: 'm' }, 1);
  recordar(h, 'b', { texto: ' leche', lista: 'm', nota: 'fuera', foto: 'x', orden: 7 }, 2);
  assert.deepEqual(h, { a: { texto: ' leche', lista: 'm', orden: 7, comprado: 2 } });
  recordar(h, 'c', { texto: 'Leche', lista: 'f' }, 3);
  assert.equal(Object.keys(h).length, 2, 'cada tienda tiene su recorrido');
  assert.deepEqual(sugerir({ articulos: {}, habituales: h }, 'f', 'le'), ['Leche']);
});

test('corregir el nombre de un artículo olvida el que estaba mal', () => {
  const h = {};
  recordar(h, 'a', { texto: 'Lehce', lista: 'm' }, 1);
  recordar(h, 'a', { texto: 'Leche', lista: 'm' }, 2);
  assert.deepEqual(Object.values(h).map((x) => x.texto), ['Leche']);
});

test('se olvida lo más antiguo para que el archivo no crezca sin fin', () => {
  const h = {};
  for (let i = 0; i < 520; i++) recordar(h, `id${i}`, { texto: `Cosa ${i}`, lista: 'm' }, i);
  assert.equal(Object.keys(h).length, 500);
  assert.equal(h.id19, undefined);
  assert.ok(h.id20 && h.id519);
});
