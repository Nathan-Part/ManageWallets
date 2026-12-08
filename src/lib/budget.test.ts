import { describe, expect, it } from 'vitest'
import { addDays, computePace, computeProfitability, daysBetween, periodOf, sanitizeSettings, type RuleLike, type TxLike } from './budget'

const exp = (date: string, euros: number, recurringId?: string): TxLike => ({ type: 'expense', amount: euros * 100, date, recurringId })
const inc = (date: string, euros: number, recurringId?: string): TxLike => ({ type: 'income', amount: euros * 100, date, recurringId })
const rule = (type: 'expense' | 'income', euros: number, day: number, lastDate?: string): RuleLike =>
  ({ type, amount: euros * 100, day, startDate: '2026-01-01', lastDate, active: true })

describe('dates', () => {
  it('compte les jours et en ajoute', () => {
    expect(daysBetween('2026-12-01', '2027-01-01')).toBe(31)
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })
  it('calcule la période de budget selon le jour de réinitialisation', () => {
    expect(periodOf('2026-12-08', 1)).toEqual({ start: '2026-12-01', end: '2027-01-01' })
    expect(periodOf('2026-12-08', 10)).toEqual({ start: '2026-11-10', end: '2026-12-10' })
    expect(periodOf('2026-12-10', 10)).toEqual({ start: '2026-12-10', end: '2027-01-10' })
  })
})

describe('sanitizeSettings', () => {
  it('ignore les valeurs invalides', () => {
    expect(sanitizeSettings({ resetDay: 31, amounts: { EUR: 1000, USD: 5, ILS: -3 } })).toEqual({ resetDay: 1, amounts: { EUR: 1000 } })
    expect(sanitizeSettings(null)).toEqual({ resetDay: 1, amounts: {} })
  })
})

describe('computePace', () => {
  it('prévient quand le budget sera épuisé avant la réinitialisation', () => {
    // 8 jours écoulés, 800 € dépensés sur 1 500 € : 100 €/jour, épuisé le 15 alors que ça repart le 1er.
    const p = computePace({ today: '2026-12-08', resetDay: 1, budget: 150_000, txs: [exp('2026-12-03', 800)], rules: [] })
    expect(p.level).toBe('danger')
    expect(p.exhaustDate).toBe('2026-12-15')
    expect(p.end).toBe('2027-01-01')
    expect(p.perDay).toBe(Math.floor(70_000 / 24))
  })

  it('ne panique pas à cause du loyer prélevé le 1er', () => {
    const txs = [exp('2026-12-01', 900, 'loyer'), exp('2026-12-05', 80)]
    const p = computePace({ today: '2026-12-08', resetDay: 1, budget: 200_000, txs, rules: [] })
    expect(p.fixed).toBe(90_000)
    expect(p.variableSpent).toBe(8_000)
    expect(p.level).toBe('ok')
  })

  it('réserve les charges fixes encore à venir', () => {
    const p = computePace({
      today: '2026-12-08', resetDay: 1, budget: 100_000,
      txs: [exp('2026-12-04', 100)], rules: [rule('expense', 950, 20, '2026-11-20')],
    })
    expect(p.fixed).toBe(95_000)
    expect(p.level).toBe('over')
  })

  it('utilise les revenus de la période quand aucun budget n’est fixé', () => {
    const p = computePace({
      today: '2026-12-08', resetDay: 1,
      txs: [inc('2026-12-01', 2000), exp('2026-12-02', 50)], rules: [rule('income', 300, 15, '2026-11-15')],
    })
    expect(p.budgetSource).toBe('income')
    expect(p.budget).toBe(230_000)
    expect(p.level).toBe('ok')
  })

  it('ne fait rien sans budget ni revenus', () => {
    expect(computePace({ today: '2026-12-08', resetDay: 1, txs: [exp('2026-12-02', 50)], rules: [] }).level).toBe('none')
  })

  it('ignore les opérations hors période', () => {
    const p = computePace({ today: '2026-12-08', resetDay: 1, budget: 100_000, txs: [exp('2026-11-28', 5000)], rules: [] })
    expect(p.spent).toBe(0)
    expect(p.level).toBe('ok')
  })
})

describe('computeProfitability', () => {
  it('additionne charges fixes et dépenses courantes moyennes', () => {
    const txs = [
      inc('2026-09-01', 2500), exp('2026-09-10', 600),
      inc('2026-10-01', 2500), exp('2026-10-10', 800),
      inc('2026-11-01', 2500), exp('2026-11-10', 1000), exp('2026-11-01', 900, 'loyer'),
    ]
    const p = computeProfitability({ today: '2026-12-08', txs, rules: [rule('expense', 900, 1), rule('expense', 15, 5)] })
    expect(p.months).toEqual(['2026-09', '2026-10', '2026-11'])
    expect(p.fixed).toBe(91_500)
    expect(p.variable).toBe(80_000)
    expect(p.need).toBe(171_500)
    expect(p.income).toBe(250_000)
    expect(p.margin).toBe(78_500)
  })

  it('extrapole le mois en cours quand il n’y a pas d’historique', () => {
    const p = computeProfitability({ today: '2026-12-10', txs: [exp('2026-12-05', 100)], rules: [] })
    expect(p.estimated).toBe(true)
    expect(p.variable).toBe(31_000)
    expect(p.margin).toBe(-31_000)
  })
})
