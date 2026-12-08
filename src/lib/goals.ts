import { daysBetween } from './budget'
import { addMonths, monthOf } from './dates'

export interface GoalLike {
  target: number
  saved: number
  deadline?: string
}

export interface GoalPlan {
  remaining: number
  /** Progression 0-100. */
  pct: number
  done: boolean
  /** Avec une date souhaitée : jours restants et effort nécessaire. */
  daysLeft?: number
  perMonth?: number
  perWeek?: number
  deadlinePassed: boolean
  /** Selon la marge mensuelle actuelle : nombre de mois et mois estimé (YYYY-MM). */
  etaMonths?: number
  etaMonth?: string
  /** Part de la marge mensuelle que représente l'effort mensuel requis (1 = toute la marge). */
  marginShare?: number
}

const DAYS_PER_MONTH = 30.44

/** Ce qu'il faut pour atteindre l'objectif : reste à mettre de côté, rythme nécessaire, date estimée. */
export function goalPlan(goal: GoalLike, today: string, monthlyMargin?: number): GoalPlan {
  const remaining = Math.max(0, goal.target - goal.saved)
  const pct = goal.target > 0 ? Math.min(100, (goal.saved / goal.target) * 100) : 0
  const done = remaining === 0
  const plan: GoalPlan = { remaining, pct, done, deadlinePassed: false }
  if (done) return plan

  if (goal.deadline) {
    const days = daysBetween(today, goal.deadline)
    if (days <= 0) plan.deadlinePassed = true
    else {
      plan.daysLeft = days
      const perDay = remaining / days
      plan.perWeek = Math.ceil(perDay * 7)
      // Moins d'un mois restant : tout le reste est à trouver ce mois-ci.
      plan.perMonth = Math.ceil(days < DAYS_PER_MONTH ? remaining : perDay * DAYS_PER_MONTH)
    }
  }

  if (monthlyMargin && monthlyMargin > 0) {
    plan.etaMonths = Math.ceil(remaining / monthlyMargin)
    plan.etaMonth = addMonths(monthOf(today), plan.etaMonths)
    if (plan.perMonth) plan.marginShare = plan.perMonth / monthlyMargin
  }
  return plan
}

