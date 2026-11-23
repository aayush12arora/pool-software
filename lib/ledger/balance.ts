import { fromPaise, toPaise } from "@/lib/billing/money";

export interface LedgerEntryLike {
  debit: number | string;
  credit: number | string;
}

/** Running balances computed from ledger transactions (debit increases dues). */
export function runningBalances<T extends LedgerEntryLike>(entries: T[]): (T & { running_balance: number })[] {
  let bal = 0;
  return entries.map((e) => {
    bal += toPaise(e.debit) - toPaise(e.credit);
    return { ...e, running_balance: fromPaise(bal) };
  });
}

export function ledgerBalance(entries: LedgerEntryLike[]): number {
  return fromPaise(entries.reduce((s, e) => s + toPaise(e.debit) - toPaise(e.credit), 0));
}
