import type { Transaction } from '../db'
import { MonthSwitcher } from '../components/MonthSwitcher'
import { TransactionList } from '../components/TransactionList'
import { DebtsCard } from '../components/Debts'
import { CurrencySwitch, SkippedNotice } from '../components/Insights'
import { totals, useCategories, useInCurrency, useMonthTransactions, useRate, useRules } from '../hooks'
import { convert, otherCurrency } from '../lib/fx'
import { monthOf, todayISO } from '../lib/dates'
import { upcomingInMonth } from '../lib/recurring'
import { formatMoney, formatSigned } from '../lib/money'

export function Home({ month, setMonth, onEdit, onSeeAll, onAdd }: {
  month: string
  setMonth: (m: string) => void
  onEdit: (tx: Transaction) => void
  onSeeAll: () => void
  onAdd: () => void
}) {
  const txs = useMonthTransactions(month)
  // Les totaux comptent toutes les opérations, converties dans la devise affichée.
  const conv = useInCurrency(txs)
  const cats = useCategories()
  const rules = useRules()
  const rate = useRate()
  if (!txs || !conv) return null
  const { income, expense, balance } = totals(conv.items)
  // Part saisie dans l'autre devise, gardée telle quelle (ex. « dont 100,00 € » en vue shekel).
  const other = otherCurrency(conv.currency)
  const otherTxs = txs.filter((t) => t.currency === other && !t.excluded)
  const part = totals(otherTxs)
  const hasPart = otherTxs.length > 0

  // Mois en cours : solde prévu en fin de mois, en tenant compte des récurrences encore à venir.
  const today = todayISO()
  let forecast: { end: number; out: number; in: number; count: number; next?: string } | null = null
  if (month === monthOf(today) && rules) {
    const upcoming = upcomingInMonth(rules, today)
    let out = 0
    let inc = 0
    let count = 0
    for (const { rule } of upcoming) {
      const v = convert(rule.amount, rule.currency, conv.currency, rate)
      if (v == null) continue
      count++
      if (rule.type === 'income') inc += v
      else out += v
    }
    if (count) forecast = { end: balance + inc - out, out, in: inc, count, next: upcoming[0]?.date }
  }
  return (
    <>
      <header className="brand">
        <img src="./icon.svg" alt="" width="32" height="32" />
        <span>ManageWallets</span>
      </header>
      <CurrencySwitch />
      <MonthSwitcher month={month} onChange={setMonth} />
      <section className="hero">
        <span className="hero-label">Solde du mois</span>
        <span className="hero-value">{balance < 0 ? '−' : ''}{formatMoney(Math.abs(balance))}</span>
        {hasPart && <span className="hero-part">dont {formatSigned(part.balance, false, other)}</span>}
        {forecast && (
          <span className="hero-forecast" title="Solde actuel + revenus récurrents à venir − prélèvements récurrents à venir ce mois-ci">
            Prévu fin de mois : <b>{forecast.end < 0 ? '−' : ''}{formatMoney(Math.abs(forecast.end))}</b>
            <span className="hero-forecast-sub">
              {forecast.count} échéance{forecast.count > 1 ? 's' : ''} à venir
              {forecast.out > 0 && ` · −${formatMoney(forecast.out)}`}
              {forecast.in > 0 && ` · +${formatMoney(forecast.in)}`}
            </span>
          </span>
        )}
        <div className="hero-split">
          <div className="hero-stat">
            <span className="stat-ico in" aria-hidden>↓</span>
            <div><span className="hero-label">Revenus</span><b>{formatMoney(income)}</b>{part.income > 0 && <span className="hero-part small">dont {formatMoney(part.income, other)}</span>}</div>
          </div>
          <div className="hero-stat">
            <span className="stat-ico out" aria-hidden>↑</span>
            <div><span className="hero-label">Dépenses</span><b>{formatMoney(expense)}</b>{part.expense > 0 && <span className="hero-part small">dont {formatMoney(part.expense, other)}</span>}</div>
          </div>
        </div>
        {income > 0 && (
          <div className="bar-track" title="Part des revenus dépensée">
            <div className={`bar-fill ${expense > income ? 'over' : ''}`} style={{ width: `${Math.min(100, (expense / income) * 100)}%` }} />
          </div>
        )}
        {income > 0 && (
          <span className="hero-hint">
            {expense > income
              ? `Tu as dépensé ${formatMoney(expense - income)} de plus que tes revenus`
              : `${Math.round((expense / income) * 100)} % de tes revenus dépensés`}
          </span>
        )}
      </section>
      <SkippedNotice count={conv.skipped} />

      <DebtsCard onEdit={onEdit} />

      <div className="section-head">
        <h2>Opérations du mois{txs.length ? <span className="count"> {txs.length}</span> : null}</h2>
        {txs.length > 0 && <button className="link" onClick={onSeeAll}>Rechercher</button>}
      </div>
      {txs.length ? (
        <TransactionList txs={txs} cats={cats} onEdit={onEdit} boxed />
      ) : (
        <div className="card empty-card">
          <p>Aucune opération ce mois-ci.</p>
          <button className="btn primary" onClick={onAdd}>Ajouter une opération</button>
        </div>
      )}
    </>
  )
}
