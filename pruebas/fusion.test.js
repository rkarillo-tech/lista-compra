import assert from 'node:assert/strict';
import test from 'node:test';
import { FUTURAS, esFutura, escribirArchivo, fusionar, iguales, leerArchivo, llegados, unirPorNombre, vacio } from '../js/fusion.js';

const base = {
  listas: { m: { nombre: 'Mercadona', creada: 1 }, f: { nombre: 'Farmacia', creada: 2 } },
  articulos: {
    leche: { lista: 'm', texto: 'Leche', creado: 1 },
    pan: { lista: 'm', texto: 'Pan', creado: 2 },
    tiritas: { lista: 'f', texto: 'Tiritas', creado: 3 },
  },
  habituales: { cafe: { lista: 'm', texto: 'Café', comprado: 1 } },
};
const con = (f) => {
  const copia = structuredClone(base);
  f(copia);
  return copia;
};

test('se juntan los añadidos de las dos personas', () => {
  const local = con((d) => (d.articulos.huevos = { lista: 'm', texto: 'Huevos', creado: 4 }));
  const remoto = con((d) => (d.articulos.gasas = { lista: 'f', texto: 'Gasas', creado: 5 }));
  assert.deepEqual(Object.keys(fusionar(base, local, remoto).articulos).sort(), [
    'gasas', 'huevos', 'leche', 'pan', 'tiritas',
  ]);
});

test('cambios en campos distintos del mismo artículo se conservan los dos', () => {
  const local = con((d) => (d.articulos.leche.hecho = true));
  const remoto = con((d) => (d.articulos.leche.texto = 'Leche sin lactosa'));
  const { leche } = fusionar(base, local, remoto).articulos;
  assert.equal(leche.hecho, true);
  assert.equal(leche.texto, 'Leche sin lactosa');
});

test('desmarcar algo también se propaga', () => {
  const marcada = con((d) => (d.articulos.leche.hecho = true));
  const fusion = fusionar(marcada, base, marcada);
  assert.equal('hecho' in fusion.articulos.leche, false);
});

test('un borrado se propaga en los dos sentidos', () => {
  const sinPan = con((d) => delete d.articulos.pan);
  assert.equal(fusionar(base, sinPan, base).articulos.pan, undefined);
  assert.equal(fusionar(base, base, sinPan).articulos.pan, undefined);
});

test('si uno borra lo que otro ha editado, se conserva', () => {
  const sinPan = con((d) => delete d.articulos.pan);
  const editado = con((d) => (d.articulos.pan.texto = 'Pan integral'));
  assert.equal(fusionar(base, sinPan, editado).articulos.pan.texto, 'Pan integral');
  assert.equal(fusionar(base, editado, sinPan).articulos.pan.texto, 'Pan integral');
});

test('si borran una lista mientras otro añade algo en ella, la lista vuelve', () => {
  const sinFarmacia = con((d) => {
    delete d.listas.f;
    delete d.articulos.tiritas;
  });
  const conGasas = con((d) => (d.articulos.gasas = { lista: 'f', texto: 'Gasas', creado: 9 }));
  const fusion = fusionar(base, conGasas, sinFarmacia);
  assert.equal(fusion.listas.f.nombre, 'Farmacia');
  assert.equal(fusion.articulos.tiritas, undefined);
  assert.ok(fusion.articulos.gasas);
});

test('las futuras compras no necesitan lista', () => {
  const local = con((d) => (d.articulos.silla = { lista: FUTURAS, texto: 'Silla', creado: 9 }));
  assert.deepEqual(Object.keys(fusionar(base, local, base).listas).sort(), ['f', 'm']);
});

test('repetir una sincronización ya hecha no cambia nada', () => {
  const local = con((d) => (d.articulos.pan.hecho = true));
  const fusion = fusionar(base, local, base);
  assert.ok(iguales(fusionar(base, local, fusion), fusion));
  assert.ok(iguales(fusionar(fusion, fusion, fusion), fusion));
});

test('al unirse, las listas con el mismo nombre pasan a ser la misma', () => {
  const local = {
    listas: { x: { nombre: ' mercadona', creada: 9 }, y: { nombre: 'Lidl', creada: 10 } },
    articulos: { sal: { lista: 'x', texto: 'Sal', creado: 9 } },
    habituales: { te: { lista: 'x', texto: 'Té', comprado: 9 } },
  };
  const fusion = fusionar(vacio(), unirPorNombre(local, base), base);
  assert.deepEqual(Object.keys(fusion.listas).sort(), ['f', 'm', 'y']);
  assert.equal(fusion.articulos.sal.lista, 'm');
  assert.equal(fusion.habituales.te.lista, 'm');
});

