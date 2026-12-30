// Las listas y notas que son solo de un dispositivo: nada suyo puede salir de él. Con un GitHub en memoria, que
// apunta todo lo que se le envía, también las direcciones.
import assert from 'node:assert/strict';
import test from 'node:test';
import { cerrar, claveDe, nuevoCandado } from '../js/candado.js';
import { escribirCopia, leerCopia, loQueFalta } from '../js/copia.js';
import { FUTURAS, compartido, esDeAqui, esNota, iguales, soloDeAqui, unirPorNombre } from '../js/fusion.js';
import { aBase64 } from '../js/github.js';

const ventana = new EventTarget();
globalThis.addEventListener = ventana.addEventListener.bind(ventana);
globalThis.document = new EventTarget();
let memoria = new Map();
Object.defineProperty(globalThis, 'localStorage', { value: {
  getItem: (clave) => memoria.get(clave) ?? null,
  setItem: (clave, valor) => memoria.set(clave, valor),
  removeItem: (clave) => memoria.delete(clave),
} });
const A = await import('../js/almacen.js');
const s = await import('../js/sincro.js');

const vacios = () => ({ 'demo/lista': { texto: null, version: 0 }, 'demo/otra': { texto: null, version: 0 } });
let github = vacios();
let enviado = [];
globalThis.fetch = async (url, { method, body, headers }) => {
  const repo = url.includes('demo/otra') ? 'demo/otra' : 'demo/lista';
  const suyo = github[repo];
  enviado.push(url, body ? (JSON.parse(body).content ? Buffer.from(JSON.parse(body).content, 'base64').toString() : body) : '');
  if (url.includes('/git/trees/')) return new Response('{}', { status: 404 });
  if (!url.endsWith('/lista.json')) return Response.json({ private: true, full_name: repo });
  if (method === 'PUT') {
    const { content, sha } = JSON.parse(body);
    if (suyo.texto && sha !== `s${suyo.version}`) return new Response('{}', { status: 409 });
    github[repo] = { texto: Buffer.from(content, 'base64').toString(), version: suyo.version + 1 };
    return Response.json({ content: { sha: `s${suyo.version + 1}` } });
  }
  if (!suyo.texto) return new Response('{}', { status: 404 });
  if (headers['If-None-Match'] === `"${suyo.version}"`) return new Response(null, { status: 304 });
  return Response.json({ content: aBase64(suyo.texto), sha: `s${suyo.version}`, size: suyo.texto.length }, { headers: { ETag: `"${suyo.version}"` } });
};
s.iniciar(() => {});
const dispositivos = {};
const avisarDe = (key) => ventana.dispatchEvent(Object.assign(new Event('storage'), { key }));
async function en(nombre, conectar = true) {
  const nuevo = !dispositivos[nombre];
  memoria = new Map(); // Que no pase de un dispositivo a otro lo que solo está en la memoria.
  avisarDe(null);
  memoria = dispositivos[nombre] ??= new Map();
  avisarDe(null);
  if (nuevo && conectar) await conectarA('demo/lista');
  if (conectar) await s.sincronizar();
}
const conectarA = (repo) => s.conectar({ repo, llave: 'prueba' }, () => true);
const textos = (id) => A.articulosDe(id).map((a) => a.texto);
const nota = (cambios) => ({ titulo: '', texto: '', foto: undefined, partes: [], fijada: false, ...cambios });
const conContrasena = async (id, contrasena) => {
  const candado = nuevoCandado();
  return A.ponerCandado(id, candado, await claveDe(candado, contrasena));
};
/** Que no haya salido nada con esa palabra, ni un id de los que no se comparten. */
const nadaDe = (palabra) => {
  assert.ok(enviado.length > 0);
  for (const texto of enviado) assert.ok(!texto.includes(palabra) && !texto.includes('aqui-'), `ha salido: ${texto.slice(0, 200)}`);
};

