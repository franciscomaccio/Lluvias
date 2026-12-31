// Diseño y modo claro u oscuro de este dispositivo. Va en el <head> para no mostrar un instante el otro.
(() => {
  'use strict';
  // El diseño anterior vive en anterior/. Si se eligió ese, la dirección principal lleva ahí.
  // Entrar a anterior/ a mano siempre funciona, por si el nuevo no abre.
  const DISENO = 'finanzas-diseno', enAnterior = /\/anterior\/(index\.html)?$/.test(location.pathname);
  const saliendo = !enAnterior && localStorage.getItem(DISENO) === 'anterior';
  if (saliendo) location.replace('anterior/');
  window.Diseno = {
    saliendo,
    elegir: (v) => {
      localStorage.setItem(DISENO, v);
      if ((v === 'anterior') !== enAnterior) location.replace(enAnterior ? '../' : 'anterior/');
    },
  };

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
