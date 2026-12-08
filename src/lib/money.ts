export type Currency = 'EUR' | 'ILS'
export const CURRENCIES: { code: Currency; symbol: string; label: string }[] = [
  { code: 'EUR', symbol: '€', label: 'Euro' },
  { code: 'ILS', symbol: '₪', label: 'Shekel' },
]

const KEY = 'managewallets.currency'
export const isCurrency = (v: unknown): v is Currency => v === 'EUR' || v === 'ILS'

function load(): Currency {
  try {
    const v = localStorage.getItem(KEY)
    if (isCurrency(v)) return v
  } catch { /* stockage indisponible */ }
  return 'EUR'
}

let currency = load()
const formatters = new Map<Currency, Intl.NumberFormat>()
const listeners = new Set<() => void>()

function fmtFor(c: Currency) {
  let f = formatters.get(c)
  if (!f) formatters.set(c, (f = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: c })))
  return f
}

/** Portefeuille affiché : chaque opération garde sa propre devise, les deux ne sont jamais additionnées. */
export const getCurrency = () => currency
export const currencySymbol = (c: Currency = currency) => CURRENCIES.find((x) => x.code === c)!.symbol
export function subscribeCurrency(fn: () => void) {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}
/** Change le portefeuille affiché (€ ou ₪). Ne modifie aucun montant. */
export function setCurrency(c: unknown) {
  if (!isCurrency(c) || c === currency) return
  currency = c
  try { localStorage.setItem(KEY, c) } catch { /* ignoré */ }
  listeners.forEach((fn) => fn())
}

/** Les montants sont stockés en centimes (entiers) pour éviter les erreurs d'arrondi. */
export function formatMoney(cents: number, c: Currency = currency): string {
  return fmtFor(c).format(cents / 100)
}

/** Montant signé : "−12,50 €" ou "+12,50 €" (sign = true). */
export function formatSigned(cents: number, sign = false, c: Currency = currency): string {
  return (cents < 0 ? '−' : sign ? '+' : '') + formatMoney(Math.abs(cents), c)
}

/** "12,50" | "12.5" | "1 200" -> centimes. null si invalide, <= 0 ou trop grand. */
export function parseAmount(input: string): number | null {
  const s = input.replace(/[\s  €₪]/g, '').replace(',', '.')
  if (!/^\d+(\.\d{0,2})?$/.test(s)) return null
  const cents = Math.round(parseFloat(s) * 100)
  // Plafond à 1 milliard : au-delà, la sauvegarde ne pourrait pas être réimportée.
  return cents > 0 && cents <= 100_000_000_000 ? cents : null
}

export function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',').replace(/,00$/, '')
}
