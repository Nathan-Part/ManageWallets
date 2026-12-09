import { describe, expect, it } from 'vitest'
import { convert, inCurrency, parseRateResponse, sanitizeFx } from './fx'

describe('parseRateResponse', () => {
  it('lit une réponse valide', () => {
    expect(parseRateResponse({ amount: 1, base: 'EUR', date: '2026-12-07', rates: { ILS: 3.85 } })).toEqual({ rate: 3.85, date: '2026-12-07' })
  })
  it('refuse les réponses invalides ou piégées', () => {
    expect(parseRateResponse(null)).toBeNull()
    expect(parseRateResponse({ base: 'USD', date: '2026-12-07', rates: { ILS: 3.85 } })).toBeNull()
    expect(parseRateResponse({ base: 'EUR', date: 'hier', rates: { ILS: 3.85 } })).toBeNull()
    expect(parseRateResponse({ base: 'EUR', date: '2026-12-07', rates: { ILS: '3.85' } })).toBeNull()
    expect(parseRateResponse({ base: 'EUR', date: '2026-12-07', rates: { ILS: 0 } })).toBeNull()
    expect(parseRateResponse({ base: 'EUR', date: '2026-12-07', rates: { ILS: 1e9 } })).toBeNull()
    expect(parseRateResponse({ base: 'EUR', date: '2026-12-07', rates: { ILS: NaN } })).toBeNull()
  })
})

describe('sanitizeFx', () => {
  it('ne garde que des valeurs plausibles', () => {
    expect(sanitizeFx({ auto: 3.9, autoDate: '2026-12-07', fetchedAt: 5, manual: 50, x: 1 })).toEqual({ auto: 3.9, autoDate: '2026-12-07', fetchedAt: 5 })
    expect(sanitizeFx('x')).toEqual({})
  })
})

describe('convert', () => {
  it('convertit dans les deux sens', () => {
    expect(convert(1000, 'EUR', 'ILS', 3.85)).toBe(3850)
    expect(convert(3850, 'ILS', 'EUR', 3.85)).toBe(1000)
    expect(convert(1234, 'ILS', 'ILS', undefined)).toBe(1234)
    expect(convert(1000, 'EUR', 'ILS', undefined)).toBeNull()
  })
  it('additionne € et ₪ dans la devise affichée', () => {
    const items = [{ amount: 1000, currency: 'EUR' as const }, { amount: 500, currency: 'ILS' as const }]
    expect(inCurrency(items, 'ILS', 4).items.map((i) => i.amount)).toEqual([4000, 500])
    expect(inCurrency(items, 'EUR', 4).items.map((i) => i.amount)).toEqual([1000, 125])
    const none = inCurrency(items, 'ILS', undefined)
    expect(none.items.map((i) => i.amount)).toEqual([500])
    expect(none.skipped).toBe(1)
  })
  it('ignore les opérations non comptées dans le solde', () => {
    const items = [{ amount: 1000, currency: 'ILS' as const }, { amount: 500, currency: 'ILS' as const, excluded: true }]
    const r = inCurrency(items, 'ILS', 4)
    expect(r.items.map((i) => i.amount)).toEqual([1000])
    expect(r.skipped).toBe(0)
  })
})
