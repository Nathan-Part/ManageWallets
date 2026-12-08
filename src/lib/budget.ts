import { addMonths, dateInMonth, monthOf } from './dates'
import { isCurrency, type Currency } from './money'
import { dueDates, type RecurringSchedule } from './recurring'

// ---------------------------------------------------------------------------
// Réglages : budget par devise et jour de réinitialisation (stockés sur l'appareil)
// ---------------------------------------------------------------------------

export interface BudgetSettings {
  /** Jour du mois où le budget repart à zéro (1-28), ex. le jour du salaire. */
  resetDay: number
  /** Budget de dépenses par période, en centimes. Absent : on prend les revenus de la période. */
  amounts: Partial<Record<Currency, number>>
}

const KEY = 'managewallets.budget'
const DEFAULT: BudgetSettings = { resetDay: 1, amounts: {} }

export function sanitizeSettings(v: unknown): BudgetSettings {
  if (typeof v !== 'object' || v === null) return DEFAULT
  const o = v as Record<string, unknown>
  const day = Number(o.resetDay)
  const amounts: BudgetSettings['amounts'] = {}
  if (typeof o.amounts === 'object' && o.amounts !== null) {
    for (const [k, a] of Object.entries(o.amounts)) {
      if (isCurrency(k) && Number.isSafeInteger(a) && (a as number) > 0) amounts[k] = a as number
    }
  }
  return { resetDay: Number.isInteger(day) && day >= 1 && day <= 28 ? day : 1, amounts }
}

let settings: BudgetSettings = (() => {
  try { return sanitizeSettings(JSON.parse(localStorage.getItem(KEY) ?? 'null')) } catch { return DEFAULT }
})()
const listeners = new Set<() => void>()

export const getBudgetSettings = () => settings
export function subscribeBudget(fn: () => void) {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}
export function setBudgetSettings(patch: Partial<BudgetSettings>) {
  settings = sanitizeSettings({ ...settings, ...patch })
  try { localStorage.setItem(KEY, JSON.stringify(settings)) } catch { /* ignoré */ }
  listeners.forEach((fn) => fn())
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

const utc = (date: string) => {
  const [y, m, d] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}
export const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / 86_400_000)
export function addDays(date: string, n: number): string {
  return new Date(utc(date) + n * 86_400_000).toISOString().slice(0, 10)
}

/** Période de budget en cours : du dernier jour de réinitialisation (inclus) au prochain (exclu). */
export function periodOf(today: string, resetDay: number): { start: string; end: string } {
  let start = dateInMonth(monthOf(today), resetDay)
  if (start > today) start = dateInMonth(addMonths(monthOf(today), -1), resetDay)
  return { start, end: dateInMonth(addMonths(monthOf(start), 1), resetDay) }
}

// ---------------------------------------------------------------------------
// Rythme de dépense (comme une jauge de tokens qui se recharge à date fixe)
// ---------------------------------------------------------------------------

export interface TxLike { type: 'expense' | 'income'; amount: number; date: string; recurringId?: string }
export interface RuleLike extends RecurringSchedule { type: 'expense' | 'income'; amount: number }

export type PaceLevel = 'none' | 'ok' | 'watch' | 'danger' | 'over'

export interface Pace {
  level: PaceLevel
  start: string
  /** Date de réinitialisation (premier jour de la période suivante). */
  end: string
  budget: number
  budgetSource: 'set' | 'income'
  /** Dépensé depuis le début de la période. */
  spent: number
  /** Charges fixes de la période (récurrences déjà passées + à venir). */
  fixed: number
  /** Dépenses ponctuelles (hors récurrences) depuis le début de la période. */
  variableSpent: number
  /** Ce qui reste pour les dépenses ponctuelles une fois les charges fixes réservées. */
  allowance: number
  /** Dépense totale estimée à la fin de la période si le rythme actuel continue. */
  projected: number
  /** Montant qu'on peut encore dépenser par jour (aujourd'hui inclus) pour tenir. */
  perDay: number
  /** Jour où le budget sera épuisé à ce rythme (si avant la réinitialisation). */
  exhaustDate?: string
  daysElapsed: number
  daysLeft: number
}

/** Opérations récurrentes encore à venir dans la période (pas encore générées). */
function upcoming(rules: RuleLike[], today: string, end: string) {
  return rules.flatMap((r) => dueDates(r, addDays(end, -1)).filter((d) => d > today && d < end).map(() => r))
}

/**
 * Le budget couvre d'abord les charges fixes (loyer, abonnements…), qui tombent à date connue.
 * Seules les dépenses ponctuelles sont extrapolées au rythme moyen par jour depuis le début de la période,
 * pour ne pas déclencher d'alerte juste parce que le loyer est prélevé le 1er.
 */
