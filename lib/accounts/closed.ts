import type { Account } from '@/lib/supabase/types';

/**
 * Accounts to offer in lists and pickers. Closed ones are left out unless
 * named in `keep` (an old entry being edited must not lose its account).
 * Never use this for balance maths: a closed account's history still counts.
 */
export function openAccounts<T extends Account>(accounts: T[], ...keep: (string | null | undefined)[]): T[] {
  return accounts.filter((a) => !a.closed_on || keep.includes(a.id));
}
