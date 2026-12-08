import { addMonths, monthLabel, monthOf, todayISO } from '../lib/dates'
import { computePace, computeProfitability, daysBetween } from '../lib/budget'
import { convert, otherCurrency } from '../lib/fx'
import { CURRENCIES, formatMoney, formatSigned, setCurrency } from '../lib/money'
import { useBudgetSettings, useCurrency, useInCurrency, useRate, useRules, useTransactionsBetween } from '../hooks'

const parse = (date: string) => {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d)
}
/** "mercredi 16 décembre" */
const longDay = (date: string) =>
  parse(date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/ 1 /, ' 1er ')
/** "demain", "dans 3 jours" */
function inDays(today: string, date: string) {
  const n = daysBetween(today, date)
  return n <= 0 ? "aujourd'hui" : n === 1 ? 'demain' : `dans ${n} jours`
}

/** Équivalent d'un montant (dans la devise affichée) dans l'autre devise : « ≈ 34,00 € ». */
export function Equiv({ cents, exact, className = 'equiv', signed = false }: {
  cents: number
  /** Montant déjà calculé dans l'autre devise (évite les écarts d'arrondi d'un aller-retour). */
  exact?: number
  className?: string
  signed?: boolean
}) {
  const currency = useCurrency()
  const rate = useRate()
  const other = otherCurrency(currency)
  const v = rate ? exact ?? convert(cents, currency, other, rate) : null
  if (v === null) return null
  return <span className={className}>≈ {signed ? formatSigned(v, false, other) : formatMoney(Math.abs(v), other)}</span>
}

/** Avertit quand des montants dans l'autre devise n'ont pas pu être convertis (aucun taux connu). */
export function SkippedNotice({ count }: { count: number }) {
  if (!count) return null
  return (
    <p className="fx-warning" role="status">
      ⚠️ {count} opération{count > 1 ? 's' : ''} dans l'autre devise non comptée{count > 1 ? 's' : ''} : taux de change
      indisponible. Connecte-toi à Internet ou saisis un taux dans Plus.
    </p>
  )
}

/** Devise d'affichage : les montants € et ₪ sont convertis puis additionnés dans cette devise. */
export function CurrencySwitch() {
  const currency = useCurrency()
  return (
    <div className="segmented small currency-switch" role="group" aria-label="Afficher en">
      {CURRENCIES.map((c) => (
        <button key={c.code} className={currency === c.code ? 'active' : ''} aria-pressed={currency === c.code}
          onClick={() => setCurrency(c.code)}>
          {c.symbol} {c.label}
        </button>
      ))}
    </div>
  )
}

