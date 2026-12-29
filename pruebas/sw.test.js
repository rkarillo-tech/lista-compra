// sw.js con unas cachés en memoria: que una actualización cortada no mezcle versiones ni toque las de otras webs.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const codigo = await readFile(new URL('../sw.js', import.meta.url), 'utf8');

function navegador(previas = {}) {
  const almacenes = new Map(Object.entries(previas).map(([nombre, d]) => [nombre, new Map(Object.entries(d))]));
  const n = { version: 'uno', falla: null, avisos: 0, almacenes };
  const oyentes = {};
  const corta = (k) => String(k).replace('http://x/', '') || './';
  const caches = {
    keys: async () => [...almacenes.keys()],
    delete: async (nombre) => almacenes.delete(nombre),
    async open(nombre) {
      if (!almacenes.has(nombre)) almacenes.set(nombre, new Map());
      const datos = almacenes.get(nombre);
      return {
        match: async (k) => (datos.has(corta(k)) ? new Response(datos.get(corta(k))) : undefined),
        put: async (k, r) => {
          if (k === n.falla) throw new Error('QuotaExceededError');
          datos.set(corta(k), await r.text());
        },
      };
    },
  };
  const self = {
    addEventListener: (tipo, f) => (oyentes[tipo] = f), skipWaiting() {}, registration: { scope: 'http://x/' },
    clients: { matchAll: async () => [{ postMessage: () => (n.avisos += 1) }], claim() {} },
  };
  vm.runInNewContext(codigo, { self, caches, fetch: async (archivo) => new Response(`${n.version} ${archivo}`), Response, Headers, URLSearchParams, setTimeout: () => {} });
  n.pasa = async (tipo, datos = {}) => {
    let espera;
    oyentes[tipo]({ ...datos, waitUntil: (p) => (espera = p) });
    await espera;
  };
  n.busca = () => n.pasa('message', { data: 'buscar-version' });
  n.sirve = async (archivo) => {
    let respuesta;
    oyentes.fetch({ request: { method: 'GET', url: `http://x/${archivo}`, headers: new Headers(), mode: 'cors' }, respondWith: (p) => (respuesta = p) });
    return (await (await respuesta).text()).split(' ')[0];
  };
  return n;
}
const ARCHIVOS = ['', 'estilos.css', 'js/app.js', 'js/almacen.js'];
const servidos = async (n) => [...new Set(await Promise.all(ARCHIVOS.map(n.sirve)))];

test('una actualización que se corta no cambia nada, y la siguiente entra entera', async () => {
  const n = navegador();
  await n.pasa('install');
  assert.deepEqual([await servidos(n), n.avisos], [['uno'], 0]);
  n.version = 'dos';
  n.falla = 'js/app.js';
  await n.busca();
  assert.deepEqual([await servidos(n), n.avisos, n.almacenes.size], [['uno'], 0, 1]);
  n.falla = 'completa';
  await n.busca();
  assert.deepEqual([await servidos(n), n.avisos], [['uno'], 0]);
  n.falla = null;
  await n.busca();
  assert.deepEqual([await servidos(n), n.avisos, n.almacenes.size], [['dos'], 1, 1]);
  await n.busca();
  assert.deepEqual([n.avisos, n.almacenes.size], [1, 1]); // Sin cambios no se guarda otra vez.
});

test('desde la versión anterior se pasa sin perder nada, y no se tocan las cachés de otras webs', async () => {
  const viejos = Object.fromEntries(['./', ...ARCHIVOS.slice(1)].map((a) => [a, `cero ${a}`]));
  const n = navegador({ 'compra-v1': {}, 'compra-v2': viejos, 'compra-compartido': { foto: 'x' }, 'otra-web-v1': { a: 'b' }, 'compra-v3-5': { './': 'rota ./' } });
  assert.deepEqual(await servidos(n), ['cero']);
  await n.pasa('install');
  await n.pasa('activate');
  assert.deepEqual([await servidos(n), n.avisos], [['uno'], 1]);
  const quedan = [...n.almacenes.keys()];
  assert.equal(quedan.length, 3);
  assert.ok(quedan.includes('compra-compartido') && quedan.includes('otra-web-v1'));
});
