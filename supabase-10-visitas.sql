-- Contador de visitas do site. Rode uma vez no SQL Editor do Supabase.
-- Visitante comum só consegue somar uma visita (registrar_visita); só o administrador lê o total.
create table if not exists public.visitas (
  dia date primary key,
  total integer not null default 0
);

alter table public.visitas enable row level security;
revoke all on table public.visitas from anon, authenticated;

create or replace function public.registrar_visita()
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.visitas (dia, total) values (current_date, 1)
  on conflict (dia) do update set total = public.visitas.total + 1;
$$;

create or replace function public.resumo_visitas()
returns json
language sql
stable
security definer
set search_path = public
as $$
  select case when (select public.is_admin()) then
    json_build_object(
      'total', coalesce((select sum(total) from public.visitas), 0),
      'hoje', coalesce((select total from public.visitas where dia = current_date), 0)
    )
  else null end;
$$;

grant execute on function public.registrar_visita() to anon, authenticated;
grant execute on function public.resumo_visitas() to authenticated;
