import assert from 'node:assert/strict';
import test from 'node:test';
import { FUTURAS, escribirArchivo, fusionar, iguales, leerArchivo, unirPorNombre, vacio } from '../js/fusion.js';

const base = {
  listas: { m: { nombre: 'Mercadona', creada: 1 }, f: { nombre: 'Farmacia', creada: 2 } },
  articulos: {
    leche: { lista: 'm', texto: 'Leche', creado: 1 },
    pan: { lista: 'm', texto: 'Pan', creado: 2 },
    tiritas: { lista: 'f', texto: 'Tiritas', creado: 3 },
  },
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
  };
  const fusion = fusionar(vacio(), unirPorNombre(local, base), base);
  assert.deepEqual(Object.keys(fusion.listas).sort(), ['f', 'm', 'y']);
  assert.equal(fusion.articulos.sal.lista, 'm');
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
