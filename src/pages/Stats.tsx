import { useState } from 'react'
import type { TxType } from '../db'
import { CategoryBars, MonthlyBars, type MonthPoint } from '../components/Charts'
import { ProfitCard } from '../components/Insights'
import { MonthSwitcher } from '../components/MonthSwitcher'
import { totals, useCategories, useInCurrency, useTransactionsBetween } from '../hooks'
import { addMonths, monthOf } from '../lib/dates'
import { formatMoney } from '../lib/money'

const SPAN = 6

export function Stats({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const [type, setType] = useState<TxType>('expense')
  const cats = useCategories()
  const first = addMonths(month, -(SPAN - 1))
  const conv = useInCurrency(useTransactionsBetween(`${first}-01`, `${month}-31`))
  if (!conv) return null
  const txs = conv.items
  const points: MonthPoint[] = Array.from({ length: SPAN }, (_, i) => {
    const m = addMonths(first, i)
    const { income, expense } = totals(txs.filter((t) => monthOf(t.date) === m))
    return { month: m, income, expense }
  })
  const monthTxs = txs.filter((t) => monthOf(t.date) === month)
  const { income, expense, balance } = totals(monthTxs)
  const avg = Math.round(points.reduce((s, p) => s + p.expense, 0) / SPAN)
  return (
    <>
      <ProfitCard />
      <MonthSwitcher month={month} onChange={setMonth} />
      <div className="tiles">
        <div className="card tile"><span>Revenus</span><b className="amount income">{formatMoney(income)}</b></div>
        <div className="card tile"><span>Dépenses</span><b className="amount expense">{formatMoney(expense)}</b></div>
        <div className="card tile"><span>Épargné</span><b>{balance < 0 ? '−' : ''}{formatMoney(Math.abs(balance))}</b></div>
        <div className="card tile"><span>Dépenses moy. / mois</span><b>{formatMoney(avg)}</b></div>
      </div>

      <section className="card">
        <h2 className="card-title">Évolution sur {SPAN} mois</h2>
        <MonthlyBars data={points} selected={month} />
      </section>

      <section className="card">
        <div className="section-head in-card">
          <h2 className="card-title">Par catégorie</h2>
          <div className="segmented small">
            {(['expense', 'income'] as const).map((t) => (
              <button key={t} className={type === t ? 'active' : ''} aria-pressed={type === t} onClick={() => setType(t)}>
                {t === 'expense' ? 'Dépenses' : 'Revenus'}
              </button>
            ))}
          </div>
        </div>
        <CategoryBars txs={monthTxs.filter((t) => t.type === type)} cats={cats} type={type} />
      </section>
    </>
  )
}
