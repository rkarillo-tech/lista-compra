import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { buscar } from '../js/buscar.js';
import { juntarTextos } from '../js/juntar.js';
import { ajustar } from '../js/menu.js';
import { DIAS } from '../js/papelera.js';
import { euros, importe, leerPrecio, separar, verCantidad } from '../js/texto.js';

const pagina = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const sinEspacios = (texto) => texto.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const ejemplos = (id) => [...pagina.split(`id="${id}"`)[1].split('</dl>')[0].matchAll(/<dt>(.*?)<\/dt><dd>(.*?)<\/dd>/g)].map(([, a, b]) => [sinEspacios(a), sinEspacios(b)]);

test('los ejemplos de la ayuda son lo que hace la aplicación', () => {
  const cantidades = ejemplos('ejemplos-cantidad');
  assert.ok(cantidades.length >= 3);
  for (const [escrito, queda] of cantidades) {
    const { texto, cantidad } = separar(escrito);
    assert.equal(sinEspacios(`${texto} ${verCantidad(cantidad)}`), queda);
  }
  for (const [escrito, queda] of ejemplos('ejemplos-buscar')) {
    const [texto] = queda.split(', en ');
    assert.equal(buscar([{ articulos: [{ texto }, { texto: 'Otra cosa' }] }], escrito)[0]?.articulos.length, 1);
  }
  const personas = ejemplos('ejemplos-personas');
  assert.ok(personas.length >= 3);
  for (const [cuatro, seis] of personas) assert.equal(ajustar(cuatro, 6 / 4), seis);
  const [[, uno], [, otro], [, queda]] = ejemplos('ejemplos-juntar');
  assert.equal(juntarTextos('Cita', otro, uno).replace('\n', ''), queda);
  const precios = ejemplos('ejemplos-precio');
  assert.ok(precios.length >= 2);
  for (const [escrito, queda] of precios) {
    const [, cantidad, precio] = escrito.match(/, (.+) a (.+)$/);
    assert.equal(sinEspacios(euros(importe({ cantidad, precio: leerPrecio(precio) }))), queda);
  }
});

test('lo que dice de plazos y de botones es verdad', () => {
  const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
  const ayuda = pagina.split('id="d-ayuda"')[1].split('</dialog>')[0];
  assert.equal(Number(app.match(/PARA_DESHACER = ([\d_]+)/)[1].replace('_', '')), Number(ayuda.match(/durante (\d+) segundos/)[1]) * 1000);
  assert.equal(DIAS, Number(ayuda.match(/pasa (\d+) días/)[1]));
  const destinos = app.split('const DE_LA_AYUDA = {')[1].split('\n};')[0];
  for (const [, ir] of ayuda.matchAll(/data-ir="(\w+)"/g)) assert.match(destinos, new RegExp(`^  ${ir}: `, 'm'));
  // Todo lo que se añade a js/ tiene que funcionar también sin conexión.
  const guardados = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  for (const archivo of readdirSync(new URL('../js/', import.meta.url))) assert.ok(guardados.includes(`'js/${archivo}'`), archivo);
  // De entrada, ni recuerda copias ni cierra nada.
  const iniciales = readFileSync(new URL('../js/aspecto.js', import.meta.url), 'utf8');
  assert.match(iniciales, /recordar: '0'/);
  assert.match(iniciales, /cierre: '0'/);
});
