import assert from 'node:assert/strict';
import test from 'node:test';
import { abrirSello, cifras, pegaDe, sellar, abre, abrir, cerrar, cifrarFoto, claveDe, descifrarFoto, nuevaFoto, nuevoCandado, partirFoto } from '../js/candado.js';
import { escribirArchivo, iguales, leerArchivo, reparar, vacio } from '../js/fusion.js';

const candado = nuevoCandado();
const clave = await claveDe(candado, 'cuatro palabras sin sentido');
const claves = { [candado]: clave };
const datos = () => ({
  listas: { m: { nombre: 'Mercadona', creada: 1 }, r: { nombre: 'Regalos', creada: 2, futura: true, candado } },
  articulos: {
    leche: { lista: 'm', texto: 'Leche', creado: 1 },
    anillo: { lista: 'r', texto: 'Anillo de Ana', nota: 'talla 12', precio: 120, creado: 2, 'parte:a': '✓ Caja', 'parte:b': 'Lazo' },
  },
  habituales: { pan: { lista: 'm', texto: 'Pan', comprado: 1 }, bici: { lista: 'r', texto: 'Bicicleta', comprado: 2 } },
  menu: {},
});
const guardado = (d) => leerArchivo(escribirArchivo(d, 1)).datos;

test('lo de una lista con contraseña no se lee en el archivo, y con la clave vuelve igual', async () => {
  const original = datos();
  const cerrado = await cerrar(original, claves);
  const texto = escribirArchivo(cerrado, 1);
  for (const secreto of ['Anillo', 'talla', 'Caja', 'Bicicleta', '120', clave]) assert.ok(!texto.includes(secreto), secreto);
  assert.ok(texto.includes('Regalos') && texto.includes('Leche') && texto.includes('Pan'));
  assert.deepEqual(original, datos()); // No ha tocado los datos de los que sale.
  const abierto = await abrir(guardado(cerrado), claves);
  assert.equal(abierto.sinCerrar, false);
  assert.ok(iguales(abierto.datos, datos()));
});

test('sin la clave pasa tal cual, y no se puede cerrar una lista sin tenerla', async () => {
  const cerrado = guardado(await cerrar(datos(), claves));
  const { datos: igual } = await abrir(cerrado, {});
  assert.deepEqual(igual, cerrado);
  assert.deepEqual(await cerrar(igual, {}), cerrado);
  await assert.rejects(cerrar(datos(), {}), /Regalos/);
});

test('solo abre su contraseña, también después de haberla abierto', async () => {
  const { r } = (await cerrar(datos(), claves)).listas;
  assert.equal(await abre(r, clave), true);
  assert.equal(await abre(r, await claveDe(candado, 'otra')), false);
  assert.equal(await claveDe(candado, '  cuatro palabras sin sentido '), clave); // Los móviles añaden espacios.
  assert.notEqual(await claveDe(nuevoCandado(), 'cuatro palabras sin sentido'), clave);
  await assert.rejects(claveDe('c9.abc', 'x'), /versión más nueva/);
});

test('si no cambia, se manda igual; si cambia, no se parece', async () => {
  const una = (await cerrar(datos(), claves)).listas.r.cerrada;
  const vuelta = await abrir(guardado(await cerrar(datos(), claves)), claves);
  assert.equal((await cerrar(vuelta.datos, claves)).listas.r.cerrada, una);
  const cambiado = datos();
  cambiado.articulos.anillo.hecho = true;
  const otra = (await cerrar(cambiado, claves)).listas.r.cerrada;
  assert.notEqual(otra.slice(0, 40), una.slice(0, 40));
});

test('lo que una versión anterior añade a la vista se junta con lo demás y pide volver a cifrar', async () => {
  const cerrado = guardado(await cerrar(datos(), claves));
  cerrado.articulos.reloj = { lista: 'r', texto: 'Reloj', creado: 5 };
  const { datos: abierto, sinCerrar } = await abrir(cerrado, claves);
  assert.equal(sinCerrar, true);
  assert.deepEqual(Object.keys(abierto.articulos).sort(), ['anillo', 'leche', 'reloj']);
  assert.ok(!escribirArchivo(await cerrar(abierto, claves), 1).includes('Reloj'));
});

