-- Dados internos de cada peça (somente administrador): link de origem, gramas, horas e se o valor aparece na vitrine.
-- A vitrine pública guarda apenas o preço final, e só das peças marcadas para mostrar valor.
begin;
alter table public.precificador3d_fontes alter column url drop not null;
alter table public.precificador3d_fontes add column if not exists grams numeric check (grams is null or (grams > 0 and grams < 100000));
alter table public.precificador3d_fontes add column if not exists hours numeric check (hours is null or (hours > 0 and hours < 10000));
alter table public.precificador3d_fontes add column if not exists show_price boolean not null default false;
commit;
