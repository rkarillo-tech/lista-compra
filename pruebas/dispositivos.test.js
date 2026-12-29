// Varios dispositivos que comparten una lista, con un GitHub en memoria. Ninguna petición sale de aquí.
import assert from 'node:assert/strict';
import test from 'node:test';
import { claveDe, cerrar, nuevoCandado } from '../js/candado.js';
import { escribirCopia, leerCopia, loQueFalta } from '../js/copia.js';
import { fotosDe } from '../js/fusion.js';
import { aBase64 } from '../js/github.js';

const ventana = new EventTarget();
globalThis.addEventListener = ventana.addEventListener.bind(ventana);
globalThis.document = new EventTarget();
let memoria = new Map();
let lleno = false;
Object.defineProperty(globalThis, 'localStorage', { value: {
  getItem: (clave) => memoria.get(clave) ?? null,
  setItem: (clave, valor) => {
    if (lleno) throw new Error('QuotaExceededError');
    memoria.set(clave, valor);
  },
  removeItem: (clave) => memoria.delete(clave),
} });
const A = await import('../js/almacen.js');
const s = await import('../js/sincro.js');

const PRIMERA = 'contrasena1';
const SEGUNDA = 'contrasena2';
const repos = {}; // nombre -> { texto, version, publico }
globalThis.fetch = async (url, { method, body, headers }) => {
  const nombre = url.match(/repos\/(demo\/\w+)/)[1];
  const repo = (repos[nombre] ??= { texto: null, version: 0, publico: false, escrituras: 0 });
  if (url.includes('/git/trees/')) return new Response('{}', { status: 404 });
  if (!url.endsWith('/lista.json')) return Response.json({ private: !repo.publico, full_name: nombre });
  if (method === 'PUT') {
    const { content, sha } = JSON.parse(body);
    if (repo.texto && sha !== `s${repo.version}`) return new Response('{}', { status: 409 });
    repo.texto = Buffer.from(content, 'base64').toString();
    repo.version += 1;
    repo.escrituras += 1;
    return Response.json({ content: { sha: `s${repo.version}` } });
  }
  if (!repo.texto) return new Response('{}', { status: 404 });
  if (headers['If-None-Match'] === `"${repo.version}"`) return new Response(null, { status: 304 });
  return Response.json({ content: aBase64(repo.texto), sha: `s${repo.version}`, size: repo.texto.length }, { headers: { ETag: `"${repo.version}"` } });
};
const github = () => repos['demo/lista'];
const aMano = (cambiar) => { // Alguien toca lista.json en GitHub.
  const datos = JSON.parse(github().texto);
  cambiar(datos);
  github().texto = JSON.stringify(datos);
  github().version += 1;
};

s.iniciar(() => {});
const dispositivos = {};
const avisarDe = (key) => ventana.dispatchEvent(Object.assign(new Event('storage'), { key }));
async function en(nombre) {
  memoria = new Map(); // Que no pase de un dispositivo a otro lo que solo está en la memoria.
  avisarDe(null);
  memoria = dispositivos[nombre] ??= new Map();
  avisarDe(null);
  await s.sincronizar();
}
/** Sin que llegue lo que han hecho los demás. */
function sinRed(nombre) {
  memoria = new Map(); // Que no parezca otra pestaña del dispositivo anterior.
  avisarDe('compra:datos');
  memoria = dispositivos[nombre];
  avisarDe('compra:datos');
}
const conectar = (repo = 'demo/lista') => s.conectar({ repo, llave: 'prueba' }, () => true);
async function ponerContrasena(id, contrasena) {
  const candado = nuevoCandado();
  A.ponerCandado(id, candado, await claveDe(candado, contrasena));
}
const enLista = (id) => A.articulosDe(id).map(({ texto, cantidad, nota }) => [texto, cantidad, nota].filter(Boolean).join(' '));
const copiaDe = async () => leerCopia(escribirCopia(await cerrar(A.datos(), A.leerEstado().claves), {}).join('')).datos;

/** Una lista con contraseña, abierta en los dispositivos de Ana y de Luis. Eva no la sabe. Acaba en el de Ana. */
async function secreta(...articulos) {
  await en('ana');
  const id = A.crearLista('Secreta');
  await ponerContrasena(id, PRIMERA);
  const ids = articulos.map((a) => A.anadir(id, a.texto, a));
  await conectar();
  await en('luis');
  await conectar();
  await A.abrirLista(id, PRIMERA);
  await s.sincronizar();
  await en('eva');
  await conectar();
  await en('ana');
  return { id, ids };
}
const ficha = (id) => {
  const { id: _, ...original } = A.articulosDe(id)[0];
  return original;
};

