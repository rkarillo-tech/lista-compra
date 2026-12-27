import assert from 'node:assert/strict';
import test from 'node:test';
import { cerrar, claveDe, nuevoCandado } from '../js/candado.js';
import { escribirCopia, leerCopia, loQueFalta } from '../js/copia.js';
import { FUTURAS, escribirArchivo, vacio } from '../js/fusion.js';

const datos = () => ({
  listas: { m: { nombre: 'Mercadona', creada: 1, color: 'verde' }, v: { nombre: 'Viajes', creada: 2, futura: true }, k: { nombre: 'Maleta', creada: 3, modelo: true } },
  articulos: {
    leche: { lista: 'm', texto: 'Leche', creado: 1 }, pan: { lista: 'm', texto: 'Pan', creado: 2 },
    maleta: { lista: 'v', texto: 'Maleta', foto: 'f1', creado: 3 }, taladro: { lista: FUTURAS, texto: 'Taladro', creado: 4 }, cepillo: { lista: 'k', texto: 'Cepillo', creado: 5 },
  },
  habituales: { cafe: { lista: 'm', texto: 'Café', comprado: 1 } },
  menu: { sopa: { dia: '2026-12-28', momento: 'cena', texto: 'Sopa', creado: 4 } },
});
const ida = (d, fotos = {}) => leerCopia(escribirCopia(d, fotos, new Date('2026-12-27T10:00:00Z')).join(''));
const resumen = (grupos) => grupos.map((g) => [g.nombre, g.tipo, g.cuantos, g.eliminada, g.conviene].join(' '));
let n = 0;
const falta = (copia, d) => loQueFalta(copia.datos, d, () => `nuevo${++n}`);

test('una copia se vuelve a leer igual, con sus fotos', () => {
  const copia = ida(datos(), { f1: 'AAAA', f2: 'BBBB' });
  assert.deepEqual(copia.datos, datos());
  assert.deepEqual(copia.fotos, { f1: 'AAAA', f2: 'BBBB' });
  assert.equal(copia.fecha, Date.parse('2026-12-27T10:00:00Z'));
  assert.deepEqual(ida(vacio()).datos, vacio());
});

test('también vale un lista.json de GitHub, y otro archivo cualquiera no', () => {
  assert.deepEqual(leerCopia(escribirArchivo(datos(), 7)), { datos: datos(), fecha: null, fotos: {} });
  for (const malo of ['', 'hola', '{}', '[]', '{"listas":[]}']) assert.throws(() => leerCopia(malo), /no es una copia/);
});

test('si no se ha perdido nada, no falta nada', () => assert.deepEqual(falta(ida(datos()), datos()), []));

test('en un dispositivo vacío falta todo', () => {
  const grupos = falta(ida(datos()), vacio());
  assert.deepEqual(resumen(grupos), ['Varios futura 1 false true', 'Mercadona tienda 2 true true', 'Viajes futura 1 true true', 'Maleta modelo 1 true true', 'Menú menu 1 false true']);
  const mercadona = grupos.find((g) => g.id === 'm');
  assert.deepEqual(mercadona.lista, datos().listas.m);
  assert.deepEqual(Object.keys(mercadona.habituales), ['cafe']);
});

test('lo que ya no está en una lista que sigue se ofrece, pero sin marcar', () => {
  const ahora = datos();
  delete ahora.articulos.leche;
  ahora.articulos.pan.texto = 'Pan integral'; // Ha cambiado, pero está.
  const [grupo, ...mas] = falta(ida(datos()), ahora);
  assert.deepEqual([Object.keys(grupo.articulos), grupo.eliminada, grupo.conviene, grupo.lista, mas.length], [['leche'], false, false, undefined, 0]);
});

test('lo que se ha vuelto a añadir o se ha movido de lista no falta', () => {
  const ahora = datos();
  delete ahora.articulos.leche;
  ahora.articulos.otra = { lista: 'm', texto: 'leche', creado: 9 };
  ahora.articulos.taladro.lista = 'v';
  assert.deepEqual(falta(ida(datos()), ahora), []);
});

test('en otro dispositivo, las listas que se llaman igual son la misma', () => {
  const otro = { ...vacio(), listas: { z: { nombre: 'mercadona', creada: 9 } }, articulos: { x: { lista: 'z', texto: 'Pan', creado: 9 } } };
  const grupo = falta(ida(datos()), otro).find((g) => g.nombre === 'mercadona');
  assert.deepEqual([grupo.id, Object.keys(grupo.articulos), grupo.articulos.leche.lista], ['z', ['leche'], 'z']);
});

test('una lista con contraseña vuelve cerrada; si ahora hay otra cosa, vuelve aparte', async () => {
  const candado = nuevoCandado();
  const con = datos();
  con.listas.v.candado = candado;
  const cerrado = await cerrar(con, { [candado]: await claveDe(candado, 'secreta') });
  const copia = ida(cerrado);
  assert.ok(!escribirCopia(cerrado, {}).join('').includes('"Maleta",\n      "foto"'));
  assert.deepEqual(falta(copia, cerrado), []);
  const vuelve = falta(copia, vacio()).find((g) => g.nombre === 'Viajes');
  assert.deepEqual([vuelve.id, vuelve.cerrada, vuelve.conviene, vuelve.lista.cerrada], ['v', true, true, cerrado.listas.v.cerrada]);
  const aparte = falta(copia, con).find((g) => g.cerrada);
  assert.match(aparte.id, /^nuevo/);
  assert.deepEqual([aparte.nombre, aparte.lista.nombre, aparte.conviene], ['Viajes (copia)', 'Viajes (copia)', false]);
});

test('a una lista que ahora está cerrada no se le puede añadir lo de la copia', async () => {
  const candado = nuevoCandado();
  const ahora = datos();
  ahora.listas.v.candado = candado;
  const cerrado = await cerrar(ahora, { [candado]: await claveDe(candado, 'secreta') });
  const [grupo] = falta(ida(datos()), cerrado);
  assert.deepEqual([grupo.nombre, grupo.bloqueada, grupo.cuantos, grupo.articulos], ['Viajes', true, 1, undefined]);
});
