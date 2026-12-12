-- Links das páginas originais (Bambu Studio / MakerWorld): visíveis somente para administradores.
-- O público lê apenas a vitrine, que nunca inclui este link.
begin;
create table if not exists public.precificador3d_fontes (
  id text primary key,
  url text not null check (char_length(url) <= 500),
  updated_at timestamptz not null default now()
);
alter table public.precificador3d_fontes enable row level security;
revoke all on table public.precificador3d_fontes from anon, authenticated;
grant select, insert, update, delete on table public.precificador3d_fontes to authenticated;
create policy fontes_admin_select on public.precificador3d_fontes
  for select to authenticated using ((select public.is_admin()));
create policy fontes_admin_insert on public.precificador3d_fontes
  for insert to authenticated with check ((select public.is_admin()));
create policy fontes_admin_update on public.precificador3d_fontes
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy fontes_admin_delete on public.precificador3d_fontes
  for delete to authenticated using ((select public.is_admin()));
commit;