test.beforeEach(() => {
  lleno = false;
  for (const nombre of Object.keys(dispositivos)) delete dispositivos[nombre];
  for (const nombre of Object.keys(repos)) delete repos[nombre];
});
test.after(() => {
  s.desconectar();
  setTimeout(() => process.exit(), 50); // La sincronización deja un reloj en marcha.
});

test('al eliminar una tienda con contraseña no queda a la vista lo que se compró, y deshacer lo recupera', async () => {
  const { id, ids } = await secreta({ texto: 'Anillo', precio: 50 });
  A.editar(ids[0], { hecho: true });
  A.quitarComprado(id);
  await s.sincronizar();
  const borrado = A.borrarLista(id);
  await s.sincronizar();
  assert.ok(!github().texto.includes('Anillo'));
  A.restaurar(borrado);
  await s.sincronizar();
  assert.deepEqual([s.leerEstado().tipo, A.habituales()], ['al-dia', ['Anillo']]);
  assert.ok(github().texto.includes('Secreta') && !github().texto.includes('Anillo'));
  A.borrarLista(id);
  await s.sincronizar();
  await en('eva');
  assert.deepEqual([A.listas(), A.habituales()], [[], []]);
});

test('tampoco si se compró sin conexión mientras otra persona la eliminaba', async () => {
  const { id, ids } = await secreta({ texto: 'Anillo' });
  await en('luis');
  A.borrarLista(id);
  await s.sincronizar();
  sinRed('ana');
  A.editar(ids[0], { hecho: true });
  A.quitarComprado(id);
  await en('ana');
  assert.ok(!github().texto.includes('Anillo'));
});

test('de una tienda sin contraseña se siguen sugiriendo sus cosas al eliminarla', async () => {
  await en('ana');
  const id = A.crearLista('Panadería');
  A.editar(A.anadir(id, 'Pan'), { hecho: true });
  A.quitarComprado(id);
  A.borrarLista(id);
  assert.deepEqual(A.habituales(), ['Pan']);
});

for (const [como, guardar] of [
  ['guardar una ficha que estaba abierta', (id, [articulo], original) => A.editar(articulo, { nota: 'Privada' }, original)],
  ['añadir desde una ficha que estaba abierta', (id) => A.anadir(id, 'Collar', { nota: 'Privada' })],
  ['deshacer un borrado', (id, ids, original, borrado) => A.restaurar(borrado)],
]) {
  test(`${como} cuando otro ha eliminado la lista la hace volver con su contraseña`, async () => {
    const { id, ids } = await secreta({ texto: 'Anillo' });
    const original = ficha(id);
    const borrado = como.startsWith('deshacer') && A.borrarArticulos(ids);
    await s.sincronizar();
    await en('luis');
    A.borrarLista(id);
    await s.sincronizar();
    sinRed('ana');
    await s.sincronizar();
    assert.deepEqual(A.listas(), []);
    assert.equal(A.tieneCandado(id), true);
    guardar(id, ids, original, borrado);
    await s.sincronizar();
    assert.equal(s.leerEstado().tipo, 'al-dia');
    for (const secreto of ['Anillo', 'Collar', 'Privada']) assert.ok(!github().texto.includes(secreto), secreto);
    assert.equal(A.articulosDe(id).length, 1);
    await en('eva');
    assert.deepEqual(A.listas().map((l) => [l.nombre, l.cerrada]), [['Secreta', true]]);
  });
}

test('si vuelve y la eliminan otra vez, lo que se guarda entretanto tampoco queda a la vista', async () => {
  const { id, ids } = await secreta({ texto: 'Anillo' }, { texto: 'Libro' });
  const original = ficha(id);
  const borrado = A.borrarLista(id);
  await s.sincronizar();
  const guardado = github().texto;
  await en('luis');
  A.restaurar({ listas: { [id]: borrado.listas[id] }, articulos: borrado.articulos });
  await s.sincronizar();
  await en('eva'); // En su dispositivo la lista está cerrada: es como quien no llegó a abrirla con la contraseña nueva.
  A.editar(ids[0], { nota: 'Privada' }, original);
  A.restaurar(borrado);
  assert.equal(guardado.includes('Anillo'), false);
  sinRed('luis');
  A.borrarLista(id);
  await s.sincronizar();
  for (const otro of ['eva', 'ana', 'eva', 'luis', 'eva']) {
    await en(otro);
    assert.ok(!/Anillo|Libro|Privada/.test(github().texto), otro);
  }
});