test.beforeEach(() => {
  s.desconectar();
  github = vacios();
  enviado = [];
  for (const nombre of Object.keys(dispositivos)) delete dispositivos[nombre];
});
test.after(() => {
  s.desconectar();
  setTimeout(() => process.exit(), 50); // Los temporizadores de la sincronización no dejarían terminar.
});

test('nada de una lista o una nota que es solo de aquí sale del dispositivo', async () => {
  await en('ana');
  const tienda = A.crearLista('SECRETO tienda', '', false, false, true);
  const regalos = A.crearLista('SECRETO regalos', '', true, false, true);
  A.anadir(tienda, 'SECRETO pan', { nota: 'SECRETO' });
  A.anadir(regalos, 'SECRETO reloj', { foto: 'secreta1', 'parte:a': 'SECRETO lazo' });
  const suNota = A.nuevoIdDeLista(true);
  A.guardarNota(suNota, undefined, nota({ titulo: 'SECRETO', texto: 'SECRETO texto' }));
  assert.ok(!A.hayPendientes() && A.porEnviar() === 0); // Ni siquiera parece que falte algo por enviar.
  const comun = A.crearLista('Mercadona');
  A.anadir(comun, 'Leche');
  await s.sincronizar();
  // Comprar deja un recuerdo para sugerirlo: tampoco puede salir, ni aunque se elimine la lista.
  A.editar(A.articulosDe(tienda)[0].id, { hecho: true });
  A.quitarComprado(tienda);
  A.anadir(comun, 'Huevos');
  await s.sincronizar();
  A.guardarModelo('SECRETO modelo', regalos);
  A.duplicarLista(regalos);
  for (const id of [tienda, regalos, suNota]) A.borrarLista(id);
  A.anadir(comun, 'Pan');
  await s.sincronizar();
  nadaDe('SECRETO');
  nadaDe('secreta1');
  await en('luis');
  assert.deepEqual([A.listas().length, A.notas().length, A.modelos().length], [1, 0, 0]);
  assert.deepEqual(textos(A.listas()[0].id), ['Leche', 'Huevos', 'Pan']);
});

test('sigue aquí después de sincronizar, y lo que hacen los demás no la toca', async () => {
  await en('ana');
  const id = A.crearLista('Mía', '', false, false, true);
  A.anadir(id, 'Pan');
  await en('luis');
  A.anadir(A.crearLista('Mercadona'), 'Leche');
  await s.sincronizar();
  await en('ana');
  assert.deepEqual(textos(id), ['Pan']);
  assert.equal(A.listas().length, 2);
  assert.ok(iguales(A.datosCompartidos(), A.leerEstado().base));
});

test('una que se comparte y otra que no pueden llamarse igual, y no se juntan', async () => {
  await en('luis');
  A.anadir(A.crearLista('Regalos', '', true), 'Bufanda');
  await s.sincronizar();
  await en('ana', false);
  const mia = A.crearLista('Regalos', '', true, false, true);
  A.anadir(mia, 'SECRETO');
  assert.equal(A.crearLista('regalos', '', true, false, true), mia);
  const comun = A.crearLista('Regalos', '', true);
  assert.notEqual(comun, mia);
  A.anadir(comun, 'Libro');
  await conectarA('demo/lista'); // La primera vez se juntan las que se llaman igual: la que se comparte, y solo esa.
  await s.sincronizar();
  nadaDe('SECRETO');
  assert.deepEqual(textos(mia), ['SECRETO']);
  const otras = A.futuras().filter((l) => l.nombre === 'Regalos' && l.id !== mia);
  assert.equal(otras.length, 1);
  assert.deepEqual(textos(otras[0].id).sort(), ['Bufanda', 'Libro']);
});

