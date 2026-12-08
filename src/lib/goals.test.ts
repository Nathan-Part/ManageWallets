import { describe, expect, it } from 'vitest'
import { goalPlan } from './goals'

describe('goalPlan', () => {
  it('calcule le reste et la progression', () => {
    const p = goalPlan({ target: 120_000, saved: 30_000 }, '2026-12-08')
    expect(p.remaining).toBe(90_000)
    expect(p.pct).toBe(25)
    expect(p.done).toBe(false)
    expect(p.perMonth).toBeUndefined()
  })

  it('donne l’effort mensuel et hebdomadaire pour tenir la date', () => {
    // 900 € à trouver en ~182 jours : ≈ 150 €/mois, ≈ 35 €/semaine
    const p = goalPlan({ target: 120_000, saved: 30_000, deadline: '2027-06-08' }, '2026-12-08', 60_000)
    expect(p.daysLeft).toBe(182)
    expect(p.perMonth).toBe(Math.ceil((90_000 / 182) * 30.44))
    expect(p.perWeek).toBe(Math.ceil((90_000 / 182) * 7))
    expect(p.marginShare).toBeCloseTo(p.perMonth! / 60_000)
  })

  it('estime quand l’objectif sera atteint avec la marge actuelle', () => {
    const p = goalPlan({ target: 100_000, saved: 0 }, '2026-12-08', 30_000)
    expect(p.etaMonths).toBe(4)
    expect(p.etaMonth).toBe('2027-04')
  })

  it('sans marge positive, pas d’estimation', () => {
    expect(goalPlan({ target: 100_000, saved: 0 }, '2026-12-08', -5000).etaMonth).toBeUndefined()
  })

  it('gère la date dépassée, le dernier mois et l’objectif atteint', () => {
    expect(goalPlan({ target: 1000, saved: 0, deadline: '2026-12-01' }, '2026-12-08').deadlinePassed).toBe(true)
    expect(goalPlan({ target: 1000, saved: 0, deadline: '2026-12-18' }, '2026-12-08').perMonth).toBe(1000)
    const done = goalPlan({ target: 1000, saved: 1500 }, '2026-12-08')
    expect(done).toMatchObject({ done: true, remaining: 0, pct: 100 })
  })
})
