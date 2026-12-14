-- Valor manual por peça (opcional). Fica na tabela privada: só o admin lê.
-- Quando preenchido, substitui o valor calculado (gramas, horas, custos e margem).
alter table public.precificador3d_fontes
  add column if not exists manual_price numeric(10,2)
  check (manual_price is null or (manual_price > 0 and manual_price < 10000000));
