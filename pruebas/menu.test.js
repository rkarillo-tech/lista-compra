import assert from 'node:assert/strict';
import test from 'node:test';
import { ajustar, diaDe, fechasSemana, leerIngredientes, lunesDe, masDias, nombreDia, nombreSemana, porComprar, porMomento, semanaDe, sugerirPlatos, textoMenu } from '../js/menu.js';

test('los días se suman bien, también en cambio de año, de mes y de hora', () => {
  assert.equal(masDias('2026-12-31', 1), '2027-01-01');
  assert.equal(masDias('2028-02-28', 1), '2028-02-29');
  assert.deepEqual(semanaDe('2027-03-22').slice(5), ['2027-03-27', '2027-03-28']);
  assert.equal(masDias('2027-03-28', 1), '2027-03-29');
  assert.equal(masDias('2026-10-25', 1), '2026-10-26');
});

test('la semana empieza en lunes', () => {
  assert.equal(lunesDe('2026-12-27'), '2026-12-21');
  assert.equal(lunesDe('2026-12-28'), '2026-12-28');
});

test('hoy es el día de aquí, no el de Londres', () => {
  assert.equal(diaDe(new Date(2026, 11, 28, 0, 5)), '2026-12-28');
  assert.equal(diaDe(new Date(2026, 11, 28, 23, 55)), '2026-12-28');
});

test('los nombres se leen como se dicen', () => {
  assert.equal(nombreDia('2026-12-28'), 'lunes 28');
  assert.equal(nombreSemana('2026-12-21', '2026-12-27'), 'Esta semana');
  assert.equal(nombreSemana('2026-12-28', '2026-12-27'), 'La semana que viene');
  assert.equal(nombreSemana('2026-12-14', '2026-12-27'), 'La semana pasada');
  assert.equal(nombreSemana('2027-02-01', '2026-12-27'), 'Semana del 1 de febrero');
  assert.equal(fechasSemana('2026-12-28'), '28 dic – 3 ene');
  assert.equal(fechasSemana('2027-01-04'), '4 – 10 ene');
});

test('los ingredientes van uno por línea o separados por comas, con su cantidad', () => {
  assert.deepEqual(leerIngredientes('Lentejas, 2 zanahorias,1,5 kg de patatas\n- 200 g de chorizo\n\n'), [
    { cantidad: '', texto: 'Lentejas' }, { cantidad: '2', texto: 'Zanahorias' },
    { cantidad: '1,5 kg', texto: 'Patatas' }, { cantidad: '200 g', texto: 'Chorizo' },
  ]);
  assert.deepEqual(leerIngredientes(undefined), []);
});

const ver = (grupo) => grupo.map((i) => `${i.texto}|${i.cantidad}|${i.platos}`);

test('lo que piden varios platos se junta y se suma', () => {
  const { faltan, repasados } = porComprar([
    { texto: 'Lentejas', ingredientes: '2 zanahorias\n500 g de patatas\nSal' },
    { texto: 'Crema', ingredientes: '1 zanahoria\n1 kg de patatas\nsal\n3 zanahorias\nzanahoria\n1 puerro' },
    { texto: 'Pizza fuera' },
  ]);
  assert.deepEqual(ver(faltan), ['Zanahorias|6|Lentejas,Crema', 'Patatas|1,5 kg|Lentejas,Crema', 'Sal||Lentejas,Crema', 'Puerro||Crema']);
  assert.deepEqual(repasados, []);
});

test('lo ya repasado no se vuelve a proponer, salvo lo que se añada después', () => {
  const { faltan, repasados } = porComprar([
    { texto: 'Lentejas', ingredientes: '2 zanahorias\nLentejas\nChorizo', repasado: 'zanahorias x2\nlentejas' },
    { texto: 'Crema', ingredientes: '3 zanahorias' },
  ]);
  assert.deepEqual(ver(faltan), ['Chorizo||Lentejas', 'Zanahorias|3|Crema']);
  assert.deepEqual(ver(repasados), ['Zanahorias|2|Lentejas', 'Lentejas||Lentejas']);
});

test('si la cantidad sube después de repasarlo, se propone lo que falta', () => {
  const plato = (ingredientes, repasado) => porComprar([{ texto: 'Plato', ingredientes, repasado }]);
  const soloFaltan = (...datos) => plato(...datos).faltan.map((i) => `${i.texto} ${i.cantidad}`.trim());
  assert.deepEqual(soloFaltan('5 huevos', '2 huevos'), ['Huevos 3']);
  assert.deepEqual(ver(plato('5 huevos', '2 huevos').repasados), ['Huevos|2|Plato']);
  assert.deepEqual(soloFaltan('3 cebollas', 'Cebolla'), ['Cebollas 2']);
  assert.deepEqual(soloFaltan('1 kg de arroz', '400 g de arroz'), ['Arroz 600 g']);
  assert.deepEqual(soloFaltan('700 g de arroz', '0,5 kg de arroz'), ['Arroz 200 g']);
  assert.deepEqual(soloFaltan('2 huevos', '5 huevos'), []); // Ya hay de sobra.
  assert.deepEqual(soloFaltan('Sal, 1 cebolla', '1 cebolla, sal'), []);
  assert.deepEqual(soloFaltan('2 huevos, huevo', '3 huevos'), []);
  assert.deepEqual(soloFaltan('1 bote de tomate', 'Tomate'), ['Tomate 1 bote']); // No se pueden comparar.
});