test('el archivo se escribe y se lee sin perder nada', () => {
  const { datos, rev } = leerArchivo(escribirArchivo(base, 7));
  assert.ok(iguales(datos, base));
  assert.equal(rev, 7);
});

test('un archivo estropeado da error en vez de parecer vacío', () => {
  assert.throws(() => leerArchivo('{ "listas": '));
  assert.throws(() => leerArchivo('[]'));
  assert.throws(() => leerArchivo('{}'));
});

test('se descartan identificadores que podrían salirse de la carpeta de fotos', () => {
  const texto = JSON.stringify({
    listas: { m: { nombre: 'M' } },
    articulos: { a: { lista: 'm', texto: 'A', foto: '../lista' }, 'b/..': { lista: 'm', texto: 'B' } },
  });
  const { articulos } = leerArchivo(texto).datos;
  assert.deepEqual(Object.keys(articulos), ['a']);
  assert.equal(articulos.a.foto, undefined);
});

test('lo comprado por cada uno se junta', () => {
  const local = con((d) => (d.habituales.pan = { lista: 'm', texto: 'Pan', comprado: 2 }));
  const remoto = con((d) => (d.habituales.gasas = { lista: 'f', texto: 'Gasas', comprado: 3 }));
  assert.deepEqual(Object.keys(fusionar(base, local, remoto).habituales).sort(), ['cafe', 'gasas', 'pan']);
});

test('si guarda alguien con la versión anterior, no se pierde lo comprado', () => {
  const { rev, listas, articulos } = JSON.parse(escribirArchivo(base, 7));
  const remoto = leerArchivo(JSON.stringify({ rev, listas, articulos })).datos;
  const fusion = fusionar(base, base, remoto);
  assert.ok(iguales(fusion, base));
  assert.equal(iguales(fusion, remoto), false, 'hay que volver a guardarlo');
});

test('un archivo de la versión anterior no obliga a guardar si no hay nada comprado', () => {
  const remoto = leerArchivo('{"rev":1,"listas":{},"articulos":{}}').datos;
  assert.ok(iguales(fusionar(vacio(), vacio(), remoto), remoto));
});

test('cambiar de sitio algo que otro ha quitado no lo devuelve', () => {
  const sinPan = con((d) => delete d.articulos.pan);
  const ordenado = con((d) => (d.articulos.pan.orden = 9));
  assert.equal(fusionar(base, sinPan, ordenado).articulos.pan, undefined);
  assert.equal(fusionar(base, ordenado, sinPan).articulos.pan, undefined);
});

test('se sabe qué ha llegado de otros: lo añadido, lo movido y lo desmarcado', () => {
  const antes = con((d) => (d.articulos.pan.hecho = true));
  const despues = con((d) => {
    d.articulos.huevos = { lista: 'm', texto: 'Huevos', creado: 9 };
    d.articulos.sal = { lista: 'm', texto: 'Sal', creado: 9, hecho: true };
    d.articulos.silla = { lista: FUTURAS, texto: 'Silla', creado: 9 };
    d.articulos.tiritas.lista = 'm';
    d.articulos.leche.texto = 'Leche entera';
  });
  assert.deepEqual(llegados(antes, despues).sort(), ['huevos', 'pan', 'tiritas']);
});

test('orden y precio se guardan, y si no son números se ignoran', () => {
  const datos = con((d) => Object.assign(d.articulos.pan, { orden: 1.5, precio: 0 }));
  assert.ok(iguales(leerArchivo(escribirArchivo(datos, 1)).datos, datos));
  datos.articulos.pan = { ...datos.articulos.pan, orden: 'x', precio: -3 };
  const { pan } = leerArchivo(escribirArchivo(datos, 1)).datos.articulos;
  assert.equal('orden' in pan || 'precio' in pan, false);
});

test('el color de una lista se guarda y se junta con otros cambios', () => {
  const verde = con((d) => (d.listas.m.color = 'verde'));
  const otroNombre = con((d) => (d.listas.m.nombre = 'Mercadona centro'));
  const { m } = leerArchivo(escribirArchivo(fusionar(base, verde, otroNombre), 1)).datos.listas;
  assert.deepEqual(m, { nombre: 'Mercadona centro', creada: 1, color: 'verde' });
  assert.equal('color' in fusionar(verde, base, verde).listas.m, false, 'quitarlo también se propaga');
  const raro = con((d) => (d.listas.m.color = 7));
  assert.equal('color' in leerArchivo(escribirArchivo(raro, 1)).datos.listas.m, false);
});

