-- Finanzas de la madre: a qué mes corresponden los montos. Lo cambia "Empezar mes nuevo", no el
-- calendario. En las cuentas no se usa.
alter table public.fin_madre add column mes date not null
  default (date_trunc('month', now() at time zone 'America/Argentina/Buenos_Aires'))::date
  check (extract(day from mes) = 1);
