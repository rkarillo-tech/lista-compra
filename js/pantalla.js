// Mantiene la pantalla encendida mientras se está dentro de una lista.

const SIN_TOCAR = 10 * 60_000; // Si se deja olvidado sobre la mesa, que no gaste la batería.

let haceFalta = false;
let actual = null; // { bloqueo: promesa }
let reloj;

export function mantenerEncendida(si) {
  haceFalta = si;
  revisar();
}

function revisar() {
  clearTimeout(reloj);
  if (!haceFalta || document.hidden) return soltar();
  reloj = setTimeout(soltar, SIN_TOCAR);
  if (actual || !navigator.wakeLock) return;
  const mio = (actual = {});
  const olvidar = () => actual === mio && (actual = null); // Se volverá a pedir al tocar la pantalla.
  mio.bloqueo = navigator.wakeLock.request('screen').then((bloqueo) => {
    bloqueo.addEventListener('release', olvidar);
    return bloqueo;
  });
  mio.bloqueo.catch(olvidar); // Por ejemplo, en modo de ahorro de batería.
}

function soltar() {
  actual?.bloqueo.then((bloqueo) => bloqueo.release()).catch(() => {});
  actual = null;
}

document.addEventListener('visibilitychange', revisar);
for (const gesto of ['pointerdown', 'keydown', 'scroll']) addEventListener(gesto, revisar, { passive: true });
