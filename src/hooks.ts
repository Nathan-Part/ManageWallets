import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useSyncExternalStore } from 'react'
import { db, type Category, type Recurring, type Transaction } from './db'
import { getBudgetSettings, subscribeBudget } from './lib/budget'
import { effectiveRate, getFx, inCurrency, subscribeFx } from './lib/fx'
import { getCurrency, subscribeCurrency, type Currency } from './lib/money'

/** Devise d'affichage (€ ou ₪) : tous les montants y sont convertis pour les totaux. */
export const useCurrency = (): Currency => useSyncExternalStore(subscribeCurrency, getCurrency)
export const useBudgetSettings = () => useSyncExternalStore(subscribeBudget, getBudgetSettings)
export const useFx = () => useSyncExternalStore(subscribeFx, getFx)
/** Taux € → ₪ utilisé (manuel ou automatique), undefined si inconnu. */
export const useRate = () => effectiveRate(useFx())

export function useCategories(): Map<string, Category> {
  const list = useLiveQuery(() => db.categories.toArray(), [])
  return useMemo(() => new Map((list ?? []).map((c) => [c.id, c])), [list])
}

/** Opérations (toutes devises) entre deux dates incluses. */
export function useTransactionsBetween(from: string, to: string): Transaction[] | undefined {
  return useLiveQuery(() => db.transactions.where('date').between(from, to, true, true).toArray(), [from, to])
}

export function useMonthTransactions(month: string): Transaction[] | undefined {
  return useTransactionsBetween(`${month}-01`, `${month}-31`)
}

export function useRules(): Recurring[] | undefined {
  return useLiveQuery(() => db.recurring.toArray(), [])
}

/** Ramène des opérations dans la devise affichée (conversion au taux du moment). */
export function useInCurrency<T extends { amount: number; currency: Currency; excluded?: boolean }>(items: T[] | undefined, to?: Currency) {
  const view = useCurrency()
  const currency = to ?? view
  const rate = useRate()
  return useMemo(() => (items ? { ...inCurrency(items, currency, rate), currency, rate } : undefined), [items, currency, rate])
}

export function totals(txs: Transaction[]) {
  let income = 0
  let expense = 0
  for (const t of txs) t.type === 'income' ? (income += t.amount) : (expense += t.amount)
  return { income, expense, balance: income - expense }
}
