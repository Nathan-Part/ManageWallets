import { addMonths, monthLabel, monthOf, todayISO } from '../lib/dates'
import { computePace, computeProfitability, daysBetween } from '../lib/budget'
import { CURRENCIES, formatMoney, formatSigned, setCurrency } from '../lib/money'
import { useBudgetSettings, useCurrency, useRules, useTransactionsBetween } from '../hooks'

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

/** Sélecteur de portefeuille : € et ₪ sont deux comptes séparés, jamais additionnés. */
export function CurrencySwitch() {
  const currency = useCurrency()
  return (
    <div className="segmented small currency-switch" role="group" aria-label="Portefeuille">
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
  const { resetDay, amounts } = useBudgetSettings()
  const today = todayISO()
  // Deux mois couvrent toujours la période en cours, quel que soit le jour de réinitialisation.
  const txs = useTransactionsBetween(`${addMonths(monthOf(today), -1)}-01`, today, currency)
  const rules = useRules(currency)
  if (!txs || !rules) return null
  const p = computePace({ today, resetDay, budget: amounts[currency], txs, rules })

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
    message = `Si tu continues comme ça, tu auras épuisé ton budget d'ici ${longDay(p.exhaustDate!)}, alors que la réinitialisation est ${reset}.`
  } else if (p.level === 'over') {
    const over = p.fixed + p.variableSpent - p.budget
    message = p.spent > p.budget
      ? `Tu as déjà dépensé ${formatMoney(p.spent - p.budget)} de plus que ton budget. Réinitialisation ${reset}.`
      : `Avec les charges fixes encore à venir, tu dépasseras ton budget de ${formatMoney(over)}. Réinitialisation ${reset}.`
  } else if (p.level === 'watch') {
    message = `À ce rythme, tu finiras à ${Math.round((p.projected / p.budget) * 100)} % de ton budget. Réinitialisation ${reset}.`
  } else {
    message = `À ce rythme, il te restera environ ${formatMoney(p.budget - p.projected)} à la réinitialisation, ${reset}.`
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
        <span>{formatMoney(p.spent)} dépensés</span>
        <span>sur {formatMoney(p.budget)}{p.budgetSource === 'income' ? ' (tes revenus)' : ''}</span>
      </div>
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
  const currency = useCurrency()
  const today = todayISO()
  const txs = useTransactionsBetween(`${addMonths(monthOf(today), -3)}-01`, today, currency)
  const rules = useRules(currency)
  if (!txs || !rules) return null
  const p = computeProfitability({ today, txs, rules })
  if (!p.need && !p.income) return null

  const period = p.estimated
    ? `estimation sur ${monthLabel(p.months[0]).toLowerCase()} (mois en cours)`
    : p.months.length === 1 ? `basé sur ${monthLabel(p.months[0]).toLowerCase()}` : `moyenne des ${p.months.length} derniers mois`
  const ok = p.margin >= 0

  return (
    <section className="card profit">
      <h2 className="card-title">Pour être rentable</h2>
      <p className="profit-need">
        Tu dois gagner au moins <b>{formatMoney(p.need)}</b> par mois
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
    </section>
  )
}
