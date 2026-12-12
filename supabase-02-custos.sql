-- Custos internos da impressão (filamento, energia, máquina, perdas e margem).
-- Somente administradores leem ou alteram. O público nunca vê estes valores.
begin;
create table if not exists public.precificador3d_custos (
  id text primary key default 'padrao' check (id = 'padrao'),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.precificador3d_custos enable row level security;
revoke all on table public.precificador3d_custos from anon, authenticated;
grant select, insert, update on table public.precificador3d_custos to authenticated;
create policy custos_admin_select on public.precificador3d_custos
  for select to authenticated using ((select public.is_admin()));
create policy custos_admin_insert on public.precificador3d_custos
  for insert to authenticated with check ((select public.is_admin()));
create policy custos_admin_update on public.precificador3d_custos
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
commit;
