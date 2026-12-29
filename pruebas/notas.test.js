// Las notas, con varios dispositivos y un GitHub en memoria. Ninguna petición sale de aquí.
import assert from 'node:assert/strict';
import test from 'node:test';
import { claveDe, cerrar, nuevoCandado } from '../js/candado.js';
import { escribirCopia, leerCopia, loQueFalta } from '../js/copia.js';
import { esFutura, esNota, esTienda, leerArchivo, tituloDeNota, unirPorNombre } from '../js/fusion.js';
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

let github = { texto: null, version: 0 };
globalThis.fetch = async (url, { method, body, headers }) => {
  if (url.includes('/git/trees/')) return new Response('{}', { status: 404 });
  if (!url.endsWith('/lista.json')) return Response.json({ private: true, full_name: 'demo/lista' });
  if (method === 'PUT') {
    const { content, sha } = JSON.parse(body);
    if (github.texto && sha !== `s${github.version}`) return new Response('{}', { status: 409 });
    github = { texto: Buffer.from(content, 'base64').toString(), version: github.version + 1 };
    return Response.json({ content: { sha: `s${github.version}` } });
  }
  if (!github.texto) return new Response('{}', { status: 404 });
  if (headers['If-None-Match'] === `"${github.version}"`) return new Response(null, { status: 304 });
  return Response.json({ content: aBase64(github.texto), sha: `s${github.version}`, size: github.texto.length }, { headers: { ETag: `"${github.version}"` } });
};
s.iniciar(() => {});
const dispositivos = {};
const avisarDe = (key) => ventana.dispatchEvent(Object.assign(new Event('storage'), { key }));
async function en(nombre) {
  const nuevo = !dispositivos[nombre];
  memoria = new Map(); // Que no pase de un dispositivo a otro lo que solo está en la memoria.
  avisarDe(null);
  memoria = dispositivos[nombre] ??= new Map();
  avisarDe(null);
  if (nuevo) await s.conectar({ repo: 'demo/lista', llave: 'prueba' }, () => true);
  await s.sincronizar();
}
/** Sin que llegue lo que han hecho los demás. */
function sinRed(nombre) {
  memoria = new Map();
  avisarDe('compra:datos');
  memoria = dispositivos[nombre] ??= new Map();
  avisarDe('compra:datos');
}
const nota = (cambios = {}) => ({ titulo: '', texto: '', foto: undefined, partes: [], fijada: false, ...cambios });
const guardar = (id, cambios, antes = A.leerNota(id)) => {
  const { titulo, texto, foto, partes, fijada } = antes ?? nota();
  return A.guardarNota(id, antes, { titulo, texto, foto, partes, fijada, ...cambios });
};
const nueva = (cambios) => {
  const id = A.nuevoId();
  A.guardarNota(id, undefined, nota(cambios));
  return id;
};
const ponerContrasena = async (id, contrasena) => {
  const candado = nuevoCandado();
  A.ponerCandado(id, candado, await claveDe(candado, contrasena));
};

test.beforeEach(() => {
  github = { texto: null, version: 0 };
  for (const nombre of Object.keys(dispositivos)) delete dispositivos[nombre];
});
test.after(() => {
  s.desconectar();
  setTimeout(() => process.exit(), 50);
});

test('una nota no es una tienda ni una lista de Futuras, y una versión anterior la ve en Futuras', async () => {
  await en('ana');
  const id = nueva({ titulo: 'Seguro', texto: 'Póliza 12' });
  assert.deepEqual([esNota(A.datos(), id), esFutura(A.datos(), id), esTienda(A.datos(), id)], [true, false, false]);
  assert.deepEqual([A.listas(), A.futuras().map((l) => l.nombre), A.buscarLista(id).nombre], [[], ['Varios'], 'Seguro']);
  assert.equal(A.datos().listas[id].futura, true);
  assert.deepEqual(leerArchivo(JSON.stringify(A.datos())).datos, A.datos());
});

test('sin título se nombra por lo primero que dice, sin guardarlo como nombre', async () => {
  await en('ana');
  const id = nueva({ texto: '\n  Wifi del pueblo \nclave: x' });
  const { lista, cuerpo } = A.leerNota(id);
  assert.deepEqual([lista.nombre, tituloDeNota(lista, cuerpo), tituloDeNota(lista)], ['Nota', 'Wifi del pueblo', 'Nota']);
  assert.equal(tituloDeNota(lista, { 'parte:a': '✓ Llamar' }), 'Llamar');
  assert.equal(tituloDeNota(lista, { nota: 'x'.repeat(90) }).length, 60);
  guardar(id, { titulo: 'Casa' });
  assert.deepEqual([A.leerNota(id).titulo, A.datos().listas[id].sinTitulo], ['Casa', undefined]);
  guardar(id, { titulo: '' });
  assert.deepEqual([A.leerNota(id).titulo, A.datos().listas[id].nombre], ['', 'Nota']);
});