test('al dejar de compartirla desaparece de los demás, y aquí sigue entera', async () => {
  await en('ana');
  const id = A.crearLista('Farmacia', 'verde');
  A.anadirVarios(id, [{ texto: 'Tiritas', cantidad: '2' }, { texto: 'Gasas', foto: 'foto1' }, { texto: 'Alcohol' }]);
  A.editar(A.articulosDe(id)[2].id, { hecho: true });
  A.quitarComprado(id); // Ya hay algo que sugerir.
  A.borrarArticulos([A.anadir(id, 'Algodón')]);
  await s.sincronizar();
  await en('luis');
  assert.equal(A.listas().length, 1);

  await en('ana');
  const mia = A.nuevoIdDeLista(true);
  assert.equal(A.mudarLista(id, mia), false); // Falta la copia de una foto: no se hace nada.
  assert.ok(A.buscarLista(id));
  assert.equal(A.mudarLista(id, mia, { foto1: 'foto2' }), true);
  assert.deepEqual(textos(mia), ['Tiritas', 'Gasas']);
  assert.deepEqual([A.buscarLista(mia).color, A.articulosDe(mia)[0].cantidad, A.articulosDe(mia)[1].foto], ['verde', '2', 'foto2']);
  assert.ok(Object.values(A.datos().habituales).every((h) => h.lista === mia));
  assert.deepEqual(A.papelera().entradas.map((e) => [e.tipo, e.registro.texto, e.lista]), [['articulo', 'Algodón', mia]]); // Lo borrado antes también es suyo.
  await s.sincronizar();
  const { listas, articulos, habituales } = JSON.parse(github['demo/lista'].texto);
  assert.deepEqual([listas, articulos, habituales], [{}, {}, {}]);
  await en('luis');
  assert.equal(A.listas().length, 0);
});

test('y al compartirla la ven todos', async () => {
  await en('ana');
  const mia = A.crearLista('Obra', '', true, false, true);
  A.anadir(mia, 'Pintura', { foto: 'foto1' });
  A.borrarArticulos([A.anadir(mia, 'SECRETO')]);
  const id = A.nuevoIdDeLista(false);
  A.mudarLista(mia, id, { foto1: 'foto2' });
  assert.ok(A.hayPendientes());
  await s.sincronizar();
  await en('luis');
  assert.deepEqual(A.articulosDe(A.futuras().find((l) => l.nombre === 'Obra').id).map((a) => [a.texto, a.foto]), [['Pintura', 'foto2']]);
  nadaDe('SECRETO');
  assert.ok(!github['demo/lista'].texto.includes('aqui-') && !github['demo/lista'].texto.includes('venia'));
});

test('al compartir una tienda no salen las cosas que se compraron y ya no están', async () => {
  await en('ana');
  const mia = A.crearLista('Tienda', '', false, false, true);
  A.editar(A.anadir(mia, 'SECRETO'), { hecho: true });
  A.quitarComprado(mia);
  A.anadir(mia, 'Pan');
  assert.equal(Object.keys(A.datos().habituales).length, 1);
  const comun = A.nuevoIdDeLista(false);
  A.mudarLista(mia, comun);
  await s.sincronizar();
  nadaDe('SECRETO');
  assert.deepEqual(textos(comun), ['Pan']);
});

test('si otra persona la estaba cambiando justo entonces, lo suyo no se pierde ni se mezcla con lo de aquí', async () => {
  await en('ana');
  const id = A.crearLista('Regalos', '', true);
  A.anadirVarios(id, [{ texto: 'Reloj' }, { texto: 'Libro' }]);
  await s.sincronizar();
  await en('luis');
  await en('ana');
  const mia = A.nuevoIdDeLista(true);
  A.mudarLista(id, mia); // Aún no se ha enviado.
  A.editar(A.articulosDe(mia)[0].id, { nota: 'SECRETO' });
  const deAna = memoria;
  await en('luis');
  A.editar(A.articulosDe(id).find((a) => a.texto === 'Libro').id, { nota: 'De tapa dura' });
  await s.sincronizar();
  assert.equal(memoria === deAna, false);
  await en('ana');
  await s.sincronizar();
  nadaDe('SECRETO');
  assert.deepEqual(A.articulosDe(mia).map((a) => [a.texto, a.nota]), [['Reloj', 'SECRETO'], ['Libro', undefined]]);
  await en('luis');
  assert.deepEqual(A.articulosDe(id).map((a) => [a.texto, a.nota]), [['Libro', 'De tapa dura']]);
});

