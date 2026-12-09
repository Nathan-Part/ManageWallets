import type { Currency } from './money'

/**
 * Taux de change € ↔ ₪.
 *
 * Sécurité (dépôt public) : aucune clé ni secret. Le taux vient d'une API publique et gratuite
 * (taux de référence de la Banque centrale européenne, via Frankfurter). La requête ne contient
 * aucune donnée personnelle (ni montant, ni opération), part sans cookie ni Referer, et la réponse
 * est validée strictement avant usage. Un taux manuel peut remplacer le taux automatique, et
 * l'appli fonctionne hors ligne avec le dernier taux connu.
 */
export const FX_SOURCES = [
  'https://api.frankfurter.dev/v1/latest?base=EUR&symbols=ILS',
  'https://api.frankfurter.app/latest?from=EUR&to=ILS',
]
/** Bornes de plausibilité : un taux hors de cet intervalle est refusé (réponse corrompue ou piégée). */
export const RATE_MIN = 1
export const RATE_MAX = 10
const REFRESH_MS = 6 * 3600_000

export interface FxState {
  /** Shekels pour 1 € (taux automatique). */
  auto?: number
  /** Date de publication du taux automatique (YYYY-MM-DD). */
  autoDate?: string
  /** Moment du dernier téléchargement (ms). */
  fetchedAt?: number
  /** Taux saisi à la main : prioritaire sur le taux automatique. */
  manual?: number
}

const isRate = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= RATE_MIN && v <= RATE_MAX
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

export function sanitizeFx(v: unknown): FxState {
  if (typeof v !== 'object' || v === null) return {}
  const o = v as Record<string, unknown>
  const out: FxState = {}
  if (isRate(o.auto)) out.auto = o.auto
  if (isDay(o.autoDate)) out.autoDate = o.autoDate
  if (Number.isSafeInteger(o.fetchedAt) && (o.fetchedAt as number) > 0) out.fetchedAt = o.fetchedAt as number
  if (isRate(o.manual)) out.manual = o.manual
  return out
}

/** Lit la réponse de l'API : { base: 'EUR', date: 'YYYY-MM-DD', rates: { ILS: 3.9 } }. null si invalide. */
export function parseRateResponse(json: unknown): { rate: number; date: string } | null {
  if (typeof json !== 'object' || json === null) return null
  const o = json as Record<string, unknown>
  if (o.base !== 'EUR' || !isDay(o.date) || typeof o.rates !== 'object' || o.rates === null) return null
  const rate = (o.rates as Record<string, unknown>).ILS
  return isRate(rate) ? { rate, date: o.date } : null
}

const KEY = 'managewallets.fx'
let state: FxState = (() => {
  try { return sanitizeFx(JSON.parse(localStorage.getItem(KEY) ?? 'null')) } catch { return {} }
})()
const listeners = new Set<() => void>()

function save(next: FxState) {
  state = sanitizeFx(next)
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* ignoré */ }
  listeners.forEach((fn) => fn())
}

export const getFx = () => state
export function subscribeFx(fn: () => void) {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}
/** Taux utilisé : manuel s'il existe, sinon automatique. undefined si aucun taux connu. */
export const effectiveRate = (s: FxState = state) => s.manual ?? s.auto

export function setManualRate(rate: number | undefined) {
  save({ ...state, manual: rate })
}

let inflight: Promise<boolean> | null = null
/** Télécharge le taux du jour (au plus toutes les 6 h, sauf force). Renvoie true si un taux a été obtenu. */
export function refreshRate(force = false): Promise<boolean> {
  if (!force && state.fetchedAt && Date.now() - state.fetchedAt < REFRESH_MS) return Promise.resolve(true)
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve(false)
  inflight ??= (async () => {
    for (const url of FX_SOURCES) {
      try {
        const res = await fetch(url, {
          credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', redirect: 'error',
          signal: AbortSignal.timeout(8000),
        })
        if (!res.ok) continue
        const text = await res.text()
        if (text.length > 10_000) continue
        const parsed = parseRateResponse(JSON.parse(text))
        if (!parsed) continue
        save({ ...state, auto: parsed.rate, autoDate: parsed.date, fetchedAt: Date.now() })
        return true
      } catch { /* source suivante */ }
    }
    return false
  })().finally(() => { inflight = null })
  return inflight
}

/** Convertit un montant en centimes d'une devise à l'autre. null si aucun taux n'est connu. */
export function convert(cents: number, from: Currency, to: Currency, rate = effectiveRate()): number | null {
  if (from === to) return cents
  if (!rate) return null
  return Math.round(from === 'EUR' ? cents * rate : cents / rate)
}

export const otherCurrency = (c: Currency): Currency => (c === 'EUR' ? 'ILS' : 'EUR')

/**
 * Ramène des opérations dans la devise affichée. Celles d'une autre devise sont converties ;
 * sans taux connu elles sont mises de côté (`skipped`) plutôt qu'additionnées telles quelles.
 */
export function inCurrency<T extends { amount: number; currency: Currency; excluded?: boolean }>(items: T[], to: Currency, rate = effectiveRate()) {
  const out: T[] = []
  let skipped = 0
  for (const it of items) {
    // Opération marquée « non comptée » : ignorée dans tous les totaux.
    if (it.excluded) continue
    const amount = convert(it.amount, it.currency, to, rate)
    if (amount === null) skipped++
    else out.push(amount === it.amount && it.currency === to ? it : { ...it, amount, currency: to })
  }
  return { items: out, skipped }
}