export function computePace({ today, resetDay, budget: setBudget, txs, rules }: {
  today: string
  resetDay: number
  budget?: number
  /** Opérations de la devise affichée (au moins celles de la période). */
  txs: TxLike[]
  /** Règles récurrentes actives de la devise affichée. */
  rules: RuleLike[]
}): Pace {
  const { start, end } = periodOf(today, resetDay)
  const inPeriod = txs.filter((t) => t.date >= start && t.date <= today)
  const next = upcoming(rules.filter((r) => r.active), today, end)

  let income = 0, fixed = 0, variableSpent = 0
  for (const t of inPeriod) {
    if (t.type === 'income') income += t.amount
    else if (t.recurringId) fixed += t.amount
    else variableSpent += t.amount
  }
  const spent = fixed + variableSpent
  for (const r of next) r.type === 'income' ? (income += r.amount) : (fixed += r.amount)

  const budgetSource = setBudget && setBudget > 0 ? 'set' : 'income'
  const budget = budgetSource === 'set' ? setBudget! : income
  const daysTotal = daysBetween(start, end)
  const daysElapsed = daysBetween(start, today) + 1
  const daysLeft = daysBetween(today, end)
  const allowance = budget - fixed
  const rate = variableSpent / daysElapsed
  const projected = Math.round(fixed + rate * daysTotal)
  const perDay = Math.max(0, Math.floor((allowance - variableSpent) / daysLeft))
  const base = { start, end, budget, budgetSource, spent, fixed, variableSpent, allowance, projected, perDay, daysElapsed, daysLeft } as const

  if (budget <= 0) return { ...base, level: 'none' }
  if (variableSpent >= allowance) return { ...base, level: 'over' }
  if (rate > 0) {
    // Jour où le cumul des dépenses ponctuelles atteint l'enveloppe disponible.
    const exhaustDate = addDays(start, Math.ceil(allowance / rate) - 1)
    if (exhaustDate < end) return { ...base, level: 'danger', exhaustDate }
  }
  return { ...base, level: projected > budget * 0.9 ? 'watch' : 'ok' }
}

// ---------------------------------------------------------------------------
// Rentabilité : combien faut-il gagner par mois pour couvrir ses dépenses ?
// ---------------------------------------------------------------------------

export interface Profitability {
  /** Mois réellement utilisés pour les moyennes. */
  months: string[]
  /** Charges fixes mensuelles (récurrences actives). */
  fixed: number
  /** Moyenne mensuelle des dépenses ponctuelles. */
  variable: number
  /** Revenu mensuel minimum pour ne pas perdre d'argent. */
  need: number
  /** Revenu mensuel moyen constaté (ou prévu par les récurrences, si plus élevé). */
  income: number
  /** income - need : positif = marge, négatif = ce qu'il manque. */
  margin: number
  /** Le mois en cours est extrapolé faute d'historique complet. */
  estimated: boolean
}

export function computeProfitability({ today, txs, rules, span = 3 }: {
  today: string
  /** Opérations de la devise affichée sur au moins les `span` derniers mois. */
  txs: TxLike[]
  rules: RuleLike[]
  span?: number
}): Profitability {
  const current = monthOf(today)
  const active = rules.filter((r) => r.active)
  const ruleFixed = active.filter((r) => r.type === 'expense').reduce((s, r) => s + r.amount, 0)
  const ruleIncome = active.filter((r) => r.type === 'income').reduce((s, r) => s + r.amount, 0)

  const byMonth = new Map<string, { income: number; fixed: number; variable: number }>()
  for (const t of txs) {
    const m = monthOf(t.date)
    const v = byMonth.get(m) ?? { income: 0, fixed: 0, variable: 0 }
    if (t.type === 'income') v.income += t.amount
    else if (t.recurringId) v.fixed += t.amount
    else v.variable += t.amount
    byMonth.set(m, v)
  }

  // Derniers mois complets avec des données ; à défaut, le mois en cours extrapolé.
  let months = Array.from({ length: span }, (_, i) => addMonths(current, -(i + 1))).filter((m) => byMonth.has(m)).reverse()
  let estimated = false
  let stats = months.map((m) => byMonth.get(m)!)
  if (!months.length && byMonth.has(current)) {
    estimated = true
    months = [current]
    const v = byMonth.get(current)!
    const [y, mo, d] = today.split('-').map(Number)
    const factor = new Date(y, mo, 0).getDate() / d
    stats = [{ income: v.income, fixed: v.fixed, variable: Math.round(v.variable * factor) }]
  }
  const avg = (f: (s: { income: number; fixed: number; variable: number }) => number) =>
    stats.length ? Math.round(stats.reduce((s, x) => s + f(x), 0) / stats.length) : 0

  const fixed = ruleFixed || avg((s) => s.fixed)
  const variable = avg((s) => s.variable)
  const need = fixed + variable
  const income = Math.max(avg((s) => s.income), ruleIncome)
  return { months, fixed, variable, need, income, margin: income - need, estimated }
}
