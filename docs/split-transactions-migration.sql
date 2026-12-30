-- Split transactions: one purchase divided over several categories.
-- Run once in Supabase dashboard → SQL Editor. Safe to re-run.
--
-- A split is stored as ordinary transaction rows, one per part, that share a
-- `split_id`. They add up to the original amount, so every balance, total and
-- average in the app is right without knowing about splits.

alter table public.transactions add column if not exists split_id uuid;

create index if not exists transactions_split_id_idx
  on public.transactions (split_id) where split_id is not null;

-- Swaps a transaction (all its parts, if it is already split) for a new set of
-- rows, all or nothing — a half-saved split would change the account balance.
-- p_tx_id null = a brand-new transaction. SECURITY INVOKER: the table's own RLS
-- policies decide what the caller may read, delete and insert.
create or replace function public.save_split_transaction(p_budget_id uuid, p_tx_id uuid, p_rows jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_old public.transactions;
begin
  if p_tx_id is not null then
    select * into v_old from public.transactions
      where id = p_tx_id and budget_id = p_budget_id
      for update;
    if not found then
      raise exception 'This transaction was changed elsewhere. Reload and try again.';
    end if;
    delete from public.transactions
      where budget_id = p_budget_id
        and (id = p_tx_id or (v_old.split_id is not null and split_id = v_old.split_id));
  end if;

  insert into public.transactions
    (budget_id, date, type, amount, currency, fx_rate, category, subcategory,
     trip, account_id, comment, split_id, created_by, created_at)
  select
    p_budget_id, r.date, r.type, r.amount, r.currency, r.fx_rate, r.category, r.subcategory,
    r.trip, r.account_id, r.comment, r.split_id,
    -- Editing keeps who added it and when.
    case when p_tx_id is null then auth.uid() else v_old.created_by end,
    coalesce(v_old.created_at, now())
  from jsonb_populate_recordset(null::public.transactions, p_rows) r;
end;
$$;

revoke all on function public.save_split_transaction(uuid, uuid, jsonb) from public, anon;
grant execute on function public.save_split_transaction(uuid, uuid, jsonb) to authenticated;
