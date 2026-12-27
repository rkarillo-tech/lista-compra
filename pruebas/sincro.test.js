import assert from 'node:assert/strict';
import test from 'node:test';
import { aBase64 } from '../js/github.js';
import { escribirArchivo, vacio } from '../js/fusion.js';

// Un navegador en memoria. Ninguna petición de estas pruebas sale a GitHub.
const ventana = new EventTarget();
globalThis.addEventListener = ventana.addEventListener.bind(ventana);
globalThis.document = new EventTarget();
const memoria = new Map([['compra:conexion', '{']]);
Object.defineProperty(globalThis, 'localStorage', { value: {
  getItem: (clave) => memoria.get(clave) ?? null,
  setItem: (clave, valor) => memoria.set(clave, valor),
  removeItem: (clave) => memoria.delete(clave),
} });
const almacen = await import('../js/almacen.js');
const sincro = await import('../js/sincro.js');
const acceso = { repo: 'demo/lista', llave: 'prueba' };
const tienda = { ...vacio(), listas: { pan: { nombre: 'Panadería', creada: 1 } } };
const archivo = (datos) => Response.json({ content: aBase64(escribirArchivo(datos, 1)), sha: 'original' });
const cambio = (key) => ventana.dispatchEvent(Object.assign(new Event('storage'), { key }));

function simular(t, responder) {
  t.mock.method(globalThis, 'fetch', async (url, opciones) => {
    if (url.endsWith('/lista.json')) return responder(opciones);
    return Response.json({ private: true, full_name: url.split('/repos/')[1] });
  });
}

test.beforeEach(() => {
  sincro.desconectar();
  memoria.clear();
  cambio('compra:datos');
});

test('la conexión dañada permite abrir la lista y las invitaciones usan el nombre normalizado', () => {
  assert.equal(sincro.leerEstado().tipo, 'local');
  const enlace = (nombre) => '#unir=' + aBase64(JSON.stringify([nombre, 'prueba']));
  assert.deepEqual(sincro.leerInvitacion(enlace('https://github.com/demo/lista.git')), acceso);
  assert.equal(sincro.leerInvitacion(enlace(['demo/lista'])), null);
});

test('cancelar la mezcla no conecta ni envía los datos locales', async (t) => {
  almacen.crearLista('Privada');
  const contenido = t.mock.fn();
  simular(t, contenido);
  assert.equal(await sincro.conectar(acceso, () => false), false);
  assert.equal(contenido.mock.callCount(), 0);
  assert.equal(almacen.leerEstado().repo, null);
  assert.equal(sincro.leerEstado().tipo, 'local');
});

test('si la primera subida falla, los artículos siguen en su tienda hasta que se consigue guardar', async (t) => {
  const local = almacen.crearLista('Panadería');
  almacen.anadir(local, 'Pan');
  let enLinea = false;
  simular(t, ({ method }) => {
    if (method === 'GET') return archivo(tienda);
    if (!enLinea) throw new TypeError('Sin red');
    almacen.anadir(local, 'Croissant'); // Durante la escritura, antes de recibir la respuesta.
    return Response.json({ content: { sha: 'nueva' } });
  });
  await sincro.conectar(acceso, () => true);
  assert.equal(sincro.leerEstado().tipo, 'sin-conexion');
  assert.equal(almacen.listas()[0].id, local);
  assert.equal(almacen.articulosDe(local).length, 1);
  enLinea = true;
  await sincro.sincronizar();
  assert.deepEqual(almacen.listas().map((l) => l.id), ['pan']);
  assert.deepEqual(almacen.articulosDe('pan').map((a) => a.texto).sort(), ['Croissant', 'Pan']);
  assert.equal(almacen.hayPendientes(), true);
});

test('cambiar de repositorio no descarta cambios pendientes ni sustituye la lista por un archivo ilegible', async (t) => {
  let dañado = false;
  simular(t, () => dañado ? Response.json({ content: aBase64('{') }) : archivo(tienda));
  await sincro.conectar(acceso);
  const otra = { ...acceso, repo: 'demo/otra' };
  dañado = true;
  await assert.rejects(sincro.conectar(otra), /formato/);
  dañado = false;
  almacen.anadir('pan', 'Barra');
  await assert.rejects(sincro.conectar(otra), /sin enviar/);
  assert.equal(sincro.leerEstado().repo, acceso.repo);
  assert.equal(almacen.articulosDe('pan')[0].texto, 'Barra');
});

test('desconectar en otra pestaña invalida la lectura en curso e impide nuevas subidas', async (t) => {
  t.mock.method(globalThis, 'setInterval', () => {});
  sincro.iniciar(() => {});
  let lectura;
  const peticiones = [];
  simular(t, ({ method }) => {
    peticiones.push(method);
    return lectura ?? archivo(tienda);
  });
  await sincro.conectar(acceso);
  almacen.anadir('pan', 'Barra');
  const espera = Promise.withResolvers();
  lectura = espera.promise;
  const enCurso = sincro.sincronizar();
  localStorage.removeItem('compra:conexion');
  cambio('compra:conexion');
  espera.resolve(archivo(tienda));
  await enCurso;
  await sincro.sincronizar();
  assert.equal(sincro.leerEstado().tipo, 'local');
  assert.deepEqual(peticiones, ['GET', 'GET']);
  assert.equal(almacen.hayPendientes(), true);
});

test('si la copia local se pierde, se vuelve a bajar la lista sin tener que conectar otra vez', async (t) => {
  t.mock.method(globalThis, 'setInterval', () => {});
  simular(t, () => archivo(tienda));
  memoria.set('compra:conexion', JSON.stringify(acceso));
  memoria.set('compra:datos', '{');
  cambio('compra:datos');
  cambio('compra:conexion');
  assert.equal(almacen.listas().length, 0);
  sincro.iniciar(() => {});
  await sincro.sincronizar();
  assert.deepEqual(almacen.listas().map((l) => l.id), ['pan']);
  assert.equal(sincro.leerEstado().tipo, 'al-dia');
});