test('recuperar una copia de una lista cerrada no quita nada de la que hay', async () => {
  const { id, ids } = await secreta({ texto: 'Antes' }, { texto: 'Fijo' });
  const copia = await copiaDe();
  A.editar(ids[0], { texto: 'Actual' });
  await s.sincronizar();
  assert.equal((await A.cerrarLista(id)).length, 0);
  A.recuperar(loQueFalta(copia, A.datos(), A.nuevoId));
  await s.sincronizar();
  const recuperada = A.listas().find((l) => l.nombre === 'Secreta (copia)').id;
  await A.abrirLista(recuperada, PRIMERA);
  await s.sincronizar();
  const esperado = [['Secreta', ['Actual', 'Fijo']], ['Secreta (copia)', ['Antes', 'Fijo']]];
  const listas = () => A.listas().map((l) => [l.nombre, enLista(l.id).sort()]).sort((a, b) => a[0].length - b[0].length);
  assert.deepEqual(listas(), esperado);
  for (const otro of ['luis', 'ana', 'luis']) {
    await en(otro);
    assert.deepEqual(listas(), esperado);
  }
  A.editar(A.articulosDe(recuperada)[0].id, { nota: 'x' });
  await s.sincronizar();
  const { escrituras } = github();
  for (const otro of ['ana', 'luis', 'ana']) await en(otro);
  assert.deepEqual(enLista(id).sort(), ['Actual', 'Fijo']);
  assert.equal(github().escrituras, escrituras); // Ningún dispositivo rehace lo del otro.
});

test('recuperar una lista eliminada no se lleva lo que se había movido a otra', async () => {
  const { id, ids } = await secreta({ texto: 'Reloj' });
  const copia = await copiaDe();
  const otra = A.crearLista('Otra');
  A.editar(ids[0], { lista: otra });
  A.borrarLista(id);
  await s.sincronizar();
  await en('eva');
  A.recuperar(loQueFalta(copia, A.datos(), A.nuevoId));
  await A.abrirLista(id, PRIMERA);
  await s.sincronizar();
  assert.deepEqual([enLista(id), enLista(otra)], [['Reloj'], ['Reloj']]);
});

test('lo movido a otra lista mientras cambiaban la contraseña se queda donde se movió', async () => {
  const { id, ids } = await secreta({ texto: 'Reloj' });
  const otra = A.crearLista('Otra');
  await s.sincronizar();
  await en('luis');
  await ponerContrasena(id, SEGUNDA);
  await s.sincronizar();
  sinRed('ana');
  A.editar(ids[0], { lista: otra });
  await en('ana');
  await en('luis');
  assert.deepEqual([enLista(id), enLista(otra)], [[], ['Reloj']]);
  await en('ana');
  await A.abrirLista(id, SEGUNDA);
  await s.sincronizar();
  assert.deepEqual([enLista(id), enLista(otra)], [[], ['Reloj']]);
});

test('al cambiar la contraseña se juntan los cambios de los dos', async () => {
  const { id, ids } = await secreta({ texto: 'Leche', cantidad: '1' }, { texto: 'Pan' }, { texto: 'Té' }, { texto: 'Sal' });
  await en('luis');
  await ponerContrasena(id, SEGUNDA);
  A.editar(ids[0], { cantidad: '6' });
  A.editar(ids[3], { nota: 'gorda' });
  A.anadir(id, 'Uvas');
  await s.sincronizar();
  sinRed('ana');
  A.editar(ids[0], { nota: 'Desnatada' });
  A.borrarArticulos([ids[1], ids[3]]);
  A.anadir(id, 'Queso');
  await en('ana');
  assert.ok(!/Desnatada|Queso/.test(github().texto));
  assert.deepEqual(A.retenidos(), [{ id, nombre: 'Secreta', cuantos: 4 }]);
  assert.equal(await A.abrirLista(id, SEGUNDA), true);
  await s.sincronizar();
  // Lo que uno quita y otro cambia se conserva.
  const esperado = ['Leche 6 Desnatada', 'Queso', 'Sal gorda', 'Té', 'Uvas'];
  assert.deepEqual(enLista(id).sort(), esperado);
  assert.deepEqual(A.retenidos(), []);
  await en('luis');
  assert.deepEqual(enLista(id).sort(), esperado);
});

