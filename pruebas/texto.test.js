import assert from 'node:assert/strict';
import test from 'node:test';
import { euros, importe, juntarCantidades, leerCantidad, leerCompartido, leerPrecio, lineas, precioDe, separar, sumar, sumarCantidad, verCantidad } from '../js/texto.js';

test('cada línea es un artículo, sin viñetas ni números de orden', () => {
  assert.deepEqual(lineas('Leche\r\n\r\n - Pan\n• Huevos\n* Sal\n1. Arroz\n2) Café\n- [ ] Té\n[x] Miel\n✅Atún\n*Vino*\n-----\n'), [
    'Leche', 'Pan', 'Huevos', 'Sal', 'Arroz', 'Café', 'Té', 'Miel', 'Atún', 'Vino',
  ]);
});

test('las cantidades se respetan', () => {
  assert.deepEqual(lineas('2 kg de naranjas\n1.5 l de leche\n6 huevos\n12 rollos'), ['2 kg de naranjas', '1.5 l de leche', '6 huevos', '12 rollos']);
});

test('al copiar varios mensajes de WhatsApp se quita quién lo dijo y cuándo', () => {
  assert.deepEqual(
    lineas('[26/12/26, 10:31:05] Ana: Leche\n\u200E[10:32, 26/12/2026] Luis P.: Pan\n[26/12, 9:05 p. m.] +34 600 00 00 00: - Huevos\nSal: fina'),
    ['Leche', 'Pan', 'Huevos', 'Sal: fina'],
  );
});

test('entiende los precios como se escriben aquí', () => {
  const casos = { '60': 60, '59,99': 59.99, '59.99': 59.99, ' 60 € ': 60, '1.200': 1200, '1.234,50': 1234.5, '1200,5': 1200.5, '20 euros': 20, 0: 0 };
  for (const [texto, precio] of Object.entries(casos)) assert.equal(leerPrecio(texto), precio, texto);
  assert.equal(leerPrecio('  '), undefined);
  for (const mal of ['caro', '10-20', '1,2345', ',', '-5', 'unos 60']) assert.ok(Number.isNaN(leerPrecio(mal)), mal);
});

test('el total no arrastra decimales raros', () => {
  assert.equal(sumar([0.1, 0.2]), 0.3);
  assert.equal(sumar([]), 0);
  assert.equal(euros(60).replace(/\s/g, ' '), '60 €');
  assert.equal(euros(1259.99).replace(/\s/g, ' '), '1.259,99 €');
  assert.equal(euros(59.9).replace(/\s/g, ' '), '59,90 €');
});

test('separa la cantidad de lo que se escribe', () => {
  const casos = {
    '2 leches': ['2', 'Leches'], '2x leche': ['2', 'Leche'], 'leche x2': ['2', 'leche'], 'Leche (3)': ['3', 'Leche'], '12 rollos de papel': ['12', 'Rollos de papel'],
    '2 kg de naranjas': ['2 kg', 'Naranjas'], '500gr jamón': ['500 g', 'Jamón'], '1,5 l de caldo': ['1,5 l', 'Caldo'], '1.5 kilos de carne': ['1,5 kg', 'Carne'],
    'medio kilo de gambas': ['½ kg', 'Gambas'], 'Una docena de huevos': ['1 docena', 'Huevos'], '2 latas de atún': ['2 latas', 'Atún'], '3 unidades de pan': ['3 unidades', 'Pan'],
    '1 lechuga': ['', 'Lechuga'], '2 bolsas de basura': ['2', 'Bolsas de basura'], '2 bolsas de patatas': ['2 bolsas', 'Patatas'],
  };
  for (const [escrito, [cantidad, texto]] of Object.entries(casos)) assert.deepEqual(separar(escrito), { cantidad, texto }, escrito);
});

test('no toma por cantidad lo que es parte del nombre', () => {
  for (const nombre of ['Leche', '7 Up', 'Champú 3 en 1', '3 en 1', 'Coca-Cola 2 l', '0 % grasa', '25 de diciembre', '100 Montaditos', 'Aceite 0,4', 'una pizza', '2']) {
    assert.deepEqual(separar(nombre), { cantidad: '', texto: nombre }, nombre);
  }
});

