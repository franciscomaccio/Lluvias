-- Finanzas: gastos con un monto mensual que se van pagando durante el mes. En el mes en
-- curso se cuenta lo que queda (monto - gastado); el monto del mes no cambia, así que
-- tampoco lo proyectado desde él.
alter table public.fin_items add column de_a_poco boolean not null default false;
alter table public.fin_montos add column gastado numeric(16,2) not null default 0 check (gastado >= 0);