test('también si se la quitan, o si la ficha estaba abierta', async () => {
  const { id, ids } = await secreta({ texto: 'Leche', cantidad: '1', nota: 'vieja' });
  const original = ficha(id);
  await en('luis');
  await ponerContrasena(id, SEGUNDA);
  A.editar(ids[0], { cantidad: '6' });
  await s.sincronizar();
  sinRed('ana');
  await s.sincronizar();
  A.editar(ids[0], { nota: undefined, pasillo: 'lacteos' }, original);
  await s.sincronizar();
  assert.equal(A.retenidos().length, 1);
  await en('luis');
  A.quitarCandado(id);
  await s.sincronizar();
  await en('ana');
  assert.deepEqual([enLista(id), A.retenidos()], [['Leche 6'], []]);
  await s.sincronizar();
  await en('luis');
  assert.deepEqual([enLista(id), A.articulosDe(id)[0].pasillo], [['Leche 6'], 'lacteos']);
});

test('con cambios retenidos no se cambia de repositorio, salvo que la lista ya no exista', async () => {
  const { id, ids } = await secreta({ texto: 'Leche' });
  await en('luis');
  await ponerContrasena(id, SEGUNDA);
  await s.sincronizar();
  sinRed('ana');
  A.editar(ids[0], { nota: 'Desnatada' });
  await en('ana');
  await assert.rejects(conectar('demo/otra'), /«Secreta».*contraseña nueva/);
  await en('luis');
  A.borrarLista(id);
  await s.sincronizar();
  await en('ana');
  await s.sincronizar();
  assert.deepEqual([A.listas(), A.retenidos()], [[], []]);
  assert.equal(await conectar('demo/otra'), true);
});

test('sin sitio en el dispositivo no se da nada por guardado, y se dice', async () => {
  await en('ana');
  const id = A.crearLista('Panadería');
  lleno = true;
  assert.throws(() => A.anadir(id, 'Pan'), (e) => e instanceof A.ErrorSinSitio && /no queda sitio/.test(e.message));
  assert.deepEqual(A.articulosDe(id), []);
});

test('lo mal escrito en lista.json se arregla con lo que se sabía, y quien no lo sabía no lo borra', async () => {
  await en('ana');
  const id = A.crearLista('Panadería');
  const pan = A.anadir(id, 'Pan');
  A.anadir(id, 'Bollo');
  A.ponerPlato(null, { texto: 'Sopa', dia: '2026-12-29', momento: 'cena' });
  await conectar();
  aMano((d) => {
    d.articulos[pan].texto = 5;
    d.listas[id].nombre = '';
    Object.values(d.menu)[0].dia = 'ayer';
  });
  const roto = github().texto;
  await en('nuevo');
  await conectar().catch(() => {});
  assert.equal(s.leerEstado().tipo, 'error');
  assert.match(s.leerEstado().mensaje, /mal escrito/);
  A.crearLista('Otra');
  await s.sincronizar();
  assert.equal(github().texto, roto);
  await en('ana');
  assert.deepEqual([s.leerEstado().tipo, enLista(id).sort(), A.platos().length], ['al-dia', ['Bollo', 'Pan'], 1]);
  await en('nuevo');
  assert.equal(s.leerEstado().tipo, 'al-dia');
  assert.deepEqual(enLista(id).sort(), ['Bollo', 'Pan']);
});

for (const campo of ['candado', 'cerrada']) {
  test(`una lista con contraseña a la que le falta \`${campo}\` en el archivo no se vacía ni se descubre`, async () => {
    const { id, ids } = await secreta({ texto: 'Anillo' });
    sinRed('ana');
    aMano((d) => delete d.listas[id][campo]);
    A.editar(ids[0], { nota: 'Privada' });
    await en('ana');
    assert.ok(!/Anillo|Privada/.test(github().texto));
    assert.deepEqual(enLista(id), ['Anillo Privada']);
    await en('luis');
    assert.deepEqual(enLista(id), ['Anillo Privada']);
    await en('eva');
    assert.deepEqual(A.listas().map((l) => l.cerrada), [true]);
  });
}

