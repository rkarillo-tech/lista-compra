import assert from 'node:assert/strict';
import test from 'node:test';
import { FUTURAS, baseSinMenuPerdido, esFutura, escribirArchivo, firmar, fusionar, iguales, leerArchivo, novedades, unirPorNombre, vacio } from '../js/fusion.js';

const base = {
  listas: { m: { nombre: 'Mercadona', creada: 1 }, f: { nombre: 'Farmacia', creada: 2 } },
  articulos: {
    leche: { lista: 'm', texto: 'Leche', creado: 1 },
    pan: { lista: 'm', texto: 'Pan', creado: 2 },
    tiritas: { lista: 'f', texto: 'Tiritas', creado: 3 },
  },
  habituales: { cafe: { lista: 'm', texto: 'Café', comprado: 1 } },
  menu: { sopa: { dia: '2026-12-28', momento: 'cena', texto: 'Sopa', ingredientes: 'Caldo\nFideos', creado: 4 } },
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
    menu: { pisto: { dia: '2026-12-28', texto: 'Pisto', creado: 9 } },
  };
  const fusion = fusionar(vacio(), unirPorNombre(local, base), base);
  assert.deepEqual(Object.keys(fusion.listas).sort(), ['f', 'm', 'y']);
  assert.equal(fusion.articulos.sal.lista, 'm');
  assert.equal(fusion.habituales.te.lista, 'm');
  assert.deepEqual(Object.keys(fusion.menu).sort(), ['pisto', 'sopa']);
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
  const { rev, listas, articulos, menu } = JSON.parse(escribirArchivo(base, 7));
  const remoto = leerArchivo(JSON.stringify({ rev, listas, articulos, menu })).datos;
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

const cuales = (antes, despues, nuevo) => novedades(antes, despues).filter((n) => n.nuevo === nuevo).map((n) => n.id).sort();

test('se sabe qué ha hecho otra persona: lo añadido, lo movido y lo desmarcado es nuevo, y lo demás, cambiado', () => {
  const antes = con((d) => (d.articulos.pan.hecho = true));
  const despues = con((d) => {
    d.articulos.huevos = { lista: 'm', texto: 'Huevos', creado: 9 };
    d.articulos.sal = { lista: 'm', texto: 'Sal', creado: 9, hecho: true };
    d.articulos.silla = { lista: FUTURAS, texto: 'Silla', creado: 9 };
    d.articulos.tiritas.lista = 'm';
    d.articulos.leche.texto = 'Leche entera';
  });
  assert.deepEqual(cuales(antes, despues, true), ['huevos', 'pan', 'silla', 'tiritas']);
  assert.deepEqual(cuales(antes, despues, false), ['leche']);
});

test('no se avisa de lo que otro compra, quita, ordena o pone precio', () => {
  const despues = con((d) => {
    d.articulos.pan.hecho = true;
    delete d.articulos.tiritas;
    Object.assign(d.articulos.leche, { orden: 3, precio: 1, pasillo: 'bebidas' });
    d.menu.sopa.repasado = 'Caldo';
  });
  assert.deepEqual(novedades(base, despues), []);
});

