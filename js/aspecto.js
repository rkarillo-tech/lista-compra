// Ajustes de este dispositivo. Solo se comparte el nombre, que va en lo que se añade.
// No es un módulo a propósito: se carga antes de pintar la página, para que no se vea un instante con otro tema.

(() => {
  const CLAVE = 'compra:ajustes';
  const INICIALES = {
    tema: 'auto', color: 'amarillo', cabecera: '', letra: 'normal', pantalla: true,
    nombre: null, // null si aún no se ha preguntado.
    recordar: '0', // Cada cuántos días se recuerda guardar una copia. 0: nunca.
    cierre: '0', // Los minutos sin usarse para cerrar las listas con contraseña. 0: nunca.
  };
  const oscuro = matchMedia('(prefers-color-scheme: dark)');

  function leer() {
    try {
      const leidos = { ...INICIALES, ...JSON.parse(localStorage.getItem(CLAVE)) };
      // Antes la cabecera solo podía ir lisa o del color de los botones.
      if (typeof leidos.cabecera !== 'string') leidos.cabecera = leidos.cabecera ? leidos.color : '';
      return leidos;
    } catch {
      return INICIALES;
    }
  }

  function aplicar() {
    const { tema, color, cabecera, letra } = leer();
    const raiz = document.documentElement;
    raiz.dataset.tema = tema === 'auto' ? (oscuro.matches ? 'oscuro' : 'claro') : tema;
    raiz.dataset.letra = letra;
    // La barra de arriba del móvil, donde está la hora, a juego con la cabecera.
    raiz.dataset.color = cabecera || color;
    document.querySelector('meta[name=theme-color]').content = getComputedStyle(raiz).getPropertyValue(cabecera ? '--color' : '--papel').trim();
    raiz.dataset.color = color;
    const barra = document.querySelector('.barra'); // Aún no está la primera vez.
    if (cabecera) barra?.setAttribute('data-color', cabecera);
    else barra?.removeAttribute('data-color');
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
