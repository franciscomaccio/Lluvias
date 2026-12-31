// Cuánto dura abierta la sesión en este dispositivo. La comparten los dos diseños.
// Se guarda en localStorage para que siga al cerrar la app, junto con la hora del último uso.
// Va antes de fin.js: si ya venció, se borra antes de que la página la lea.
(() => {
  'use strict';
  const MINUTOS = 60, CLAVE = 'finanzas-sesion', USO = 'finanzas-uso';
  const vencida = () => {
    const paso = Date.now() - Number(localStorage.getItem(USO));
    return !(paso > -60000 && paso <= MINUTOS * 60000); // muy en el futuro: cambió el reloj
  };
  let anotado = 0;
  const usar = () => {
    if (Math.abs(Date.now() - anotado) < 5000) return;
    anotado = Date.now();
    localStorage.setItem(USO, String(anotado));
  };
  const borrar = () => { anotado = 0; localStorage.removeItem(CLAVE); localStorage.removeItem(USO); };
  if (vencida()) borrar();
  window.Sesion = { CLAVE, vencida, usar, borrar };
})();