test('del menú se avisa de los platos nuevos y de los cambiados', () => {
  const despues = con((d) => {
    d.menu.pisto = { dia: '2026-12-29', texto: 'Pisto', creado: 9 };
    d.menu.sopa.dia = '2026-12-30';
  });
  assert.deepEqual(novedades(base, despues), [{ id: 'sopa', nuevo: false, plato: true }, { id: 'pisto', nuevo: true, plato: true }]);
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

test('pasar algo de Futuras a una tienda es algo nuevo en ella', () => {
  const aTienda = structuredClone(conViajes);
  aTienda.articulos.maleta.lista = 'm';
  assert.deepEqual(novedades(conViajes, aTienda), [{ id: 'maleta', nuevo: true, plato: false }]);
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
  assert.deepEqual(novedades(base, conModelo), []);
  const mia = { ...vacio(), listas: { x: { nombre: 'mercadona', creada: 1 } }, articulos: { a: { lista: 'x', texto: 'Sal', creado: 1 } } };
  assert.equal(unirPorNombre(mia, conModelo).articulos.a.lista, 'm');
});

test('dos personas cambian la cantidad y el precio de lo mismo: valen los dos cambios', () => {
  const uno = con((d) => (d.articulos.leche.cantidad = '6'));
  const otro = con((d) => (d.articulos.leche.precio = 0.95));
  assert.deepEqual(fusionar(base, uno, otro).articulos.leche, { lista: 'm', texto: 'Leche', creado: 1, cantidad: '6', precio: 0.95 });
});

// --- Menú ---

test('cada uno pone un plato y los dos quedan', () => {
  const local = con((d) => (d.menu.pisto = { dia: '2026-12-29', texto: 'Pisto', creado: 9 }));
  const remoto = con((d) => (d.menu.sopa.texto = 'Sopa de ajo'));
  const { menu } = fusionar(base, local, remoto);
  assert.deepEqual([menu.pisto.texto, menu.sopa.texto], ['Pisto', 'Sopa de ajo']);
  assert.equal(fusionar(base, base, con((d) => delete d.menu.sopa)).menu.sopa, undefined, 'quitarlo se propaga');
});

test('del menú se descarta lo que no se entiende', () => {
  const raro = con((d) => {
    d.menu.a = { dia: 'lunes', texto: 'A' };
    d.menu.b = { dia: '2026-12-28' };
    d.menu.c = { dia: '2026-12-28', texto: 'C', ingredientes: 7, momento: {} };
    d.menu.d = { dia: '2026-02-29', texto: 'D' };
    d.menu.e = { dia: '2026-13-01', texto: 'E' };
    d.menu.f = { dia: '2026-12-28', texto: '' };
  });
  assert.deepEqual(leerArchivo(JSON.stringify(raro)).datos.menu, { sopa: base.menu.sopa, c: { dia: '2026-12-28', texto: 'C', creado: 0 } });
});

test('un nombre vacío o un id dentro del registro no rompe la vista ni cambia la clave', () => {
  const { datos } = leerArchivo(JSON.stringify({
    listas: { a: { nombre: '' }, b: { nombre: 'Tienda', id: 'otra' } },
    articulos: { x: { lista: 'futuras', texto: '' }, y: { lista: 'b', texto: 'Pan', id: 'x' } },
    habituales: { z: { texto: ' ' } },
  }));
  assert.deepEqual(datos.listas, { b: { nombre: 'Tienda', creada: 0 } });
  assert.deepEqual(datos.articulos, { y: { lista: 'b', texto: 'Pan', creado: 0 } });
  assert.deepEqual(datos.habituales, {});
});

// Lo que hace sincro.js al leer: fusiona y, si el resultado no es lo que hay, lo guarda.
const sincronizar = (aparato, archivo) => {
  const leido = leerArchivo(archivo);
  const datos = fusionar(baseSinMenuPerdido(aparato.base, aparato.rev, leido), aparato.datos, leido.datos);
  const igual = iguales(datos, leido.datos);
  const rev = igual ? leido.rev : leido.rev + 1;
  Object.assign(aparato, { datos, base: datos, rev });
  return igual ? archivo : escribirArchivo(datos, rev, Math.min(leido.menuDesde, rev));
};
const sinMenu = (archivo) => {
  const { rev, listas, articulos, habituales } = JSON.parse(archivo);
  return JSON.stringify({ rev: rev + 1, listas, articulos, habituales });
};

test('si guarda alguien con una versión sin menú, el menú vuelve', () => {
  const ana = { datos: base, base, rev: 7 };
  const archivo = sincronizar(ana, sinMenu(escribirArchivo(base, 7)));
  assert.deepEqual(leerArchivo(archivo).datos.menu, base.menu);
  assert.equal(JSON.parse(archivo).menuDesde, 9);
});

test('y tampoco se pierde si quien no lo tenía se actualiza y pone un plato antes de que vuelva', () => {
  const ana = { datos: base, base, rev: 7 };
  let archivo = sinMenu(escribirArchivo(base, 7));
  const sinPlatos = { ...base, menu: {} };
  const leo = { datos: { ...sinPlatos, menu: { pisto: { dia: '2026-12-29', texto: 'Pisto', creado: 9 } } }, base: sinPlatos, rev: 8 };
  archivo = sincronizar(leo, archivo);
  assert.deepEqual(Object.keys(leerArchivo(archivo).datos.menu), ['pisto']);
  archivo = sincronizar(ana, archivo);
  assert.deepEqual(Object.keys(leerArchivo(archivo).datos.menu), ['sopa', 'pisto']);
  archivo = sincronizar(leo, archivo);
  // A partir de ahí, quitar un plato vuelve a ser quitarlo.
  delete (leo.datos = structuredClone(leo.datos)).menu.sopa;
  archivo = sincronizar(leo, archivo);
  archivo = sincronizar(ana, archivo);
  assert.deepEqual(Object.keys(ana.datos.menu), ['pisto']);
});

test('un archivo sin menú no obliga a guardar si nadie tiene platos', () => {
  const { base: b, ...aparato } = { datos: vacio(), base: vacio(), rev: 1 };
  const archivo = '{"rev":1,"listas":{},"articulos":{},"habituales":{}}';
  assert.equal(sincronizar({ ...aparato, base: b }, archivo), archivo);
});

// --- Quién ha hecho cada cambio ---

/** Lo que cambia `f` en `antes`, firmado con ese nombre. */
const hecho = (antes, nombre, ahora, f) => {
  const despues = structuredClone(antes);
  f(despues);
  firmar(antes, despues, base, nombre, ahora);
  return despues;
};

test('se dice quién lo ha añadido o cambiado', () => {
  const deAna = hecho(base, 'Ana', 10, (d) => {
    d.articulos.huevos = { lista: 'm', texto: 'Huevos', creado: 9 };
    d.articulos.pan.cantidad = '2';
    d.menu.pisto = { dia: '2026-12-29', texto: 'Pisto', creado: 9 };
  });
  assert.deepEqual(novedades(base, deAna).map(({ id, de }) => [id, de]), [['pan', 'Ana'], ['huevos', 'Ana'], ['pisto', 'Ana']]);
  assert.deepEqual(leerArchivo(escribirArchivo(deAna, 1)).datos, deAna);
});

test('comprar, ordenar o poner el precio no se firma: nadie lo va a ver como novedad', () => {
  const despues = hecho(base, 'Ana', 10, (d) => {
    d.articulos.pan.hecho = true;
    d.articulos.leche.orden = 3;
    d.articulos.leche.precio = 1.2;
  });
  assert.ok(Object.values(despues.articulos).every((a) => !a.de && !a.tocado));
});

test('si no se sabe quién ha sido, no se le achaca al anterior', () => {
  const deAna = hecho(base, 'Ana', 10, (d) => (d.articulos.pan.cantidad = '2'));
  const sinNombre = hecho(deAna, '', 20, (d) => (d.articulos.pan.cantidad = '3'));
  assert.equal(sinNombre.articulos.pan.de, undefined);
  assert.deepEqual(novedades(deAna, sinNombre), [{ id: 'pan', nuevo: false, plato: false }]);
  // Una versión anterior no conoce la firma, y la deja como estaba.
  const versionAnterior = structuredClone(deAna);
  versionAnterior.articulos.pan.cantidad = '4';
  assert.deepEqual(novedades(deAna, versionAnterior), [{ id: 'pan', nuevo: false, plato: false }]);
  // La misma persona, otra vez: sí se sabe.
  const otraVez = hecho(deAna, 'Ana', 30, (d) => (d.articulos.pan.cantidad = '5'));
  assert.deepEqual(novedades(deAna, otraVez), [{ id: 'pan', nuevo: false, plato: false, de: 'Ana' }]);
});

test('si se deshace antes de enviarlo, queda como si nada', () => {
  const deAna = hecho(base, 'Ana', 10, (d) => (d.articulos.pan.cantidad = '2'));
  const deshecho = hecho(deAna, 'Ana', 11, (d) => (d.articulos.pan = base.articulos.pan));
  assert.ok(iguales(deshecho, base));
});

test('si dos cambian lo mismo a la vez, el nombre no se mezcla con el momento del otro', () => {
  const deBerto = hecho(base, 'Berto', 10, (d) => (d.articulos.pan.cantidad = '2'));
  const local = hecho(deBerto, 'Berto', 20, (d) => (d.articulos.pan.nota = 'Integral'));
  const remoto = hecho(deBerto, 'Ana', 21, (d) => (d.articulos.pan.cantidad = '3'));
  const { articulos } = fusionar(deBerto, local, remoto);
  assert.deepEqual(articulos.pan, { ...base.articulos.pan, cantidad: '3', nota: 'Integral', de: 'Berto', tocado: 20 });
});

test('una firma estropeada en el archivo no rompe nada', () => {
  const { datos } = leerArchivo(JSON.stringify({ rev: 1, listas: base.listas, articulos: { x: { lista: 'm', texto: 'X', creado: 1, de: { a: 1 }, tocado: 'ayer' } } }));
  assert.deepEqual(datos.articulos.x, { lista: 'm', texto: 'X', creado: 1 });
});

test('las personas de un plato van con las cantidades de quien las cambió', () => {
  const con = (plato) => ({ ...vacio(), menu: { p: { dia: '2026-12-01', texto: 'Lentejas', ingredientes: '400 g', personas: 4, creado: 1, ...plato } } });
  const unir = (mio, suyo) => {
    const { ingredientes, personas } = fusionar(con(), con(mio), con(suyo)).menu.p;
    return [ingredientes, personas];
  };
  assert.deepEqual(unir({ ingredientes: '600 g', personas: 6 }, { nota: 'Hola' }), ['600 g', 6]);
  assert.deepEqual(unir({ nota: 'Hola' }, { ingredientes: '200 g', personas: 2 }), ['200 g', 2]);
  assert.deepEqual(unir({ ingredientes: '450 g' }, { ingredientes: '600 g', personas: 6 }), ['450 g', 4]);
});
