import type { Transaction } from '../db'
import { MonthSwitcher } from '../components/MonthSwitcher'
import { TransactionList } from '../components/TransactionList'
import { DebtsCard } from '../components/Debts'
import { CurrencySwitch, SkippedNotice } from '../components/Insights'
import { totals, useCategories, useInCurrency, useMonthTransactions } from '../hooks'
import { otherCurrency } from '../lib/fx'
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
  if (!txs || !conv) return null
  const { income, expense, balance } = totals(conv.items)
  // Part saisie dans l'autre devise, gardée telle quelle (ex. « dont 100,00 € » en vue shekel).
  const other = otherCurrency(conv.currency)
  const otherTxs = txs.filter((t) => t.currency === other && !t.excluded)
  const part = totals(otherTxs)
  const hasPart = otherTxs.length > 0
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
