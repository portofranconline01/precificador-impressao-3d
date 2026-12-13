-- Pedidos da vitrine. Só o servidor (funções do Supabase) grava; o admin lê.
create table if not exists public.pedidos (
  id uuid primary key,
  created_at timestamptz not null default now(),
  status text not null default 'pendente',
  total numeric(10,2) not null,
  items jsonb not null,
  mp_preference_id text,
  mp_payment_id text
);

alter table public.pedidos enable row level security;
revoke all on table public.pedidos from anon, authenticated;
grant select on table public.pedidos to authenticated;

create policy pedidos_admin_read on public.pedidos
  for select to authenticated using ((select public.is_admin()));
