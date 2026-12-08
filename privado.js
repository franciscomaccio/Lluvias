// Tarjetas privadas ("Adentro" y, mientras se prueba, "Radar"): decide si aparecen en la lista de tarjetas.
// Es solo para la interfaz: los datos los protege Supabase con RLS (indoor_readings +
// can_see_private()), así que aunque alguien toque este valor no ve nada.
(() => {
  'use strict';
  const KEY = 'climaAdentro';
  const allowed = () => { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } };
  function set(on) {
    const prev = allowed();
    try { on ? localStorage.setItem(KEY, '1') : localStorage.removeItem(KEY); } catch (e) { /* sin localStorage */ }
    if (prev !== on) window.dispatchEvent(new CustomEvent('clima-privado', { detail: on }));
  }
  async function check(client) {
    const { data: { session } } = await client.auth.getSession();
    if (!session) { set(false); return false; }
    const { data, error } = await client.rpc('can_see_private');
    if (error) return allowed(); // sin red o sesión vencida: se deja como estaba
    set(data === true);
    return data === true;
  }
  function watch(client) {
    check(client);
    client.auth.onAuthStateChange((ev) => {
      if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') check(client);
    });
  }
  window.ClimaPrivado = { allowed, check, watch };
})();