test('una nota nueva o eliminada es un solo cambio por enviar', async () => {
  await en('ana');
  const id = nueva({ texto: 'Uno' });
  assert.equal(A.porEnviar(), 1);
  await s.sincronizar();
  assert.equal(A.porEnviar(), 0);
  guardar(id, { texto: 'Dos' });
  assert.equal(A.porEnviar(), 1);
  await s.sincronizar();
  A.borrarLista(id);
  assert.equal(A.porEnviar(), 1);
});

test('las fijadas van primero', async () => {
  await en('ana');
  const ids = ['a', 'b', 'c'].map((texto) => nueva({ texto }));
  A.datos().listas[ids[0]].creada -= 2;
  A.datos().listas[ids[1]].creada -= 1;
  assert.deepEqual(A.notas().map((n) => n.texto), ['c', 'b', 'a']);
  guardar(ids[0], { fijada: true });
  assert.deepEqual(A.notas().map((n) => n.texto), ['a', 'c', 'b']);
});

test('dos personas a la vez en la misma nota: queda lo de las dos', async () => {
  await en('ana');
  const id = nueva({ titulo: 'Obra', texto: 'Uno\nDos\nTres', partes: [{ id: 'a', texto: 'Pintar', hecha: false }] });
  await s.sincronizar();
  await en('luis');
  guardar(id, { texto: 'Uno de Luis\nDos\nTres', partes: [{ id: 'a', texto: 'Pintar', hecha: true }] });
  await s.sincronizar();
  sinRed('ana');
  guardar(id, { texto: 'Uno\nDos\nTres\nCuatro', fijada: true, partes: [{ id: 'a', texto: 'Pintar', hecha: false }, { id: 'b', texto: 'Barrer', hecha: false }] });
  for (const quien of ['ana', 'luis', 'ana']) {
    await en(quien);
    const { texto, fijada, partes } = A.leerNota(id);
    assert.deepEqual([texto, fijada, partes.map((p) => [p.texto, p.hecha])], ['Uno de Luis\nDos\nTres\nCuatro', true, [['Pintar', true], ['Barrer', false]]], quien);
  }
});

test('con la nota abierta, lo que llega de otro no se pisa al guardar', async () => {
  await en('ana');
  const id = nueva({ titulo: 'Obra', texto: 'Uno\nDos' });
  await s.sincronizar();
  const abierta = A.leerNota(id);
  await en('luis');
  guardar(id, { titulo: 'Obras', texto: 'Uno\nDos\nLuis' });
  await s.sincronizar();
  await en('ana');
  guardar(id, { texto: 'Ana\nUno\nDos' }, abierta);
  assert.deepEqual([A.leerNota(id).titulo, A.leerNota(id).texto], ['Obras', 'Ana\nUno\nDos\nLuis']);
});

test('si otro la elimina mientras escribes, vuelve con lo tuyo; y si no, va a la papelera', async () => {
  await en('ana');
  const id = nueva({ titulo: 'Obra', texto: 'Uno' });
  await s.sincronizar();
  await en('luis');
  await en('ana');
  const abierta = A.leerNota(id);
  await en('luis');
  A.borrarLista(id);
  await s.sincronizar();
  assert.deepEqual([A.notas(), A.papelera().entradas.map((e) => e.tipo)], [[], ['lista']]);
  await en('ana');
  assert.equal(A.leerNota(id), undefined);
  assert.equal(guardar(id, { texto: 'Uno\nDos' }, abierta), true);
  await s.sincronizar();
  await en('luis');
  assert.deepEqual([A.leerNota(id).titulo, A.leerNota(id).texto, A.papelera().entradas], ['Obra', 'Uno\nDos', []]);
});

test('con contraseña no sale nada a la vista menos el título, tampoco si no lo tiene', async () => {
  await en('ana');
  const id = nueva({ texto: 'Secreto uno', partes: [{ id: 'a', texto: 'Secreto dos', hecha: false }] });
  await ponerContrasena(id, 'contrasena1');
  await s.sincronizar();
  assert.ok(!github.texto.includes('Secreto') && github.texto.includes('apunte'));
  await en('luis');
  assert.deepEqual([A.notas().length, A.leerNota(id).cerrada, A.leerNota(id).texto, A.leerNota(id).lista.nombre], [1, true, '', 'Nota']);
  await A.abrirLista(id, 'contrasena1');
  assert.equal(A.leerNota(id).texto, 'Secreto uno');
});

