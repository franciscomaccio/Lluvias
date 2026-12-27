// Ingreso con huella. Recuerda qué clave se usó en este dispositivo para pedir esa directamente.
// Lo guardado es solo el identificador de la clave: sin la huella no sirve para entrar.
(() => {
  'use strict';
  const LUGAR = 'finanzas-huella';
  const leer = () => localStorage.getItem(LUGAR);
  const borrar = () => localStorage.removeItem(LUGAR);
  const P = window.PublicKeyCredential;
  const directo = !!(P && P.parseRequestOptionsFromJSON && P.parseCreationOptionsFromJSON && P.prototype.toJSON);

  // Devuelve { error, sistema }: sistema indica que lo canceló o rechazó el dispositivo, no el servidor.
  async function pedir(db, id, signal) {
    if (!directo) return db.auth.signInWithPasskey({ options: { signal } });
    const { data, error } = await db.auth.passkey.startAuthentication();
    if (error) return { error };
    let clave;
    try {
      const opciones = { ...data.options };
      if (id) opciones.allowCredentials = [{ type: 'public-key', id, transports: ['internal'] }];
      clave = await navigator.credentials.get({ publicKey: P.parseRequestOptionsFromJSON(opciones), signal });
    } catch (e) { return { error: e, sistema: true }; }
    if (signal.aborted) return { error: new Error('Se dejó de pedir la huella'), sistema: true };
    const r = await db.auth.passkey.verifyAuthentication({ challengeId: data.challenge_id, credential: clave.toJSON() });
    // Si se usó la de otro dispositivo, con un código QR, acá no se la puede pedir directamente.
    if (!r.error && clave.authenticatorAttachment === 'platform') localStorage.setItem(LUGAR, clave.id);
    return { error: r.error };
  }
  async function activar(db) {
    if (!directo) return db.auth.registerPasskey();
    const { data, error } = await db.auth.passkey.startRegistration();
    if (error) return { error };
    let clave;
    try {
      clave = await navigator.credentials.create({ publicKey: P.parseCreationOptionsFromJSON(data.options) });
    } catch (e) { return { error: e }; }
    const r = await db.auth.passkey.verifyRegistration({ challengeId: data.challenge_id, credential: clave.toJSON() });
    if (!r.error && clave.authenticatorAttachment === 'platform') localStorage.setItem(LUGAR, clave.id);
    return { error: r.error };
  }
  window.Huella = { leer, borrar, pedir, activar };
})();
