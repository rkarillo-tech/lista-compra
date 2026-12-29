import assert from 'node:assert/strict';
import test from 'node:test';
import { juntarTextos } from '../js/juntar.js';

const t = (...lineas) => lineas.join('\n');

test('se juntan los cambios de los dos si no son en la misma línea', () => {
  const base = t('Fontanero', '', '600 111', 'Llave en casa de Eva');
  assert.equal(juntarTextos(base, t('Fontanero Luis', '', '600 111', 'Llave en casa de Eva'), t('Fontanero', '', '600 111', 'Llave en casa de Eva', 'Viene el lunes')),
    t('Fontanero Luis', '', '600 111', 'Llave en casa de Eva', 'Viene el lunes'));
  assert.equal(juntarTextos(t('a', 'b', 'c', 'd'), t('a', 'c', 'd'), t('a', 'b', 'c', 'x', 'd')), t('a', 'c', 'x', 'd'));
  assert.equal(juntarTextos(t('a', 'b'), t('A', 'b'), t('a', 'B')), t('A', 'B')); // Dos líneas seguidas.
});

test('lo que añaden los dos al final queda todo, primero lo que ya estaba enviado', () => {
  assert.equal(juntarTextos('Pan', t('Pan', 'mío'), t('Pan', 'suyo')), t('Pan', 'suyo', 'mío'));
  assert.equal(juntarTextos('', 'mío', 'suyo'), t('suyo', 'mío'));
  assert.equal(juntarTextos(undefined, 'mío', undefined), 'mío');
});

test('si los dos cambian la misma línea se conservan las dos', () => {
  assert.equal(juntarTextos(t('a', 'Hora: 5', 'z'), t('a', 'Hora: 6', 'z'), t('a', 'Hora: 7', 'z')), t('a', 'Hora: 7', 'Hora: 6', 'z'));
});

test('quien solo ha seguido escribiendo no duplica la línea', () => {
  assert.equal(juntarTextos('Llamar', 'Llamar a Luis el lunes', 'Llamar a Luis'), 'Llamar a Luis el lunes');
  assert.equal(juntarTextos('Llamar', 'Llamar a', 'Llamar a Luis'), 'Llamar a Luis');
});

test('lo que uno borra y otro cambia se conserva', () => {
  assert.equal(juntarTextos(t('a', 'b', 'c'), t('a', 'c'), t('a', 'b2', 'c')), t('a', 'b2', 'c'));
  assert.equal(juntarTextos(t('a', 'b', 'c'), t('a', 'b2', 'c'), t('a', 'c')), t('a', 'b2', 'c'));
});

test('al azar: no se pierde nada de lo que añade cada uno, y lo que no cambia nadie sigue igual', () => {
  let semilla = 7;
  const azar = (n) => ((semilla = (semilla * 48271) % 2147483647) % n);
  for (let vez = 0; vez < 3000; vez += 1) {
    const base = Array.from({ length: azar(7) }, () => `${'abc'[azar(3)]}`);
    const tocar = (quien) => {
      const lineas = [...base];
      const puestas = [];
      for (let i = azar(4); i > 0; i -= 1) {
        const nueva = `${quien}${i}`;
        lineas.splice(azar(lineas.length + 1), azar(3), nueva);
        puestas.push(nueva);
      }
      return [lineas, puestas.filter((p) => lineas.includes(p))];
    };
    const [[mio, mias], [suyo, suyas]] = [tocar('m'), tocar('s')];
    const [b, m, s] = [base, mio, suyo].map((l) => l.join('\n'));
    const junto = juntarTextos(b, m, s).split('\n');
    for (const linea of [...mias, ...suyas]) assert.ok(junto.includes(linea), JSON.stringify({ base, mio, suyo, junto }));
    assert.equal(juntarTextos(b, m, b), m);
    assert.equal(juntarTextos(b, b, s), s);
    assert.equal(juntarTextos(b, m, m), m);
  }
});