test('si le cambian la contraseña mientras la tienes abierta, se junta al escribir la nueva', async () => {
  await en('ana');
  const id = nueva({ titulo: 'Claves', texto: 'Uno' });
  await ponerContrasena(id, 'contrasena1');
  await s.sincronizar();
  await en('luis');
  await A.abrirLista(id, 'contrasena1');
  await en('ana');
  const abierta = A.leerNota(id);
  await en('luis');
  await ponerContrasena(id, 'contrasena2');
  guardar(id, { texto: 'Cero\nUno' });
  await s.sincronizar();
  await en('ana');
  assert.equal(A.leerNota(id).cerrada, true);
  assert.equal(guardar(id, { texto: 'Uno\nDos' }, abierta), true);
  await s.sincronizar();
  assert.ok(!/Uno|Dos/.test(github.texto));
  assert.equal(A.retenidos().length, 1);
  await A.abrirLista(id, 'contrasena2');
  await s.sincronizar();
  assert.equal(A.leerNota(id).texto, 'Cero\nUno\nDos');
  await en('luis');
  assert.equal(A.leerNota(id).texto, 'Cero\nUno\nDos');
  // Y si después la eliminan, sin la clave de entonces no se guarda a la vista.
  const vieja = { ...abierta };
  A.borrarLista(id);
  await s.sincronizar();
  sinRed('eva');
  assert.equal(A.guardarNota(id, vieja, nota({ texto: 'Uno' })), false);
  assert.deepEqual(A.notas(), []);
});

test('dos notas con el mismo título siguen siendo dos al juntar dispositivos', () => {
  const con = (id) => ({ listas: { [id]: { nombre: 'Nota', futura: true, apunte: true, creada: 1 } }, articulos: { [`${id}-n`]: { lista: id, texto: 'Nota', cuerpo: true } }, habituales: {}, menu: {} });
  const unida = unirPorNombre(con('a'), con('b'));
  assert.deepEqual(Object.keys(unida.listas), ['a']);
  assert.equal(unida.articulos['a-n'].lista, 'a');
});

test('lo que añada ahí una versión anterior se ve al final del texto, y al guardar pasa a él', async () => {
  await en('ana');
  const id = nueva({ texto: 'Uno' });
  A.anadir(id, 'Dos', { nota: 'x', foto: 'f1' });
  const abierta = A.leerNota(id);
  assert.deepEqual([abierta.texto, abierta.foto], ['Uno\nDos: x', 'f1']);
  A.anadir(id, 'Tres'); // Llega con la nota abierta.
  guardar(id, { fijada: true }, abierta);
  assert.deepEqual([A.leerNota(id).texto, A.leerNota(id).foto, A.articulosDe(id).length], ['Uno\nDos: x\nTres', 'f1', 2]);
});

test('van en la copia, y de ella se recuperan como notas', async () => {
  await en('ana');
  const id = nueva({ titulo: 'Obra', texto: 'Uno' });
  const copia = leerCopia(escribirCopia(await cerrar(A.datos(), A.leerEstado().claves), {}).join('')).datos;
  const falta = () => loQueFalta(copia, A.datos(), A.nuevoId);
  A.borrarLista(id);
  assert.deepEqual(falta().map((g) => [g.tipo, g.nombre, g.eliminada]), [['nota', 'Obra', true]]);
  A.recuperar(falta());
  assert.deepEqual([A.leerNota(id).titulo, A.leerNota(id).texto], ['Obra', 'Uno']);
  guardar(id, { texto: 'Uno\nDos' });
  assert.deepEqual(falta(), []); // Sigue diciendo lo de entonces.
  guardar(id, { texto: 'Dos' });
  await ponerContrasena(id, 'contrasena1');
  A.recuperar(falta());
  assert.deepEqual(A.notas().map((n) => [n.titulo, n.texto]).sort(), [['Obra (copia)', 'Uno'], ['Obra', 'Dos']]);
  await s.sincronizar();
  assert.equal(s.leerEstado().tipo, 'al-dia');
  assert.ok(!/Uno|Dos/.test(github.texto)); // Ahora tiene contraseña: la de entonces también.
});