/** Jauge de budget avec alerte de rythme : « à ce rythme, tu auras tout dépensé d'ici mercredi ». */
export function PaceCard({ onSetup }: { onSetup: () => void }) {
  const currency = useCurrency()
  const rate = useRate()
  const { resetDay, amounts } = useBudgetSettings()
  const today = todayISO()
  // Deux mois couvrent toujours la période en cours, quel que soit le jour de réinitialisation.
  const txs = useInCurrency(useTransactionsBetween(`${addMonths(monthOf(today), -1)}-01`, today))
  const rules = useInCurrency(useRules())
  if (!txs || !rules) return null
  // Budget fixé dans cette devise, sinon celui de l'autre devise converti.
  const other = otherCurrency(currency)
  const otherBudget = amounts[other]
  const budget = amounts[currency] ?? (otherBudget ? convert(otherBudget, other, currency, rate) ?? undefined : undefined)
  const p = computePace({ today, resetDay, budget, txs: txs.items, rules: rules.items })

  if (p.level === 'none') {
    return (
      <section className="card pace none">
        <div className="pace-head"><span className="pace-ico" aria-hidden>🎯</span><b>Alerte de budget</b></div>
        <p>Fixe un budget (ou ajoute ton salaire) pour être prévenu si tu dépenses trop vite.</p>
        <button className="link no-pad" onClick={onSetup}>Définir un budget ›</button>
      </section>
    )
  }

  const used = Math.min(100, (p.spent / p.budget) * 100)
  const time = Math.min(100, ((p.daysElapsed - 0.5) / (p.daysElapsed + p.daysLeft - 1)) * 100)
  const reset = `${longDay(p.end)} (${inDays(today, p.end)})`
  const icon = { ok: '✅', watch: '👀', danger: '⚠️', over: '🛑' }[p.level]
  const title = {
    ok: 'Tu es dans les clous',
    watch: 'Tu es un peu juste',
    danger: 'Attention, tu dépenses trop vite',
    over: 'Budget dépassé',
  }[p.level]

  let message: string
  if (p.level === 'danger') {
    message = `Si tu continues comme ça, tu n'auras plus de budget dès ${longDay(p.exhaustDate!)}, alors que ton nouveau budget ne commence que ${reset}.`
  } else if (p.level === 'over') {
    const over = p.fixed + p.variableSpent - p.budget
    message = p.spent > p.budget
      ? `Tu as déjà dépensé ${formatMoney(p.spent - p.budget)} de plus que ton budget. Il repart à zéro ${reset}.`
      : `Avec les charges fixes encore à venir, tu dépasseras ton budget de ${formatMoney(over)}. Il repart à zéro ${reset}.`
  } else if (p.level === 'watch') {
    message = `À ce rythme, tu auras utilisé ${Math.round((p.projected / p.budget) * 100)} % de ton budget quand il repartira à zéro, ${reset}.`
  } else {
    message = `À ce rythme, il te restera environ ${formatMoney(p.budget - p.projected)} quand ton budget repartira à zéro, ${reset}.`
  }

  return (
    <section className={`card pace ${p.level}`} role={p.level === 'danger' || p.level === 'over' ? 'alert' : undefined}>
      <div className="pace-head">
        <span className="pace-ico" aria-hidden>{icon}</span>
        <b>{title}</b>
        <span className="pace-pct">{Math.round((p.spent / p.budget) * 100)} %</span>
      </div>
      <div className="pace-track" title="Part du budget dépensée (le trait indique où tu devrais en être)">
        <div className="pace-fill" style={{ width: `${used}%` }} />
        <i className="pace-marker" style={{ left: `${time}%` }} />
      </div>
      <div className="pace-legend">
        <span>{formatMoney(p.spent)} dépensés <Equiv cents={p.spent} /></span>
        <span>sur {formatMoney(p.budget)}{p.budgetSource === 'income' ? ' (tes revenus)' : ''}</span>
      </div>
      <SkippedNotice count={txs.skipped} />
      <p>{message}</p>
      {p.level !== 'over' && (
        <p className="pace-tip">
          Pour tenir : <b>{formatMoney(p.perDay)} / jour</b> maximum pendant {p.daysLeft} jour{p.daysLeft > 1 ? 's' : ''}
          {p.fixed > 0 && <> · {formatMoney(p.fixed)} de charges fixes déjà réservées</>}
        </p>
      )}
    </section>
  )
}

/** Résumé : charges, dépenses moyennes et revenu minimum pour être rentable. */
export function ProfitCard() {
  const today = todayISO()
  const txs = useInCurrency(useTransactionsBetween(`${addMonths(monthOf(today), -3)}-01`, today))
  const rules = useInCurrency(useRules())
  if (!txs || !rules) return null
  const p = computeProfitability({ today, txs: txs.items, rules: rules.items })
  if (!p.need && !p.income) return null

  const period = p.estimated
    ? `estimation sur ${monthLabel(p.months[0]).toLowerCase()} (mois en cours)`
    : p.months.length === 1 ? `basé sur ${monthLabel(p.months[0]).toLowerCase()}` : `moyenne des ${p.months.length} derniers mois`
  const ok = p.margin >= 0

  return (
    <section className="card profit">
      <h2 className="card-title">Pour être rentable</h2>
      <p className="profit-need">
        Tu dois gagner au moins <b>{formatMoney(p.need)}</b> par mois <Equiv cents={p.need} />
      </p>
      <p className="hint no-margin">soit {formatMoney(Math.ceil(p.need / 4.33))} / semaine · {formatMoney(Math.ceil(p.need / 30))} / jour · {period}</p>
      <ul className="profit-rows">
        <li><span>🔁 Charges fixes (loyer, abonnements…)</span><b>{formatMoney(p.fixed)}</b></li>
        <li><span>🛒 Dépenses courantes moyennes</span><b>{formatMoney(p.variable)}</b></li>
        <li className="total"><span>Total à couvrir / mois</span><b>{formatMoney(p.need)}</b></li>
        <li><span>💼 Tes revenus / mois</span><b className="amount income">{formatMoney(p.income)}</b></li>
      </ul>
      <p className={`profit-verdict ${ok ? 'ok' : 'ko'}`}>
        {ok
          ? <>✅ Tu es rentable : tu mets de côté environ <b>{formatSigned(p.margin)}</b> par mois.</>
          : <>⚠️ Il te manque <b>{formatMoney(-p.margin)}</b> par mois : il faut gagner plus{-p.margin < p.variable
            ? <> ou réduire tes dépenses courantes de {Math.ceil((-p.margin / p.variable) * 100)} %</>
            : ' ou revoir tes charges fixes'}.</>}
      </p>
      <SkippedNotice count={txs.skipped} />
    </section>
  )
}