test('la cantidad se escribe siempre igual', () => {
  const casos = { 2: '2', '2kilos': '2 kg', ' 1,50 KG ': '1,5 kg', '0.5 kg': '½ kg', 1: '', 0: '', '': '', '2 lata': '2 latas', '1 latas': '1 lata', 'un poco': 'un poco', '3 de las grandes': '3 de las grandes' };
  for (const [escrita, bien] of Object.entries(casos)) assert.equal(leerCantidad(escrita), bien, escrita);
  assert.deepEqual(['2', '2 kg', 'un poco'].map(verCantidad), ['×2', '2 kg', 'un poco']);
});

test('los botones − y + suben y bajan según la medida', () => {
  const casos = { '': ['2', ''], 2: ['3', ''], 3: ['4', '2'], '1 kg': ['2 kg', '1 kg'], '½ kg': ['1,5 kg', '½ kg'], '200 g': ['300 g', '100 g'], '1 lata': ['2 latas', '1 lata'], 'un poco': ['un poco', 'un poco'] };
  for (const [antes, [mas, menos]] of Object.entries(casos)) assert.deepEqual([sumarCantidad(antes, 1), sumarCantidad(antes, -1)], [mas, menos], antes);
});

test('el importe cuenta la cantidad, y se dice de qué es el precio', () => {
  const casos = [['', 1.2, 'Precio (€)'], ['3', 3.6, 'Precio de cada uno (€)'], ['3 latas', 3.6, 'Precio de cada uno (€)'], ['1,5 kg', 1.8, 'Precio por kilo (€)'], ['½ l', 0.6, 'Precio por litro (€)'], ['500 g', 1.2, 'Precio (€)'], ['un poco', 1.2, 'Precio (€)']];
  for (const [cantidad, total, rotulo] of casos) {
    assert.equal(importe({ precio: 1.2, cantidad }), total, cantidad);
    assert.equal(precioDe(cantidad), rotulo, cantidad);
  }
  assert.equal(importe({ precio: 0.1, cantidad: '3' }), 0.3);
  assert.equal(importe({ precio: 5 }), 5);
});

test('de lo compartido se queda con el producto y su enlace', () => {
  const url = 'https://tienda.es/p/1?x=2';
  assert.deepEqual(leerCompartido({ titulo: 'Taladro GSR-12 : Amazon.es: Bricolaje', texto: url }), { texto: 'Taladro GSR-12', nota: url });
  assert.deepEqual(leerCompartido({ titulo: 'Botas de lluvia | Zapatería', enlace: url }), { texto: 'Botas de lluvia', nota: url });
  assert.deepEqual(leerCompartido({ texto: `Mira qué lámpara ${url}` }), { texto: 'Mira qué lámpara', nota: url });
  assert.deepEqual(leerCompartido({ texto: url }), { texto: '', nota: url });
  assert.deepEqual(leerCompartido({ texto: 'Comprar pan' }), { texto: 'Comprar pan', nota: '' });
  assert.deepEqual(leerCompartido({}), { texto: '', nota: '' });
  assert.deepEqual(leerCompartido({ texto: 'javascript:alert(1)' }).nota, '');
});

test('las cantidades de lo mismo se suman', () => {
  const casos = [['2', '3', '5'], ['500 g', '1 kg', '1,5 kg'], ['200 g', '300 g', '500 g'], ['1 lata', '2 latas', '3 latas'], ['½ kg', '½ kg', '1 kg'],
    ['50 cl', '1 l', '1,5 l'], ['', '2', '2'], ['2 kg', '', '2 kg'], ['', '', ''], ['2', '500 g', '2 y 500 g'], ['un poco', 'un poco', 'un poco']];
  for (const [a, b, suma] of casos) assert.equal(juntarCantidades(a, b), suma, `${a} + ${b}`);
});

test('una cantidad que no se puede sumar no multiplica el precio', () => {
  for (const cantidad of ['500 g y 2', '2 y 500 g', '3 latas y 1 kg']) {
    assert.equal(importe({ precio: 2, cantidad }), 2);
    assert.equal(precioDe(cantidad), 'Precio (€)');
  }
});

test('el medio céntimo se redondea hacia arriba aunque el precio no sea exacto en binario', () => {
  assert.equal(importe({ precio: 2.55, cantidad: '½ kg' }), 1.28);
  assert.equal(importe({ precio: 1.15, cantidad: '1,5 l' }), 1.73);
});