const conViajes = con((d) => {
  d.listas.v = { nombre: 'Viajes', futura: true, creada: 3 };
  d.articulos.maleta = { lista: 'v', texto: 'Maleta', precio: 60, creado: 6 };
});

test('las listas de Futuras se guardan y se leen como las demás', () => {
  const { datos } = leerArchivo(escribirArchivo(conViajes, 4));
  assert.deepEqual(datos.listas.v, { nombre: 'Viajes', futura: true, creada: 3 });
  assert.equal('futura' in datos.listas.m, false);
  assert.ok(iguales(datos, conViajes));
  assert.deepEqual([FUTURAS, 'v', 'm', 'otra'].map((id) => esFutura(datos, id)), [true, true, false, false]);
});

test('lo que llega a una lista de Futuras no se avisa como nuevo por comprar', () => {
  assert.deepEqual(llegados(base, conViajes), []);
  const aTienda = structuredClone(conViajes);
  aTienda.articulos.maleta.lista = 'm';
  assert.deepEqual(llegados(conViajes, aTienda), ['maleta']);
});

test('al unirse, una tienda y una lista de Futuras con el mismo nombre no se mezclan', () => {
  const local = { ...vacio(), listas: { x: { nombre: 'viajes', creada: 1 }, y: { nombre: 'viajes', futura: true, creada: 2 } } };
  local.articulos = { a: { lista: 'x', texto: 'Mapa', creado: 1 }, b: { lista: 'y', texto: 'Funda', creado: 2 } };
  const { listas, articulos } = unirPorNombre(local, conViajes);
  assert.deepEqual(Object.keys(listas), ['x']);
  assert.equal(articulos.a.lista, 'x');
  assert.equal(articulos.b.lista, 'v');
});

test('si borran una lista de Futuras mientras otro añade algo en ella, vuelve a Futuras y no como tienda', () => {
  const borrada = structuredClone(conViajes);
  delete borrada.listas.v;
  delete borrada.articulos.maleta;
  const conFunda = structuredClone(conViajes);
  conFunda.articulos.funda = { lista: 'v', texto: 'Funda', creado: 9 };
  assert.equal(fusionar(conViajes, borrada, conFunda).listas.v.futura, true);
});

test('se guarda y se lee todo lo que puede llevar una lista o un artículo', () => {
  const todo = con((d) => {
    d.listas.m.agrupar = true;
    d.listas.m.pasillos = 'pan,fruta';
    d.listas.k = { nombre: 'Compra del mes', modelo: true, creada: 4 };
    Object.assign(d.articulos.leche, { cantidad: '6', precio: 0.95, pasillo: 'bebidas' });
    Object.assign(d.habituales.cafe, { precio: 3, pasillo: 'dulces' });
  });
  assert.ok(iguales(leerArchivo(escribirArchivo(todo, 1)).datos, todo));
  const raro = structuredClone(todo);
  Object.assign(raro.articulos.leche, { cantidad: 6, pasillo: {}, precio: '1' });
  assert.deepEqual(leerArchivo(JSON.stringify(raro)).datos.articulos.leche, { lista: 'm', texto: 'Leche', creado: 1 });
});

test('una lista modelo no es una tienda: ni avisa ni se mezcla con otra del mismo nombre', () => {
  const conModelo = con((d) => {
    d.listas.k = { nombre: 'Mercadona', modelo: true, creada: 4 };
    d.articulos.sal = { lista: 'k', texto: 'Sal', creado: 5 };
  });
  assert.deepEqual(llegados(base, conModelo), []);
  const mia = { ...vacio(), listas: { x: { nombre: 'mercadona', creada: 1 } }, articulos: { a: { lista: 'x', texto: 'Sal', creado: 1 } } };
  assert.equal(unirPorNombre(mia, conModelo).articulos.a.lista, 'm');
});

test('dos personas cambian la cantidad y el precio de lo mismo: valen los dos cambios', () => {
  const uno = con((d) => (d.articulos.leche.cantidad = '6'));
  const otro = con((d) => (d.articulos.leche.precio = 0.95));
  assert.deepEqual(fusionar(base, uno, otro).articulos.leche, { lista: 'm', texto: 'Leche', creado: 1, cantidad: '6', precio: 0.95 });
});