test('deshacer un borrado no pisa lo que otra persona haya cambiado', async () => {
  await en('ana');
  const id = A.crearLista('Panadería');
  const pan = A.anadir(id, 'Pan', { cantidad: '1' });
  await conectar();
  await en('luis');
  await conectar();
  A.editar(pan, { cantidad: '3' });
  await s.sincronizar();
  sinRed('ana');
  const borrado = A.borrarLista(id);
  await s.sincronizar();
  A.restaurar(borrado);
  await s.sincronizar();
  assert.deepEqual(enLista(id), ['Pan 3']);
});

test('una lista creada con contraseña nunca ha estado sin ella', async () => {
  await en('ana');
  await conectar();
  const candado = nuevoCandado();
  const id = A.crearConCandado({ nombre: 'Diario ', color: 'verde', futura: true }, candado, await claveDe(candado, PRIMERA));
  A.anadir(id, 'Anillo');
  await s.sincronizar();
  assert.ok(github().texto.includes('"Diario"') && !github().texto.includes('Anillo'));
});

test('al cambiar la contraseña o cerrar la lista no quedan claves antiguas en el dispositivo', async () => {
  const { id } = await secreta({ texto: 'Anillo' });
  await ponerContrasena(id, SEGUNDA);
  await s.sincronizar();
  assert.equal(Object.keys(A.leerEstado().claves).length, 1);
  await A.cerrarLista(id);
  assert.deepEqual(A.leerEstado().claves, {});
  await en('luis');
  assert.deepEqual(A.leerEstado().claves, {});
});

test('si el repositorio se hace público se deja de enviar y se avisa', async () => {
  await en('ana');
  const id = A.crearLista('Panadería');
  await conectar();
  github().publico = true;
  await en('ana'); // Como al volver a abrir la aplicación.
  A.anadir(id, 'Pan');
  await s.sincronizar();
  assert.match(s.leerEstado().mensaje, /público/);
  assert.ok(!github().texto.includes('Pan"'));
  github().publico = false;
  await s.sincronizar();
  assert.equal(s.leerEstado().tipo, 'al-dia');
  assert.ok(github().texto.includes('Pan"'));
  assert.equal(fotosDe(A.datos()).size, 0);
});

// --- Papelera, cambios por enviar y copias de una lista ---

const enPapelera = () => A.papelera().entradas.map((e) => (e.tipo === 'lista' ? `${e.registro.nombre} (${Object.keys(e.articulos ?? {}).length})` : e.registro.texto)).sort();

test('lo que borra cualquiera queda en la papelera de todos, y vuelve con su lista aunque ya no exista', async () => {
  await en('ana');
  const id = A.crearLista('Mercado');
  const [pan, sal] = ['Pan', 'Sal'].map((texto) => A.anadir(id, texto, { cantidad: '2' }));
  await conectar();
  await en('luis');
  await conectar();
  A.borrarArticulos([pan]);
  await s.sincronizar();
  A.editar(sal, { hecho: true });
  A.quitarComprado(id);
  A.borrarLista(id);
  await s.sincronizar();
  assert.deepEqual(enPapelera(), ['Mercado (0)', 'Pan']);
  await en('ana');
  assert.deepEqual(A.listas(), []);
  assert.deepEqual(enPapelera(), ['Mercado (2)']); // Aquí ha llegado todo de una vez.
  const deshacer = A.sacarDePapelera(A.papelera().entradas[0]);
  assert.deepEqual([A.listas().map((l) => l.nombre), enLista(A.listas()[0].id).sort()], [['Mercado'], ['Pan 2', 'Sal 2']]);
  deshacer();
  assert.deepEqual(enLista(id), []);
  assert.deepEqual(enPapelera(), ['Mercado (2)']);
  assert.ok(!github().texto.includes('papelera'));
});

test('deshacer un borrado lo saca de la papelera, y deshacer un añadido no lo mete', async () => {
  await en('ana');
  const id = A.crearLista('Mercado');
  const pan = A.anadir(id, 'Pan');
  const borrado = A.borrarArticulos([pan]);
  assert.deepEqual(enPapelera(), ['Pan']);
  A.restaurar(borrado);
  assert.deepEqual(enPapelera(), []);
  A.anadirVarios(id, [{ texto: 'Sal' }, { texto: 'Ajo' }]).deshacer();
  A.duplicarLista(id).deshacer();
  assert.deepEqual([enPapelera(), A.listas().length], [[], 1]);
  A.borrarLista(id);
  assert.deepEqual(enPapelera(), ['Mercado (1)']);
  A.vaciarPapelera();
  assert.deepEqual(enPapelera(), []);
});

