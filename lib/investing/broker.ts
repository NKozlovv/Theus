import type { Account } from '@/lib/supabase/types';

/** The cash account that stands for Interactive Brokers (EUR, named "IB", "IBKR" or similar). */
export function findBrokerAccount(accounts: Account[]): Account | undefined {
  return accounts.find((a) => a.currency === 'EUR' && /\b(ib|ibkr|interactive brokers)\b/i.test(a.name));
}
