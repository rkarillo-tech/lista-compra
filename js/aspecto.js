// Ajustes de este dispositivo: no se comparten con nadie.
// No es un módulo a propósito: se carga antes de pintar la página, para que no se vea un instante con otro tema.

(() => {
  const CLAVE = 'compra:ajustes';
  const INICIALES = { tema: 'auto', color: 'amarillo', cabecera: false, tiendas: true, letra: 'normal', pantalla: true };
  const oscuro = matchMedia('(prefers-color-scheme: dark)');

  function leer() {
    try {
      return { ...INICIALES, ...JSON.parse(localStorage.getItem(CLAVE)) };
    } catch {
      return INICIALES;
    }
  }

  function aplicar() {
    const { tema, color, cabecera, letra } = leer();
    const raiz = document.documentElement;
    raiz.dataset.tema = tema === 'auto' ? (oscuro.matches ? 'oscuro' : 'claro') : tema;
    raiz.dataset.color = color;
    raiz.dataset.letra = letra;
    raiz.toggleAttribute('data-cabecera', cabecera);
    // La barra de arriba del móvil, donde está la hora, a juego con la cabecera, que puede llevar el color de una tienda.
    const estilo = getComputedStyle(document.querySelector('.barra') ?? raiz);
    document.querySelector('meta[name=theme-color]').content = estilo.getPropertyValue(cabecera ? '--color' : '--papel').trim();
  }

  function cambiar(cambios) {
    localStorage.setItem(CLAVE, JSON.stringify({ ...leer(), ...cambios }));
    aplicar();
  }

  oscuro.addEventListener('change', aplicar);
  addEventListener('storage', (e) => e.key === CLAVE && aplicar());
  window.ajustes = { leer, cambiar, aplicar };
  aplicar();
})();
