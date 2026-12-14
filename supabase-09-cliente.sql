-- Dados do cliente no pedido (nome, CPF, e-mail, telefone e endereço). Rode uma vez no Supabase.
alter table public.pedidos add column if not exists cliente jsonb;
