import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useSyncExternalStore } from 'react'
import { db, type Category, type Recurring, type Transaction } from './db'
import { getBudgetSettings, subscribeBudget } from './lib/budget'
import { getCurrency, subscribeCurrency, type Currency } from './lib/money'

/** Portefeuille affiché (€ ou ₪). */
export const useCurrency = (): Currency => useSyncExternalStore(subscribeCurrency, getCurrency)
export const useBudgetSettings = () => useSyncExternalStore(subscribeBudget, getBudgetSettings)

export function useCategories(): Map<string, Category> {
  const list = useLiveQuery(() => db.categories.toArray(), [])
  return useMemo(() => new Map((list ?? []).map((c) => [c.id, c])), [list])
}

/** Opérations entre deux dates incluses, uniquement dans la devise donnée. */
export function useTransactionsBetween(from: string, to: string, currency: Currency): Transaction[] | undefined {
  return useLiveQuery(
    () => db.transactions.where('date').between(from, to, true, true).filter((t) => t.currency === currency).toArray(),
    [from, to, currency],
  )
}

export function useMonthTransactions(month: string): Transaction[] | undefined {
  return useTransactionsBetween(`${month}-01`, `${month}-31`, useCurrency())
}

export function useRules(currency?: Currency): Recurring[] | undefined {
  return useLiveQuery(
    () => db.recurring.filter((r) => !currency || r.currency === currency).toArray(),
    [currency],
  )
}

export function totals(txs: Transaction[]) {
  let income = 0
  let expense = 0
  for (const t of txs) t.type === 'income' ? (income += t.amount) : (expense += t.amount)
  return { income, expense, balance: income - expense }
}
