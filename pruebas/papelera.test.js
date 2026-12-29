import assert from 'node:assert/strict';
import test from 'node:test';
import { FUTURAS, vacio } from '../js/fusion.js';
import { PLATOS, masDias } from '../js/menu.js';
import { DIAS, apuntar, revisar } from '../js/papelera.js';

const DIA = 24 * 60 * 60_000;
const AHORA = 1_800_000_000_000;
const datos = (cambios = {}) => ({
  ...vacio(),
  listas: { m: { nombre: 'Mercado', creada: 1 }, mod: { nombre: 'Barbacoa', modelo: true }, r: { nombre: 'Regalos', futura: true, candado: 'c1.x', cerrada: 'uno' } },
  articulos: { pan: { lista: 'm', texto: 'Pan' }, sal: { lista: 'm', texto: 'Sal', hecho: true }, viaje: { lista: FUTURAS, texto: 'Viaje', hecho: true }, hielo: { lista: 'mod', texto: 'Hielo' } },
  menu: { sopa: { texto: 'Sopa', dia: '2026-12-29' } },
  ...cambios,
});
const sin = (mapa, ...ids) => Object.fromEntries(Object.entries(mapa).filter(([id]) => !ids.includes(id)));
const tirar = (despues, antes = datos(), papelera = []) => revisar(apuntar(papelera, antes, despues, AHORA), despues, AHORA);
const ids = (papelera) => papelera.map((e) => `${e.tipo} ${e.id}`).sort();

test('entra lo que se quita, pero no lo que ya se ha comprado ni lo de una lista modelo', () => {
  assert.deepEqual(ids(tirar(datos({ articulos: {}, menu: {} }))), ['articulo pan', 'articulo viaje', 'plato sopa']);
  // Lo ha comprado otra persona: aquí no estaba marcado, pero llega apuntado para sugerirlo.
  assert.deepEqual(tirar(datos({ articulos: sin(datos().articulos, 'pan'), habituales: { h: { lista: 'm', texto: 'pan', comprado: 5 } } })), []);
});

test('una lista entera es una sola cosa, con lo suyo dentro', () => {
  const [lista, ...mas] = tirar(datos({ listas: sin(datos().listas, 'm'), articulos: sin(datos().articulos, 'pan', 'sal') }));
  assert.deepEqual([mas, lista.registro.nombre, Object.keys(lista.articulos)], [[], 'Mercado', ['pan', 'sal']]);
  // La de «Varios» no desaparece: se oculta.
  const oculta = datos({ listas: { ...datos().listas, [FUTURAS]: { nombre: 'Varios', oculta: true } }, articulos: sin(datos().articulos, 'viaje') });
  assert.deepEqual(ids(tirar(oculta)), [`lista ${FUTURAS}`]);
});

test('sale lo que vuelve a estar y lo de hace más de 30 días', () => {
  const papelera = tirar(datos({ articulos: {}, menu: {} }));
  assert.deepEqual(ids(revisar(papelera, datos({ menu: {} }), AHORA)), ['plato sopa']);
  assert.equal(revisar(papelera, datos({ articulos: {}, menu: {} }), AHORA + DIAS * DIA).length, 3);
  assert.deepEqual(revisar(papelera, datos({ articulos: {}, menu: {} }), AHORA + DIAS * DIA + 1), []);
});

test('si una lista eliminada vuelve con solo una parte, lo demás sigue en la papelera', () => {
  const antes = datos();
  const papelera = tirar(datos({ listas: sin(antes.listas, 'm'), articulos: sin(antes.articulos, 'pan', 'sal') }));
  assert.deepEqual(ids(revisar(papelera, datos({ articulos: { sal: antes.articulos.sal } }), AHORA)), ['articulo pan']);
});

test('si otra persona esconde algo en una lista con contraseña, aquí no queda en la papelera', () => {
  const listas = { ...datos().listas, r: { ...datos().listas.r, cerrada: 'dos' } };
  assert.deepEqual(tirar(datos({ listas, articulos: sin(datos().articulos, 'viaje') })), []);
});

test('lo borrado de una lista a la que otra persona pone contraseña se quita', () => {
  const papelera = tirar(datos({ articulos: sin(datos().articulos, 'pan') }));
  const listas = { ...datos().listas, m: { nombre: 'Mercado', candado: 'c1.y', cerrada: 'tres' } };
  assert.deepEqual([papelera.length, revisar(papelera, datos({ listas, articulos: {} }), AHORA)], [1, []]);
});

test('los platos que se olvidan por antiguos no van a la papelera, y los que se quitan sí', () => {
  const menu = Object.fromEntries(Array.from({ length: PLATOS + 1 }, (_, i) => [`p${i}`, { texto: 'Plato', dia: masDias('2025-01-01', i) }]));
  assert.deepEqual(tirar(datos({ menu: sin(menu, 'p0') }), datos({ menu })), []);
  assert.deepEqual(ids(tirar(datos({ menu: sin(menu, 'p7') }), datos({ menu }))), ['plato p7']);
});

test('no crece sin fin: se queda con lo último', () => {
  const papelera = Array.from({ length: 400 }, (_, i) => ({ tipo: 'plato', id: `v${i}`, cuando: AHORA - i, registro: { texto: 'x', dia: '2026-01-01' } }));
  const quedan = revisar(papelera, datos(), AHORA);
  assert.deepEqual([quedan.length, quedan[0].id], [300, 'v0']);
});
