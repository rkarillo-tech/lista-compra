import assert from 'node:assert/strict';
import test from 'node:test';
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
  assert.throws(() => almacen.crearLista('Otra'), /Sin espacio/);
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