test('lo borrado de una lista con contraseña se cifra al cerrarla aquí y vuelve al abrirla', async () => {
  const { id, ids } = await secreta({ texto: 'Anillo' }, { texto: 'Reloj' });
  A.editar(ids[0], { foto: 'abc_0123456789abcdefghijkl' });
  A.borrarArticulos([ids[0]]);
  await s.sincronizar();
  await A.cerrarLista(id);
  assert.ok(!memoria.get('compra:datos').includes('Anillo'));
  assert.deepEqual([enPapelera(), A.papelera().cerradas, A.fotosDePapelera().archivos], [[], [{ id, nombre: 'Secreta', cuantos: 1 }], ['abc']]);
  await A.abrirLista(id, PRIMERA);
  assert.deepEqual(enPapelera(), ['Anillo']);
  A.sacarDePapelera(A.papelera().entradas[0]);
  assert.deepEqual(enLista(id).sort(), ['Anillo', 'Reloj']);
  // Eva no la ha abierto nunca: de lo que pasa dentro no se entera.
  await en('eva');
  assert.deepEqual([enPapelera(), A.papelera().cerradas], [[], []]);
});

test('una lista con contraseña eliminada se guarda cifrada, y al recuperarla pide su contraseña', async () => {
  const { id, ids } = await secreta({ texto: 'Anillo' }, { texto: 'Reloj' });
  A.borrarArticulos([ids[1]]);
  A.borrarLista(id);
  await A.sellarPapelera();
  assert.ok(!/Anillo|Reloj/.test(memoria.get('compra:datos').split('"papelera"')[1]));
  await s.sincronizar();
  assert.ok(!/Anillo|Reloj/.test(memoria.get('compra:datos')));
  assert.deepEqual(A.leerEstado().claves, {});
  await en('luis');
  assert.deepEqual(A.listas(), []);
  await A.sellarPapelera();
  await s.sincronizar();
  assert.ok(!/Anillo|Reloj/.test(memoria.get('compra:datos')));
  const [entrada] = A.papelera().entradas;
  A.sacarDePapelera(entrada);
  await s.sincronizar();
  assert.equal(A.listas()[0].cerrada, true);
  assert.equal(await A.abrirLista(id, SEGUNDA), false);
  assert.equal(await A.abrirLista(id, PRIMERA), true);
  await s.sincronizar();
  assert.deepEqual([enLista(id).sort(), s.leerEstado().tipo], [['Anillo', 'Reloj'], 'al-dia']);
  assert.ok(!github().texto.includes('Anillo'));
});

test('si otra persona cambia la contraseña, lo borrado con la anterior no se queda', async () => {
  const { id, ids } = await secreta({ texto: 'Anillo' }, { texto: 'Reloj' });
  A.borrarArticulos([ids[0]]);
  await s.sincronizar();
  await en('luis');
  await ponerContrasena(id, SEGUNDA);
  await s.sincronizar();
  await en('ana');
  assert.equal(A.listas()[0].cerrada, true);
  assert.deepEqual([enPapelera(), A.papelera().cerradas], [[], []]);
  assert.ok(!memoria.get('compra:datos').includes('Anillo'));
});

test('al poner contraseña a «Varios», lo que se había borrado de ella también se esconde', async () => {
  await en('ana');
  const pisapapeles = A.anadir('futuras', 'Pisapapeles');
  A.anadir('futuras', 'Bufanda');
  await conectar();
  await en('luis');
  await conectar();
  await en('ana');
  A.borrarArticulos([pisapapeles]);
  const candado = nuevoCandado();
  const nueva = A.ponerCandado('futuras', candado, await claveDe(candado, PRIMERA));
  await s.sincronizar();
  await A.cerrarLista(nueva);
  assert.ok(!/Pisapapeles|Bufanda/.test(memoria.get('compra:datos')));
  await en('luis');
  assert.ok(!enPapelera().some((e) => /Varios|Bufanda/.test(e)), enPapelera().join());
});

test('si no cabe todo, se prescinde de la papelera antes que de lo que se está guardando', async () => {
  await en('ana');
  const id = A.crearLista('Mercado');
  A.borrarArticulos([A.anadir(id, 'Pan'.repeat(60))]);
  const poner = localStorage.setItem;
  const tope = memoria.get('compra:datos').length;
  localStorage.setItem = (clave, valor) => {
    if (valor.length > tope) throw new Error('QuotaExceededError');
    poner(clave, valor);
  };
  try {
    A.anadir(id, 'Sal');
  } finally {
    localStorage.setItem = poner;
  }
  assert.deepEqual([enLista(id), enPapelera()], [['Sal'], []]);
});