test('si alguien estropea lo cifrado, se recupera lo que tiene este dispositivo', async () => {
  const cerrado = guardado(await cerrar(datos(), claves));
  cerrado.listas.r.cerrada = cerrado.listas.r.cerrada.slice(0, -8) + 'AAAAAAAA';
  const { datos: abierto, sinCerrar } = await abrir(cerrado, claves, datos());
  assert.equal(sinCerrar, true);
  assert.equal(abierto.articulos.anillo.texto, 'Anillo de Ana');
  // Sin nada de lo que recuperarlo, se queda como está.
  assert.deepEqual((await abrir(cerrado, claves)).datos, cerrado);
});

test('una contraseña fácil de adivinar no se admite, y se dice por qué', () => {
  for (const corta of ['', '1234567', 'ábaco', '   casa12   ']) assert.match(pegaDe(corta), /al menos 8/, corta);
  for (const cifras of ['19840512', '12345678', '60012345678']) assert.match(pegaDe(cifras), /Solo con números/, cifras);
  for (const facil of ['aaaaaaaa', 'abababab', 'abcdefgh', 'QWERTYUIOP', '123456789012', 'Contraseña', 'contraseña1', 'password123', 'hgfedcba']) assert.match(pegaDe(facil), /fácil/, facil);
  for (const vale of ['perro verde', 'contrasena de ana', '748291650384', 'mesaluz7', 'ñandúes9']) assert.equal(pegaDe(vale), null, vale);
});

test('un candado a medias no se lee como una lista sin contraseña', () => {
  const listas = { a: { nombre: 'A', candado }, b: { nombre: 'B', cerrada: 'xx' }, c: { nombre: 'C', candado: '__proto__', cerrada: 'xx' }, d: { nombre: 'D', candado: { x: 1 }, cerrada: 3 } };
  const leido = leerArchivo(JSON.stringify({ listas, articulos: {} }));
  assert.deepEqual(leido.datos.listas, {});
  assert.deepEqual(reparar(leido, vacio()).perdidos, ['a', 'b', 'c', 'd']);
  const conocida = { nombre: 'B', creada: 1, candado, cerrada: 'antes' };
  const { datos: arreglados, reparado, perdidos } = reparar(leido, { ...vacio(), listas: { b: conocida } });
  assert.deepEqual([arreglados.listas, reparado, perdidos], [{ b: { ...conocida, cerrada: 'xx' } }, true, ['a', 'c', 'd']]);
});

test('una foto cifrada lleva su clave en el nombre, y no en el de su archivo', async () => {
  const foto = nuevaFoto('mabc12');
  const { archivo, clave: suya } = partirFoto(foto);
  assert.equal(archivo, 'mabc12');
  assert.match(foto, /^[\w-]{1,60}$/);
  const original = new Blob([new Uint8Array([255, 216, 1, 2, 3])]);
  const cifrada = await cifrarFoto(original, suya);
  assert.notDeepEqual(new Uint8Array(await cifrada.arrayBuffer()).slice(12, 14), new Uint8Array([255, 216]));
  assert.deepEqual(await (await descifrarFoto(cifrada, suya)).arrayBuffer(), await original.arrayBuffer());
  assert.deepEqual(partirFoto('mabc12'), { archivo: 'mabc12', clave: undefined });
});

test('un texto sellado solo se abre con su código', async () => {
  const sello = await sellar('["demo/lista","llave ñ"]', '123456789012');
  assert.match(sello, /^c1\.[\w-]{22}\.[\w-]+$/);
  assert.equal(await abrirSello(sello, '123456789012'), '["demo/lista","llave ñ"]');
  await assert.rejects(abrirSello(sello, '123456789013'));
  await assert.rejects(abrirSello(`${sello.slice(0, -4)}AAAA`, '123456789012'));
});

test('el código son cifras al azar, y salen todas', () => {
  const muchas = Array.from({ length: 300 }, () => cifras(12));
  assert.ok(muchas.every((c) => /^\d{12}$/.test(c)));
  assert.equal(new Set(muchas).size, 300);
  const veces = Array.from({ length: 10 }, (_, n) => muchas.join('').split(String(n)).length - 1);
  assert.ok(Math.min(...veces) > 270 && Math.max(...veces) < 460, veces.join());
});

test('mirar una versión antigua no hace que se vuelva a cifrar la de ahora', async () => {
  const antes = await cerrar(datos(), claves);
  const nuevos = datos();
  nuevos.articulos.otro = { lista: 'r', texto: 'Otro regalo', creado: 9 };
  const ahora = await cerrar(nuevos, claves);
  assert.notEqual(antes.listas.r.cerrada, ahora.listas.r.cerrada);
  await abrir(antes, claves);
  assert.equal((await cerrar(nuevos, claves)).listas.r.cerrada, ahora.listas.r.cerrada);
});
