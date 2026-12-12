-- Forma3D: catálogo e contatos públicos, editáveis apenas por administradores.
-- Projeto dedicado: precificador-3d (tgulvibsqfsezwuuxnqr), separado do projeto das vagas.
begin;
-- Perfis e papel de administrador (o app lê profiles.role = 'admin').
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  role text not null default 'customer' check (role in ('customer','admin')),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;
create policy profiles_self_read on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin');
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email) on conflict (id) do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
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
