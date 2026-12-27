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

// --- Listas con contraseña ---

const candado = await import('../js/candado.js');
const { leerArchivo } = await import('../js/fusion.js');

/** Un GitHub en memoria con el archivo, y otra persona que lo cambia con `f`. */
function compartido(t, datos) {
  let rev = 1;
  const repo = { texto: escribirArchivo(datos, rev), subidas: [] };
  const sha = () => `sha${repo.texto.length}-${rev}`;
  simular(t, ({ method, body }) => {
    if (method === 'GET') return Response.json({ content: aBase64(repo.texto), sha: sha(), size: 1 });
    repo.texto = Buffer.from(JSON.parse(body).content, 'base64').toString();
    rev = leerArchivo(repo.texto).rev;
    repo.subidas.push(repo.texto);
    return Response.json({ content: { sha: sha() } });
  });
  repo.leer = () => leerArchivo(repo.texto).datos;
  repo.cambiar = async (f) => {
    const datos = repo.leer();
    repo.texto = escribirArchivo((await f(datos)) ?? datos, ++rev);
  };
  return repo;
}
const claveNueva = async (contrasena) => {
  const sal = candado.nuevoCandado();
  return { sal, claves: { [sal]: await candado.claveDe(sal, contrasena) } };
};
const base = () => ({
  ...vacio(),
  listas: { pan: { nombre: 'Panadería', creada: 1 }, r: { nombre: 'Regalos', creada: 2, futura: true } },
  articulos: { anillo: { lista: 'r', texto: 'Anillo', creado: 1 }, barra: { lista: 'pan', texto: 'Barra', creado: 2 } },
});
const enRegalos = () => almacen.articulosDe('r').map((a) => a.texto).sort();

test('otra persona pone contraseña: aquí se cierra, el resto sigue y al escribirla se abre', async (t) => {
  const repo = compartido(t, base());
  await sincro.conectar(acceso);
  const { sal, claves } = await claveNueva('secreta');
  await repo.cambiar((d) => ((d.listas.r.candado = sal), candado.cerrar(d, claves)));
  await sincro.sincronizar();
  assert.equal(sincro.leerEstado().tipo, 'al-dia');
  assert.equal(almacen.buscarLista('r').cerrada, true);
  assert.ok(!memoria.get('compra:datos').includes('Anillo'));
  const { cerrada } = repo.leer().listas.r;
  almacen.anadir('pan', 'Croissant');
  await sincro.sincronizar();
  assert.equal(repo.leer().listas.r.cerrada, cerrada); // Sin saber la contraseña no se toca.
  assert.equal(await almacen.abrirLista('r', 'secreta'), true);
  almacen.anadir('r', 'Reloj');
  await sincro.sincronizar();
  assert.deepEqual(enRegalos(), ['Anillo', 'Reloj']);
  assert.ok(repo.subidas.every((s) => !s.includes('Anillo') && !s.includes('Reloj')));
  assert.deepEqual(Object.values((await candado.abrir(repo.leer(), claves)).datos.articulos).map((a) => a.texto).sort(), ['Anillo', 'Barra', 'Croissant', 'Reloj']);
  assert.equal(almacen.hayPendientes(), false);
});

test('si cambian la contraseña mientras aquí había cambios sin enviar, ni salen a la vista ni se pierden', async (t) => {
  const repo = compartido(t, base());
  await sincro.conectar(acceso);
  const primera = await claveNueva('una');
  almacen.ponerCandado('r', primera.sal, primera.claves[primera.sal]);
  await sincro.sincronizar();
  const segunda = await claveNueva('dos');
  await repo.cambiar(async (d) => {
    const { datos } = await candado.abrir(d, primera.claves);
    datos.listas.r.candado = segunda.sal;
    return candado.cerrar(datos, segunda.claves);
  });
  almacen.anadir('r', 'Pendientes de oro');
  await sincro.sincronizar();
  assert.deepEqual(enRegalos(), []);
  assert.ok(repo.subidas.every((s) => !s.includes('oro')));
  assert.equal(almacen.hayPendientes(), false);
  assert.equal(await almacen.abrirLista('r', 'una'), false);
  assert.equal(await almacen.abrirLista('r', 'dos'), true);
  await sincro.sincronizar();
  assert.deepEqual(enRegalos(), ['Anillo', 'Pendientes de oro']);
  assert.ok(!repo.texto.includes('oro'));
  assert.equal(Object.keys((await candado.abrir(repo.leer(), segunda.claves)).datos.articulos).length, 3);
});

test('si mientras tanto le quitan la contraseña, lo que esperaba se envía', async (t) => {
  const repo = compartido(t, base());
  await sincro.conectar(acceso);
  const { sal, claves } = await claveNueva('secreta');
  almacen.anadir('r', 'Bufanda');
  await repo.cambiar((d) => ((d.listas.r.candado = sal), candado.cerrar(d, claves)));
  await sincro.sincronizar();
  assert.deepEqual(enRegalos(), []);
  await repo.cambiar(async (d) => {
    const { datos } = await candado.abrir(d, claves);
    delete datos.listas.r.candado;
    return datos;
  });
  await sincro.sincronizar();
  assert.deepEqual(enRegalos(), ['Anillo', 'Bufanda']);
  assert.ok(repo.texto.includes('Bufanda'));
});

test('lo que una versión anterior añade a una lista cerrada: quien no la abre no lo toca, y quien la abre lo cifra', async (t) => {
  const repo = compartido(t, base());
  await sincro.conectar(acceso);
  const { sal, claves } = await claveNueva('secreta');
  await repo.cambiar((d) => ((d.listas.r.candado = sal), candado.cerrar(d, claves)));
  await repo.cambiar((d) => void (d.articulos.x = { lista: 'r', texto: 'Colonia', creado: 9 }));
  await sincro.sincronizar();
  almacen.anadir('pan', 'Bollo');
  await sincro.sincronizar();
  await sincro.sincronizar();
  assert.equal(repo.leer().articulos.x.texto, 'Colonia');
  assert.equal(almacen.hayPendientes(), false);
  const veces = repo.subidas.length;
  await almacen.abrirLista('r', 'secreta');
  await sincro.sincronizar();
  assert.deepEqual(enRegalos(), ['Anillo', 'Colonia']);
  sincro.desconectar(); // Al volver a leer el archivo entero se da cuenta de que hay algo a la vista.
  await sincro.conectar(acceso);
  assert.ok(!repo.texto.includes('Colonia'));
  assert.equal(repo.subidas.length, veces + 1);
  await sincro.sincronizar();
  assert.equal(repo.subidas.length, veces + 1); // Y no se queda guardando sin parar.
});

test('dos personas marcan a la vez cosas distintas de lo mismo: se juntan', async (t) => {
  const con = base();
  Object.assign(con.articulos.anillo, { 'parte:a': 'Caja', 'parte:b': 'Lazo', 'parte:c': 'Tarjeta' });
  const repo = compartido(t, con);
  await sincro.conectar(acceso);
  await repo.cambiar((d) => void (d.articulos.anillo['parte:a'] = '✓ Caja'));
  almacen.marcarParte({ id: 'anillo', ...almacen.datos().articulos.anillo }, { id: 'b', texto: 'Lazo' }, true);
  await sincro.sincronizar();
  const { 'parte:a': a, 'parte:b': b, 'parte:c': c } = repo.leer().articulos.anillo;
  assert.deepEqual([a, b, c], ['✓ Caja', '✓ Lazo', 'Tarjeta']);
});
