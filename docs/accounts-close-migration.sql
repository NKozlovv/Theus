-- Closing accounts (2027-01). Run once in the Supabase SQL editor.
-- A closed account keeps its transactions and stays in every balance and
-- history; it is only left out of lists and pickers. Null = open.
alter table public.accounts add column if not exists closed_on date;
