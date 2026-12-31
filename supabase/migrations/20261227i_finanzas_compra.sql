-- Finanzas: valor de compra del BNA. Se usa al pasar dólares o euros a pesos; cotiz_usd y
-- cotiz_eur son los de venta, para pasar pesos a dólares. En 0 todavía no se consultó.
alter table public.fin_config
  add column cotiz_usd_compra numeric(14,2) not null default 0 check (cotiz_usd_compra >= 0),
  add column cotiz_eur_compra numeric(14,2) not null default 0 check (cotiz_eur_compra >= 0);
