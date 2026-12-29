import assert from 'node:assert/strict';
import test from 'node:test';
import { camposDePartes, partesDe } from '../js/fusion.js';
import { porComprar } from '../js/menu.js';

globalThis.addEventListener = () => {};
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => null, setItem() {} } });
const almacen = await import('../js/almacen.js');

test('al marcar también lo repasado se suman los dos grupos y se puede deshacer', () => {
  const tienda = almacen.crearLista('Frutería');
  const platos = [
    { texto: 'Sopa', ingredientes: '2 zanahorias' },
    { texto: 'Crema', ingredientes: '1 zanahoria', repasado: '1 zanahoria' },
  ];
  const { faltan, repasados } = porComprar(platos);
  const deshacer = almacen.pasarALaCompra(tienda, [...faltan, ...repasados], []);
  assert.deepEqual(almacen.articulosDe(tienda).map((a) => a.cantidad), ['3']);
  deshacer();
  assert.equal(almacen.articulosDe(tienda).length, 0);
});

test('la unidad implícita cuenta al sumar unidades, sin inventar peso ni contar lo comprado', () => {
  const tienda = almacen.crearLista('Mercado');
  almacen.anadir(tienda, 'Leche');
  almacen.anadir(tienda, 'Patatas');
  const pan = almacen.anadir(tienda, 'Pan', { cantidad: '4', hecho: true });
  const { faltan } = porComprar([{ texto: 'Cena', ingredientes: '2 leches, 500 g de patatas, 1 pan' }]);
  almacen.pasarALaCompra(tienda, faltan, []);
  const cantidades = Object.fromEntries(almacen.articulosDe(tienda).map((a) => [a.texto, a.cantidad]));
  assert.deepEqual(cantidades, { Leche: '3', Patatas: '500 g', Pan: undefined });
  assert.ok(!almacen.datos().articulos[pan].hecho);
});

test('si falla la escritura local no se da por hecho el cambio', (t) => {
  const anterior = structuredClone(almacen.datos());
  t.mock.method(localStorage, 'setItem', () => { throw new Error('Sin espacio'); });
  assert.throws(() => almacen.crearLista('Otra'), /no queda sitio/);
  assert.deepEqual(almacen.datos(), anterior);
});

test('deshacer una compra del menú conserva las ediciones y los borrados posteriores', () => {
  const tienda = almacen.crearLista('Horno');
  const pan = almacen.anadir(tienda, 'Pan', { cantidad: '2' });
  const tarta = almacen.anadir(tienda, 'Tarta');
  const deshacer = almacen.pasarALaCompra(tienda, [
    { texto: 'Pan', cantidad: '2' }, { texto: 'Tarta', cantidad: '2' }, { texto: 'Leche' },
  ], []);
  const leche = almacen.articulosDe(tienda).find((a) => a.texto === 'Leche');
  almacen.editar(pan, { nota: 'Integral' });
  almacen.editar(leche.id, { precio: 1.25 });
  almacen.borrarArticulos([tarta]);
  deshacer();
  assert.equal(almacen.datos().articulos[pan].cantidad, '2');
  assert.equal(almacen.datos().articulos[pan].nota, 'Integral');
  assert.equal(almacen.datos().articulos[leche.id].precio, 1.25);
  assert.equal(almacen.datos().articulos[tarta], undefined);
});

// --- Listas con contraseña ---

const candado = await import('../js/candado.js');
const conClave = async (contrasena) => {
  const sal = candado.nuevoCandado();
  return [sal, await candado.claveDe(sal, contrasena)];
};
const textos = (lista) => almacen.articulosDe(lista).map((a) => a.texto);

test('una lista con contraseña sigue abierta aquí hasta que se cierra, y entonces hace falta escribirla', async () => {
  const regalos = almacen.crearLista('Regalos', '', true);
  almacen.anadir(regalos, 'Anillo');
  almacen.ponerCandado(regalos, ...(await conClave('secreta')));
  assert.deepEqual(textos(regalos), ['Anillo']);
  assert.deepEqual(await almacen.cerrarLista(regalos), []);
  assert.equal(almacen.buscarLista(regalos).cerrada, true);
  assert.deepEqual(textos(regalos), []);
  assert.ok(!JSON.stringify(almacen.leerEstado()).includes('Anillo'));
  assert.deepEqual(almacen.leerEstado().claves, {});
  assert.equal(await almacen.abrirLista(regalos, 'otra'), false);
  assert.deepEqual(textos(regalos), []);
  assert.equal(await almacen.abrirLista(regalos, 'secreta'), true);
  assert.deepEqual(textos(regalos), ['Anillo']);
  almacen.quitarCandado(regalos);
  assert.equal('candado' in almacen.datos().listas[regalos], false);
});

