// Modo claro u oscuro de este dispositivo. Va en el <head> para no mostrar un instante el otro.
(() => {
  'use strict';
  const CLAVE = 'finanzas-tema', sistema = matchMedia('(prefers-color-scheme: dark)');
  const elegido = () => {
    const v = localStorage.getItem(CLAVE);
    return v === 'claro' || v === 'oscuro' ? v : 'auto';
  };
  const aplicar = () => {
    const v = elegido();
    document.documentElement.dataset.tema = v === 'auto' ? (sistema.matches ? 'oscuro' : 'claro') : v;
  };
  sistema.addEventListener('change', aplicar);
  window.addEventListener('storage', aplicar); // otra pestaña abierta
  aplicar();
  window.Tema = { elegido, elegir: (v) => { localStorage.setItem(CLAVE, v); aplicar(); } };
})();
