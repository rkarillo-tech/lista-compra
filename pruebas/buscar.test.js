import assert from 'node:assert/strict';
import test from 'node:test';
import { buscar } from '../js/buscar.js';

const listas = [
  { nombre: 'Mercadona', articulos: [{ texto: 'Tomates' }, { texto: 'Leche', hecho: true }, { texto: 'Café molido', nota: 'El de la leche fría' }, { texto: 'Leche de avena' }] },
  { nombre: 'Viajes', articulos: [{ texto: 'Maleta', 'parte:a': '✓ Cargador del móvil' }] },
  { nombre: 'Vacía', articulos: [] },
];
const hallar = (texto) => buscar(listas, texto).map(({ lista, articulos }) => `${lista.nombre}: ${articulos.map((a) => a.texto).join(', ')}`);

test('busca en todas las listas sin mirar tildes, mayúsculas ni plurales, y a medio escribir', () => {
  assert.deepEqual(hallar('tomate'), ['Mercadona: Tomates']);
  assert.deepEqual(hallar('TOMATES'), ['Mercadona: Tomates']);
  assert.deepEqual(hallar('maletas'), ['Viajes: Maleta']);
  assert.deepEqual(hallar('caf'), ['Mercadona: Café molido']);
  assert.deepEqual(hallar('molido cafe'), ['Mercadona: Café molido']);
  assert.deepEqual(hallar('ate'), []); // A mitad de palabra, no.
  assert.deepEqual([hallar(''), hallar('  '), hallar('-')], [[], [], []]);
});

test('mira también la nota y lo que incluye, pero antes va el nombre y lo que está por comprar', () => {
  assert.deepEqual(hallar('leche'), ['Mercadona: Leche de avena, Leche, Café molido']);
  assert.deepEqual(hallar('movil'), ['Viajes: Maleta']);
});