test('las fotos que ya tenía hay que cifrarlas antes de ponerle contraseña', async () => {
  const lista = almacen.crearLista('Sorpresas', '', true);
  almacen.anadir(lista, 'Reloj', { foto: 'f1' });
  const clave = await conClave('secreta');
  assert.equal(almacen.ponerCandado(lista, ...clave), null);
  assert.equal(almacen.datos().listas[lista].candado, undefined);
  assert.equal(almacen.ponerCandado(lista, ...clave, { f1: 'f2_x' }), lista);
  assert.equal(almacen.articulosDe(lista)[0].foto, 'f2_x');
  almacen.ponerCandado(lista, ...(await conClave('cambiada'))); // Al cambiarla, ya están cifradas.
  assert.equal(almacen.articulosDe(lista)[0].foto, 'f2_x');
});

test('la lista de Futuras de siempre pasa lo suyo a otra, y nunca faltan una abierta ni una con ese nombre', async () => {
  const id = almacen.anadir('futuras', 'Taladro');
  const nueva = almacen.ponerCandado('futuras', ...(await conClave('secreta')));
  assert.notEqual(nueva, 'futuras');
  assert.equal(almacen.datos().articulos[id].lista, nueva);
  assert.equal(almacen.buscarLista(nueva).nombre, 'Varios');
  for (const l of almacen.futuras()) if (l.candado) await almacen.cerrarLista(l.id);
  for (const l of almacen.futuras()) if (!l.cerrada && l.id !== 'futuras') almacen.borrarLista(l.id);
  assert.deepEqual(almacen.futuras().filter((l) => l.cerrada === false).map((l) => l.id), ['futuras']);
  assert.notEqual(almacen.crearLista('Sorpresas', '', true), almacen.futuras().find((l) => l.nombre === 'Sorpresas' && l.cerrada).id);
});

test('ponerle contraseña a la de siempre, después de haberla eliminado, no la deja sin verse', async () => {
  almacen.borrarLista('futuras');
  const nueva = almacen.ponerCandado('futuras', ...(await conClave('secreta')));
  assert.equal(almacen.buscarLista(nueva)?.nombre, 'Varios');
  almacen.borrarLista(nueva);
});

test('lo que incluye un artículo se marca, se deshace y pasa a las listas modelo sin marcar', () => {
  const lista = almacen.crearLista('Fiestas', '', true);
  const id = almacen.anadir(lista, 'Cumpleaños', camposDePartes([{ id: 'a', texto: 'Tarta' }, { id: 'b', texto: 'Velas' }]));
  almacen.marcarParte({ id, ...almacen.datos().articulos[id] }, { id: 'a', texto: 'Tarta' }, true);
  assert.deepEqual(partesDe(almacen.datos().articulos[id]), [{ id: 'a', texto: 'Tarta', hecha: true }, { id: 'b', texto: 'Velas', hecha: false }]);
  almacen.guardarModelo('Fiesta', lista);
  assert.deepEqual(partesDe(almacen.articulosDe(almacen.modelos()[0].id)[0]).map((p) => p.hecha), [false, false]);
  almacen.anadir(lista, 'Cumpleaños', camposDePartes([{ id: 'c', texto: 'Globos' }]));
  assert.equal(almacen.articulosDe(lista).length, 2); // Con cosas dentro no es el mismo: no se pierden.
});

test('lo recuperado de una copia se puede deshacer', () => {
  const tienda = almacen.crearLista('Quiosco');
  const deshacer = almacen.recuperar([
    { id: tienda, articulos: { r1: { lista: tienda, texto: 'Revista', creado: 1 } } },
    { id: 'z9', lista: { nombre: 'Estanco', creada: 1 }, articulos: { r2: { lista: 'z9', texto: 'Sellos', creado: 1 } }, habituales: {} },
    { id: 'menu', menu: { r3: { dia: '2026-12-28', texto: 'Sopa', creado: 1 } } },
  ]);
  assert.deepEqual([textos(tienda), textos('z9'), almacen.platos().map((p) => p.texto)], [['Revista'], ['Sellos'], ['Sopa']]);
  deshacer();
  assert.deepEqual([textos(tienda), almacen.buscarLista('z9'), almacen.platos().length], [[], undefined, 0]);
});
