import assert from 'node:assert/strict';
import test from 'node:test';
import { diaDe, fechasSemana, leerIngredientes, lunesDe, masDias, nombreDia, nombreSemana, porComprar, porMomento, semanaDe, sugerirPlatos, textoMenu } from '../js/menu.js';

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
    { texto: 'Lentejas', ingredientes: '2 zanahorias\nLentejas\nChorizo', repasado: 'Zanahorias\nlentejas' },
    { texto: 'Crema', ingredientes: '3 zanahorias' },
  ]);
  assert.deepEqual(ver(faltan), ['Chorizo||Lentejas', 'Zanahorias|3|Crema']);
  assert.deepEqual(ver(repasados), ['Zanahorias|2|Lentejas', 'Lentejas||Lentejas']);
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