test('se sabe cuántos cambios faltan por enviar', async () => {
  await en('ana');
  const id = A.crearLista('Mercado');
  const pan = A.anadir(id, 'Pan');
  await conectar();
  assert.equal(A.porEnviar(), 0);
  A.anadir(id, 'Sal');
  A.editar(pan, { cantidad: '2' });
  A.editar(pan, { cantidad: '3' });
  A.ponerPlato(undefined, { texto: 'Sopa', dia: '2026-12-29' });
  assert.equal(A.porEnviar(), 3);
  A.olvidar('nada');
  await s.sincronizar();
  assert.equal(A.porEnviar(), 0);
});

test('dos pestañas a la vez no se pisan, aunque el aviso de la otra llegue tarde', async () => {
  await en('ana');
  const id = A.crearLista('Mercado');
  // La otra pestaña guarda, y aquí aún no ha llegado el aviso.
  const deOtra = (texto) => {
    const datos = JSON.parse(memoria.get('compra:datos'));
    datos.local.articulos[`otra${texto}`] = { lista: id, texto, creado: 1 };
    memoria.set('compra:datos', JSON.stringify(datos));
  };
  deOtra('Pan');
  A.anadir(id, 'Sal');
  assert.deepEqual(enLista(id).sort(), ['Pan', 'Sal']);
  await conectar();
  deOtra('Ajo');
  await s.sincronizar();
  deOtra('Miel');
  A.darPorVisto();
  A.anadir(id, 'Té');
  await s.sincronizar();
  assert.deepEqual(enLista(id).sort(), ['Ajo', 'Miel', 'Pan', 'Sal', 'Té']);
  assert.equal(Object.keys(JSON.parse(github().texto).articulos).length, 5);
});

test('si dos pestañas guardan en el mismo instante, se junta lo de las dos y lo borrado no vuelve', async () => {
  await en('ana');
  const id = A.crearLista('Mercado');
  const [pan, sal] = ['Pan', 'Sal'].map((texto) => A.anadir(id, texto));
  await conectar();
  // Lo que guarda la otra partiendo de `de`: si lo de aquí es posterior, no lo ha visto.
  const otra = (de, cambiar) => {
    const datos = JSON.parse(de);
    cambiar(datos.local);
    memoria.set('compra:datos', JSON.stringify({ ...datos, sello: 'otra' + Math.random(), previos: [datos.sello, ...datos.previos] }));
    avisarDe('compra:datos');
  };
  const antes = memoria.get('compra:datos');
  A.anadir(id, 'Ajo');
  A.borrarArticulos([pan]);
  otra(antes, (d) => {
    d.articulos.miel = { lista: id, texto: 'Miel', creado: 1 };
    d.articulos[sal].cantidad = '2';
  });
  assert.deepEqual(enLista(id).sort(), ['Ajo', 'Miel', 'Sal 2']);
  assert.deepEqual(enPapelera(), ['Pan']);
  // Ahora la otra sí ha visto lo de aquí: lo que quite, se quita.
  otra(memoria.get('compra:datos'), (d) => Object.keys(d.articulos).filter((a) => d.articulos[a].texto === 'Ajo').forEach((a) => delete d.articulos[a]));
  assert.deepEqual(enLista(id).sort(), ['Miel', 'Sal 2']);
  await s.sincronizar();
  assert.equal(Object.keys(JSON.parse(github().texto).articulos).length, 2);
  assert.ok(!/sello|previos/.test(github().texto));
});

test('una respuesta atrasada de GitHub no hace desaparecer lo último; pasado un rato, se acepta', async (t) => {
  await en('ana');
  const id = A.crearLista('Mercado');
  await conectar();
  const vieja = github().texto;
  A.anadir(id, 'Pan');
  await s.sincronizar();
  await en('luis');
  await conectar(); // Luis no ha escrito nada: solo ha leído lo último.
  const nueva = github().texto;
  github().texto = vieja;
  github().version += 1;
  await s.sincronizar();
  assert.deepEqual(enLista(id), ['Pan']);
  github().texto = nueva;
  github().version += 1;
  await s.sincronizar();
  assert.deepEqual([enLista(id), s.leerEstado().tipo], [['Pan'], 'al-dia']);
  github().texto = vieja; // Ahora sí lo ha vuelto a poner alguien, a mano.
  github().version += 1;
  await s.sincronizar();
  assert.deepEqual(enLista(id), ['Pan']);
  const ahora = Date.now();
  t.mock.method(Date, 'now', () => ahora + 61_000);
  await s.sincronizar();
  assert.deepEqual([enLista(id), enPapelera()], [[], ['Pan']]);
});

