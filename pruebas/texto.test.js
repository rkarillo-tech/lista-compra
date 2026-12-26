import assert from 'node:assert/strict';
import test from 'node:test';
import { euros, leerPrecio, lineas, sumar } from '../js/texto.js';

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
