-- Investing: allow share sales (FIFO is computed in the app, lib/investing/calc.ts).
-- Run once in Supabase dashboard → SQL Editor. Safe to re-run.
alter table public.investment_lots drop constraint if exists investment_lots_type_check;
alter table public.investment_lots
  add constraint investment_lots_type_check check (type in ('buy', 'open', 'sell'));
