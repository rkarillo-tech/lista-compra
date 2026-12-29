// Cierra solas las listas con contraseña cuando la aplicación lleva un rato sin usarse, si así se ha elegido en Ajustes.
//
// Cuenta el último uso en cualquier pestaña. Con la aplicación cerrada no puede hacer nada: por eso también se mira al
// abrirla, antes de enseñar nada.

const CLAVE = 'compra:uso';
const CADA = 10_000; // Cada cuánto se mira, y se apunta que se está usando.

let minutos = () => 0; // Cuánto hay que esperar. 0: nunca se cierran.
let cerrar = async () => {};
let enCurso = null;
let apuntado = 0;

const leer = () => {
  try {
    return Number(localStorage.getItem(CLAVE)) || 0;
  } catch {
    return 0;
  }
};

/** Vuelve a contar desde ahora. */
export function apuntarUso() {
  apuntado = Date.now();
  try {
    localStorage.setItem(CLAVE, apuntado);
  } catch {
    // Sin sitio para apuntarlo, se cerrarán antes de tiempo.
  }
}

const haPasado = () => minutos() > 0 && Date.now() - leer() > minutos() * 60_000;

/** Si toca, las cierra. Lo que no se pueda cerrar porque tiene cambios sin enviar se vuelve a intentar. */
function revisar() {
  if (!haPasado()) return Promise.resolve();
  return (enCurso ??= cerrar().catch(() => {}).finally(() => (enCurso = null)));
}

async function alUsar() {
  if (!minutos() || Date.now() - apuntado < CADA) return;
  await revisar(); // Si ya tocaba, seguir usándola no lo evita.
  apuntarUso();
}

/** `cuantos` devuelve los minutos. Lo que devuelve termina cuando se han cerrado las que tocara. */
export function iniciar(cuantos, alCerrar) {
  minutos = cuantos;
  cerrar = alCerrar;
  setInterval(revisar, CADA);
  document.addEventListener('visibilitychange', revisar);
  for (const gesto of ['pointerdown', 'keydown', 'scroll']) addEventListener(gesto, alUsar, { passive: true, capture: true });
  return revisar();
}