const menu = {
  a: { dia: '2026-12-01', texto: 'Lentejas', ingredientes: 'Lentejas', creado: 1 },
  b: { dia: '2026-12-08', texto: 'lentejas', creado: 2 },
  c: { dia: '2026-12-09', texto: 'Tortilla de patatas', ingredientes: 'Huevos', creado: 3 },
  d: { dia: '2026-12-10', texto: 'Arroz con pollo', creado: 4 },
};

test('sugiere platos de otras veces, sin repetir y con sus ingredientes', () => {
  assert.deepEqual(sugerirPlatos(menu, 'len'), [{ texto: 'lentejas', ingredientes: 'Lentejas', nota: undefined }]);
  assert.deepEqual(sugerirPlatos(menu, 'pat').map((p) => p.texto), ['Tortilla de patatas']);
  assert.deepEqual(sugerirPlatos(menu, '').map((p) => p.texto), ['Arroz con pollo', 'Tortilla de patatas', 'lentejas']);
  assert.deepEqual(sugerirPlatos(menu, 'zzz'), []);
});

const semana = [
  { dia: '2026-12-28', momento: 'cena', texto: 'Sopa' },
  { dia: '2026-12-28', momento: 'comida', texto: 'Lentejas' },
  { dia: '2026-12-28', texto: 'Ensalada' },
  { dia: '2026-12-30', momento: 'desayuno', texto: 'Churros' },
  { dia: '2027-01-04', momento: 'cena', texto: 'De otra semana' },
];

test('lo de un día sale junto por momentos y en su orden', () => {
  assert.deepEqual(porMomento(semana.slice(0, 3)), [['Comida', 'Lentejas, Ensalada'], ['Cena', 'Sopa']]);
  assert.deepEqual(porMomento([]), []);
});

test('la semana como texto, para mandarla', () => {
  assert.equal(textoMenu(semana, '2026-12-28', '2026-12-27'), `*Menú de la semana, 28 dic – 3 ene*

*Lunes 28*
Comida: Lentejas, Ensalada
Cena: Sopa

*Miércoles 30*
Desayuno: Churros`);
});

test('de la semana de hoy no se manda lo ya pasado, salvo que no quede nada más', () => {
  assert.ok(!textoMenu(semana, '2026-12-28', '2026-12-29').includes('Lentejas'));
  assert.ok(textoMenu(semana, '2026-12-28', '2026-12-31').includes('Lentejas'));
});

test('los ingredientes se ajustan a más o menos personas', () => {
  const casos = [
    ['400 g de lentejas\n1 cebolla\n2 zanahorias\nSal', 1.5, '600 g de lentejas\n1,5 cebollas\n3 zanahorias\nSal'],
    ['1,5 kg de patatas, 6 huevos', 2, '3 kg de patatas, 12 huevos'],
    ['2 cebollas', 0.5, '1 cebolla'],
    ['1 cebolla', 0.5, '½ cebolla'],
    ['½ cebolla', 2, '1 cebolla'],
    ['Aceite, sal y pimienta', 3, 'Aceite, sal y pimienta'],
    ['', 2, ''],
  ];
  for (const [antes, veces, despues] of casos) assert.equal(ajustar(antes, veces), despues);
  const receta = casos[0][0];
  assert.equal(ajustar(receta, 1), receta);
});

test('a la compra pasa entero lo que se cuenta, y sin redondear lo que se pesa', () => {
  const plato = (ingredientes) => ({ texto: 'Lentejas', ingredientes });
  const cantidades = (...platos) => porComprar(platos).faltan.map((i) => i.cantidad);
  assert.deepEqual(cantidades(plato('1,5 cebollas\n1,5 kg de patatas')), ['2', '1,5 kg']);
  assert.deepEqual(cantidades(plato('½ cebolla'), plato('½ cebolla')), ['']); // Dos medias son una, que no se escribe.
});

test('un plato se sugiere con las personas para las que eran sus ingredientes', () => {
  const menu = {
    a: { dia: '2026-12-01', momento: 'comida', texto: 'Lentejas', ingredientes: '400 g de lentejas', personas: 4, creado: 1 },
    b: { dia: '2026-12-08', momento: 'comida', texto: 'Lentejas', creado: 2 },
    c: { dia: '2026-12-02', momento: 'comida', texto: 'Lentejas', ingredientes: '100 g de lentejas', creado: 3 },
  };
  const [plato] = sugerirPlatos(menu, 'len');
  assert.equal(plato.ingredientes, '100 g de lentejas');
  assert.equal(plato.personas, undefined);
  delete menu.c;
  assert.equal(sugerirPlatos(menu, 'len')[0].personas, 4);
});
