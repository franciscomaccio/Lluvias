-- El dueño de finanzas usa su mismo usuario de Chaparrón: fin_vincular() solo lo anota
-- en fin_dueno y ya no toca su perfil. Los demás usuarios siguen sin acceso.
create or replace function public.fin_vincular(p_email text) returns text
language plpgsql set search_path = '' as $$
declare v_id uuid;
begin
  select id into v_id from auth.users where lower(email) = lower(trim(p_email));
  if v_id is null then raise exception 'No hay un usuario con ese email'; end if;
  insert into public.fin_dueno (user_id) values (v_id)
    on conflict (unico) do update set user_id = excluded.user_id;
  return 'Listo';
end $$;