test('lo que se guarda tarde, desde otra pestaña o al deshacer, va a la de ahora y no vuelve a compartirse', async () => {
  await en('ana');
  const id = A.crearLista('Regalos', '', true);
  const reloj = A.anadir(id, 'Reloj');
  const deNota = A.nuevoId();
  A.guardarNota(deNota, undefined, nota({ titulo: 'Wifi', texto: 'Uno' }));
  const abierta = A.leerNota(deNota);
  await s.sincronizar();
  const borrado = A.borrarArticulos([A.anadir(id, 'Bufanda')]);
  const [mia, miNota] = [A.nuevoIdDeLista(true), A.nuevoIdDeLista(true)];
  A.mudarLista(id, mia);
  A.mudarLista(deNota, miNota);
  A.restaurar(borrado);
  A.editar(reloj, { nota: 'SECRETO' }, { lista: id, texto: 'Reloj' });
  A.guardarNota(deNota, abierta, nota({ titulo: 'Wifi', texto: 'Uno\nSECRETO' }));
  await s.sincronizar();
  nadaDe('SECRETO');
  assert.ok(!A.buscarLista(id) && !A.leerNota(deNota));
  assert.ok(textos(mia).includes('Bufanda'));
  assert.equal(A.leerNota(miNota).texto, 'Uno\nSECRETO');
  assert.ok(esNota(A.datos(), miNota));
  assert.deepEqual(JSON.parse(github['demo/lista'].texto).listas, {});
});

test('lo que se borró cuando era solo de aquí, al recuperarlo ya compartida no lleva nada de antes', async () => {
  await en('ana');
  const mia = A.nuevoIdDeLista(true);
  A.guardarNota(mia, undefined, nota({ titulo: 'Wifi', texto: 'Clave' }));
  A.borrarArticulos([`${mia}-n`]);
  const comun = A.nuevoIdDeLista(false);
  A.mudarLista(mia, comun);
  A.sacarDePapelera(A.papelera().entradas[0]);
  await s.sincronizar();
  nadaDe('aqui-');
  assert.equal(A.leerNota(comun).texto, 'Clave');
});

test('la lista de Futuras de siempre también puede dejar de compartirse', async () => {
  await en('ana');
  A.anadir(FUTURAS, 'SECRETO');
  const mia = A.nuevoIdDeLista(true);
  A.mudarLista(FUTURAS, mia);
  A.anadir(FUTURAS, 'Silla');
  await s.sincronizar();
  nadaDe('SECRETO');
  assert.deepEqual(textos(mia), ['SECRETO']);
  await en('luis');
  assert.deepEqual(textos(FUTURAS), ['Silla']);
});

test('con contraseña se cierra y se abre aquí, sin que haya nada que enviar', async () => {
  await en('ana');
  const id = A.crearLista('SECRETO', '', true, false, true);
  A.anadir(id, 'Reloj');
  assert.equal(await conContrasena(id, 'primera clave'), id);
  assert.ok(Array.isArray(await A.cerrarLista(id))); // Una que se comparte no se cierra con cambios sin enviar; esta nunca los tiene.
  assert.equal(A.buscarLista(id).cerrada, true);
  assert.ok(!JSON.stringify([...memoria]).includes('Reloj'));
  assert.equal(A.mudarLista(id, A.nuevoIdDeLista(false)), false); // Cerrada, no se sabe lo que lleva.
  await s.sincronizar();
  assert.equal(await A.abrirLista(id, 'otra clave'), false);
  assert.equal(await A.abrirLista(id, 'primera clave'), true);
  assert.deepEqual(textos(id), ['Reloj']);
  const comun = A.nuevoIdDeLista(false);
  nadaDe('SECRETO');
  A.mudarLista(id, comun);
  await s.sincronizar();
  assert.ok(!github['demo/lista'].texto.includes('Reloj'));
  await en('luis');
  assert.equal(await A.abrirLista(comun, 'primera clave'), true); // Se comparte con la misma contraseña.
  assert.deepEqual(textos(comun), ['Reloj']);
});

