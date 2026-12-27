import assert from 'node:assert/strict';
import test from 'node:test';
import { PASILLOS, adivinar, agrupar, enOrden, pasilloDe } from '../js/pasillos.js';

test('adivina el pasillo, en singular o en plural y sin mirar tildes', () => {
  const casos = {
    fruta: ['Plátanos', 'platano', 'TOMATES', 'Limón', 'Judías verdes', 'Patatas'],
    pan: ['Pan de molde', 'Barra de pan', 'Magdalenas'],
    carne: ['Pechugas de pollo', 'Jamón serrano', 'Carne picada'],
    pescado: ['Merluza', 'Gambas', 'Atún fresco'],
    lacteos: ['Leche sin lactosa', 'Yogures de fresa', 'Huevos', 'Queso de cabra'],
    despensa: ['Arroz', 'Pan rallado', 'Tomate frito', 'Patatas fritas', 'Atún', 'Aceite de oliva', 'Nueces', 'nuez'],
    dulces: ['Galletas de chocolate', 'Café', 'Mermelada'],
    bebidas: ['Agua', 'Zumo de naranja', 'Coca-Cola', 'Cervezas'],
    congelados: ['Helado', 'Guisantes congelados', 'Pizza'],
    higiene: ['Papel higiénico', 'Pasta de dientes', 'Champú', 'Gel de ducha'],
    limpieza: ['Papel de cocina', 'Bolsas de basura', 'Sal para el lavavajillas', 'Detergente'],
    bebe: ['Pañales', 'Leche infantil'],
    mascotas: ['Pienso', 'Arena para gatos', 'Comida de perro'],
    otros: ['Tornillos', '', '¿?'],
  };
  for (const [pasillo, nombres] of Object.entries(casos)) for (const n of nombres) assert.equal(adivinar(n), pasillo, n);
});

test('el elegido a mano manda, si existe', () => {
  assert.equal(pasilloDe({ texto: 'Leche', pasillo: 'bebidas' }), 'bebidas');
  assert.equal(pasilloDe({ texto: 'Leche', pasillo: 'constructor' }), 'lacteos');
});

test('cada tienda tiene su orden, sin perder ni repetir pasillos', () => {
  assert.deepEqual(enOrden(), Object.keys(PASILLOS));
  const orden = enOrden('limpieza,pan,limpieza,noexiste');
  assert.deepEqual(orden.slice(0, 3), ['limpieza', 'pan', 'fruta']);
  assert.deepEqual([...orden].sort(), Object.keys(PASILLOS).sort());
});

test('agrupa solo en los pasillos que tienen algo, en el orden de la tienda', () => {
  const [leche, lejia, yogur] = ['Leche', 'Lejía', 'Yogur'].map((texto) => ({ texto }));
  assert.deepEqual(agrupar([leche, lejia, yogur], 'limpieza'), [['limpieza', [lejia]], ['lacteos', [leche, yogur]]]);
  assert.deepEqual(agrupar([]), []);
});
