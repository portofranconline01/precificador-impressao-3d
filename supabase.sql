-- Forma3D: catálogo e contatos públicos, editáveis apenas por administradores.
-- Projeto escolhido: vagas-porto-franco-online.
begin;
create table public.precificador3d_content (
  id text primary key check (id in ('catalogo','observacoes','configuracoes')),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null default auth.uid()
);
alter table public.precificador3d_content enable row level security;
revoke all on table public.precificador3d_content from anon, authenticated;
grant select on table public.precificador3d_content to anon, authenticated;
grant insert, update, delete on table public.precificador3d_content to authenticated;
create policy precificador3d_public_read on public.precificador3d_content
  for select to anon, authenticated using (true);
create policy precificador3d_admin_insert on public.precificador3d_content
  for insert to authenticated with check ((select public.is_admin()));
create policy precificador3d_admin_update on public.precificador3d_content
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy precificador3d_admin_delete on public.precificador3d_content
  for delete to authenticated using ((select public.is_admin()));
commit;