test('no se pierde al pasar a otro repositorio ni al desconectar, y su papelera tampoco', async () => {
  await en('ana');
  A.anadir(A.crearLista('Mercadona'), 'Leche');
  const id = A.crearLista('Mía', '', false, false, true);
  A.anadir(id, 'SECRETO');
  A.borrarArticulos([A.anadir(id, 'Borrado')]);
  await conContrasena(id, 'primera clave');
  await s.sincronizar();
  await conectarA('demo/otra');
  assert.deepEqual(A.listas().map((l) => l.nombre), ['Mía']);
  assert.deepEqual(textos(id), ['SECRETO']);
  assert.deepEqual(A.papelera().entradas.map((e) => e.registro.texto), ['Borrado']);
  assert.ok(Array.isArray(await A.cerrarLista(id))); // La clave sigue estando.
  await A.abrirLista(id, 'primera clave');
  s.desconectar();
  assert.deepEqual(textos(id), ['SECRETO']);
  nadaDe('SECRETO');
});

test('mover algo entre una que se comparte y otra que no', async () => {
  await en('ana');
  const comun = A.crearLista('Mercadona');
  const mia = A.crearLista('Mía', '', false, false, true);
  const id = A.anadir(comun, 'Pan');
  await s.sincronizar();
  A.editar(id, { lista: mia, nota: 'SECRETO' });
  await s.sincronizar();
  nadaDe('SECRETO');
  assert.deepEqual(JSON.parse(github['demo/lista'].texto).articulos, {});
  assert.deepEqual(textos(mia), ['Pan']);
  A.editar(id, { lista: comun, nota: undefined });
  await s.sincronizar();
  await en('luis');
  assert.deepEqual(textos(comun), ['Pan']);
});

test('el menú se comparte, pero no dice a qué lista se han pasado los ingredientes', async () => {
  await en('ana');
  const mia = A.crearLista('Mía', '', false, false, true);
  const plato = A.nuevoId();
  A.ponerPlato(plato, { dia: '2026-12-30', texto: 'Lentejas', ingredientes: 'Chorizo' });
  A.pasarALaCompra(mia, [{ texto: 'Chorizo' }], [plato]);
  await s.sincronizar();
  nadaDe('Mía');
  assert.deepEqual(textos(mia), ['Chorizo']);
  const [enviadoDelPlato] = Object.values(JSON.parse(github['demo/lista'].texto).menu);
  assert.deepEqual([enviadoDelPlato.texto, enviadoDelPlato.repasado], ['Lentejas', 'Chorizo']);
});

test('la copia la lleva, y al recuperarla sigue sin compartirse', async () => {
  await en('ana');
  const id = A.crearLista('Mía', '', true, false, true);
  A.anadir(id, 'SECRETO');
  const cerrada = A.crearLista('Cerrada', '', true, false, true);
  A.anadir(cerrada, 'SECRETO dos');
  await conContrasena(cerrada, 'primera clave');
  const { local, claves } = A.leerEstado();
  const copia = leerCopia(escribirCopia(await cerrar(local, claves), {}).join('')).datos;
  A.anadir(cerrada, 'Otra cosa'); // Ahora no es lo mismo: la de la copia vuelve aparte.
  await A.cerrarLista(cerrada);
  A.borrarLista(id);
  const grupos = loQueFalta(copia, A.datos(), A.nuevoId);
  assert.equal(grupos.length, 2);
  A.recuperar(grupos);
  assert.deepEqual(textos(id), ['SECRETO']);
  assert.ok(A.futuras().filter((l) => l.id !== FUTURAS).every((l) => esDeAqui(l.id)));
  await s.sincronizar();
  nadaDe('SECRETO');
  nadaDe('Cerrada');
});

