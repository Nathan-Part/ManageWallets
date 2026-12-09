import { addMonths, dateInMonth, monthOf } from './dates'

export interface RecurringSchedule {
  /** Jour du mois souhaité (1-31), ramené à la fin du mois si besoin. */
  day: number
  startDate: string
  /** Date de la dernière opération déjà générée. */
  lastDate?: string
  active: boolean
}

/** Dates des opérations à générer : après lastDate, à partir de startDate, jusqu'à today inclus. */
export function dueDates(rule: RecurringSchedule, today: string): string[] {
  if (!rule.active) return []
  const out: string[] = []
  const end = monthOf(today)
  for (let m = monthOf(rule.lastDate ?? rule.startDate); m <= end; m = addMonths(m, 1)) {
    const date = dateInMonth(m, rule.day)
    if (date < rule.startDate || date > today) continue
    if (rule.lastDate && date <= rule.lastDate) continue
    out.push(date)
  }
  return out
}

/**
 * Échéances récurrentes encore à venir dans le mois (après aujourd'hui, pas encore créées).
 * Sert à estimer le solde de fin de mois.
 */
export function upcomingInMonth<T extends RecurringSchedule>(rules: T[], today: string): { rule: T; date: string }[] {
  const month = monthOf(today)
  const end = dateInMonth(month, 31)
  const out: { rule: T; date: string }[] = []
  for (const rule of rules) {
    for (const date of dueDates(rule, end)) {
      if (date > today && monthOf(date) === month) out.push({ rule, date })
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date))
}