test('cuando GitHub frena los envíos se dice eso, y no que falta un permiso', async (t) => {
  await en('ana');
  A.crearLista('Mercado');
  await conectar();
  const de = globalThis.fetch;
  let texto = 'You have exceeded a secondary rate limit.';
  t.mock.method(globalThis, 'fetch', async (url, o) => (o.method === 'PUT' ? Response.json({ message: texto }, { status: 403 }) : de(url, o)));
  A.crearLista('Otra');
  await s.sincronizar();
  assert.match(s.leerEstado().mensaje, /esperar un poco/);
  assert.equal(s.leerEstado().revisarLlave, false);
  texto = 'Resource not accessible by personal access token';
  await s.sincronizar();
  assert.match(s.leerEstado().mensaje, /permiso/);
});

test('duplicar una lista copia lo que hay, todo por comprar, y no toca la primera', async () => {
  await en('ana');
  const id = A.crearLista('Mercado', 'rojo', false, true);
  A.moverPasillo(id, 'bebidas', null);
  const pan = A.anadir(id, 'Pan', { cantidad: '2', precio: 1.5, foto: 'f1' });
  A.mover(A.anadir(id, 'Tarta', { hecho: true, 'parte:a': '✓ Velas' }), pan);
  const { id: otra } = A.duplicarLista(id);
  const { nombre, color, agrupar, pasillos } = A.buscarLista(otra);
  assert.deepEqual([nombre, color, agrupar, pasillos], ['Mercado (copia)', 'rojo', true, A.buscarLista(id).pasillos]);
  assert.deepEqual(A.articulosDe(otra).map(({ texto, cantidad, precio, foto, hecho, 'parte:a': parte }) => [texto, cantidad, precio, foto, hecho, parte]),
    [['Pan', '2', 1.5, 'f1', undefined, undefined], ['Tarta', undefined, undefined, undefined, undefined, 'Velas']]);
  assert.ok(A.articulosDe(id)[1].hecho);
  assert.equal(A.buscarLista(A.duplicarLista(id).id).nombre, 'Mercado (copia 2)');
  const larga = A.crearLista('L'.repeat(40));
  assert.equal(A.buscarLista(A.duplicarLista(larga).id).nombre, `${'L'.repeat(32)} (copia)`);
});

test('la copia de una lista con contraseña tampoco sale nunca a la vista', async () => {
  const { id } = await secreta({ texto: 'Anillo' });
  const { id: otra } = A.duplicarLista(id);
  await s.sincronizar();
  assert.ok(!github().texto.includes('Anillo'));
  await en('eva');
  assert.deepEqual(A.listas().map((l) => [l.nombre, l.cerrada]), [['Secreta', true], ['Secreta (copia)', true]]);
  await A.abrirLista(otra, PRIMERA);
  assert.deepEqual([enLista(id), enLista(otra)], [['Anillo'], ['Anillo']]);
});

test('recuperar platos no quita los que ya había, y al deshacerlo no quedan sugerencias', async () => {
  await en('ana');
  const datos = A.datos();
  for (let i = 0; i < 499; i++) datos.menu[`p${i}`] = { texto: 'Plato', dia: '2026-01-01', creado: 1 };
  const menu = Object.fromEntries([1, 2, 3].map((n) => [`r${n}`, { texto: `Recuperado ${n}`, dia: `2026-02-0${n}`, creado: 1 }]));
  const lista = { nombre: 'Vieja', creada: 1 };
  const deshacer = A.recuperar([{ id: 'menu', menu }, { id: 'vieja', lista, articulos: {}, habituales: { h: { lista: 'vieja', texto: 'Clavos', comprado: 1 } } }]);
  assert.equal(Object.keys(A.datos().menu).length, 500);
  assert.ok(A.datos().menu.p0 && A.datos().menu.r3 && !A.datos().menu.r1);
  assert.deepEqual(A.habituales(), ['Clavos']);
  deshacer();
  assert.deepEqual([Object.keys(A.datos().menu).length, A.habituales()], [499, []]);
});