test('de la que ha dejado de compartirse, la copia de antes no viene marcada', async () => {
  await en('ana');
  const id = A.crearLista('Regalos', '', true);
  A.anadir(id, 'Reloj');
  A.anadir(FUTURAS, 'Silla');
  const copia = structuredClone(A.datos());
  A.mudarLista(id, A.nuevoIdDeLista(true));
  A.mudarLista(FUTURAS, A.nuevoIdDeLista(true));
  assert.deepEqual(loQueFalta(copia, A.datos(), A.nuevoId).map((g) => [g.nombre, g.mudada, g.conviene]), [['Varios', true, false], ['Regalos', true, false]]);
});

test('una versión anterior que la recupere de una copia no se la enseña a los demás actualizados', async () => {
  await en('luis');
  A.crearLista('Mercadona');
  await s.sincronizar();
  const archivo = JSON.parse(github['demo/lista'].texto);
  archivo.listas['aqui-x'] = { nombre: 'Colada', creada: 1 };
  archivo.articulos.y = { lista: 'aqui-x', texto: 'SECRETO', creado: 1 };
  github['demo/lista'] = { texto: JSON.stringify({ ...archivo, rev: archivo.rev + 1 }), version: github['demo/lista'].version + 1 };
  await en('ana');
  assert.deepEqual(A.listas().map((l) => l.nombre), ['Mercadona']);
  assert.equal(JSON.stringify(A.datos()).includes('SECRETO'), false);
});

test('lo guardado por una pestaña con la versión anterior no lo enseña, ni lo pierde', async () => {
  await en('ana');
  const id = A.crearLista('SECRETO', '', true, false, true);
  A.anadir(id, 'SECRETO reloj');
  A.borrarArticulos([A.anadir(id, 'SECRETO tarta')]);
  await conContrasena(id, 'primera clave');
  // Esa versión lee `local`, `papelera` y `claves`, y al guardar deja como esté lo que no conoce.
  const guardado = JSON.parse(memoria.get('compra:datos'));
  assert.ok(!JSON.stringify([guardado.local, guardado.papelera]).includes('SECRETO'));
  guardado.local.listas.m = { nombre: 'Mercadona', creada: 1 };
  memoria.set('compra:datos', JSON.stringify({ ...guardado, claves: {}, previos: [guardado.sello, ...guardado.previos], sello: 'otro' }));
  avisarDe('compra:datos');
  assert.deepEqual([A.listas().map((l) => l.nombre), textos(id)], [['Mercadona'], ['SECRETO reloj']]);
  assert.equal(A.papelera().entradas.length, 1);
  assert.ok(Array.isArray(await A.cerrarLista(id))); // La clave no se ha perdido.
  await s.sincronizar();
  nadaDe('SECRETO');
});

test('cada parte por separado', () => {
  const datos = {
    listas: { m: { nombre: 'M' }, 'aqui-r': { nombre: 'R' } },
    articulos: { a: { lista: 'm', texto: 'A' }, b: { lista: 'aqui-r', texto: 'B' }, c: { lista: 'aqui-ya-no-esta', texto: 'C' } },
    habituales: { h: { lista: 'aqui-ya-no-esta', texto: 'H' } }, menu: { p: { texto: 'P' } },
  };
  assert.deepEqual(compartido(datos), { listas: { m: { nombre: 'M' } }, articulos: { a: { lista: 'm', texto: 'A' } }, habituales: {}, menu: datos.menu });
  assert.deepEqual(Object.keys(soloDeAqui(datos).articulos), ['b', 'c']);
  assert.equal(compartido({ ...datos, habituales: undefined }).habituales, undefined); // Una versión muy antigua no los tiene.
  const unidas = unirPorNombre({ ...datos, menu: {} }, { listas: { z: { nombre: 'R' } } });
  assert.equal(unidas.articulos.b.lista, 'aqui-r');
});
