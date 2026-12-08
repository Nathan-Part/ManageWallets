import type { Transaction } from '../db'
import { MonthSwitcher } from '../components/MonthSwitcher'
import { TransactionList } from '../components/TransactionList'
import { DebtsCard } from '../components/Debts'
import { GoalsStrip } from '../components/Goals'
import { CurrencySwitch, Equiv, SkippedNotice } from '../components/Insights'
import { totals, useCategories, useInCurrency, useMonthTransactions } from '../hooks'
import { otherCurrency } from '../lib/fx'
import { formatMoney, getCurrency } from '../lib/money'

export function Home({ month, setMonth, onEdit, onSeeAll, onAdd }: {
  month: string
  setMonth: (m: string) => void
  onEdit: (tx: Transaction) => void
  onSeeAll: () => void
  onAdd: () => void
}) {
  const txs = useMonthTransactions(month)
  const conv = useInCurrency(txs)
  // Totaux recalculés directement dans l'autre devise pour la petite ligne « ≈ ».
  const alt = useInCurrency(txs, otherCurrency(getCurrency()))
  const cats = useCategories()
  if (!txs || !conv || !alt) return null
  const { income, expense, balance } = totals(conv.items)
  const o = totals(alt.items)
  const recent = [...txs].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5)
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
        <Equiv cents={balance} exact={o.balance} signed className="hero-equiv" />
        <div className="hero-split">
          <div className="hero-stat">
            <span className="stat-ico in" aria-hidden>↓</span>
            <div><span className="hero-label">Revenus</span><b>{formatMoney(income)}</b><Equiv cents={income} exact={o.income} className="hero-equiv small" /></div>
          </div>
          <div className="hero-stat">
            <span className="stat-ico out" aria-hidden>↑</span>
            <div><span className="hero-label">Dépenses</span><b>{formatMoney(expense)}</b><Equiv cents={expense} exact={o.expense} className="hero-equiv small" /></div>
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

      <GoalsStrip />

      <DebtsCard onEdit={onEdit} />

      <div className="section-head">
        <h2>Dernières opérations</h2>
        {txs.length > 5 && <button className="link" onClick={onSeeAll}>Tout voir</button>}
      </div>
      {recent.length ? (
        <TransactionList txs={recent} cats={cats} onEdit={onEdit} grouped={false} />
      ) : (
        <div className="card empty-card">
          <p>Aucune opération ce mois-ci.</p>
          <button className="btn primary" onClick={onAdd}>Ajouter une opération</button>
        </div>
      )}
    </>
  )
}
