import type { Category, Transaction } from '../db'
import { dayLabel } from '../lib/dates'
import { convert } from '../lib/fx'
import { formatMoney } from '../lib/money'
import { useCurrency, useRate } from '../hooks'

export function TxRow({ tx, cat, onClick }: { tx: Transaction; cat?: Category; onClick: () => void }) {
  const title = tx.note || tx.person || cat?.name || 'Sans catégorie'
  const view = useCurrency()
  const converted = tx.currency === view ? null : convert(tx.amount, tx.currency, view, useRate())
  return (
    <button className="row" onClick={onClick} aria-label={`Modifier : ${title}`}>
      <span className={`row-icon ${tx.type}`} aria-hidden>{cat?.icon ?? '❔'}</span>
      <span className="row-main">
        <span className="row-title">{title}</span>
        <span className="row-sub">
          {tx.debt === 'open'
            ? (tx.type === 'expense' ? `🫴 ${tx.note ? `${tx.person} ` : ''}te doit` : `🤲 tu dois${tx.note ? ` à ${tx.person}` : ''}`)
            : tx.debt === 'settled'
              ? `✓ remboursé${tx.note ? ` · ${tx.person}` : ''}`
              : <>{cat?.name ?? 'Sans catégorie'}{tx.recurringId && ' · 🔁 récurrent'}{tx.person && tx.note && ` · ${tx.person}`}</>}
        </span>
      </span>
      <span className="amount-col">
        <span className={`amount ${tx.type}`}>
          {tx.type === 'income' ? '+' : '−'}
          {formatMoney(tx.amount, tx.currency)}
        </span>
        {converted !== null && <span className="equiv">≈ {formatMoney(converted, view)}</span>}
      </span>
      <span className="chevron" aria-hidden>›</span>
    </button>
  )
}

export function TransactionList({
  txs, cats, onEdit, grouped = true,
}: {
  txs: Transaction[]
  cats: Map<string, Category>
  onEdit: (tx: Transaction) => void
  grouped?: boolean
}) {
  const sorted = [...txs].sort((a, b) => b.date.localeCompare(a.date))
  if (!grouped) {
    return (
      <div className="card list">
        {sorted.map((t) => <TxRow key={t.id} tx={t} cat={cats.get(t.categoryId)} onClick={() => onEdit(t)} />)}
      </div>
    )
  }
  const groups = new Map<string, Transaction[]>()
  for (const t of sorted) groups.set(t.date, [...(groups.get(t.date) ?? []), t])
  return (
    <>
      {[...groups].map(([date, items]) => (
        <section key={date}>
          <h3 className="group-title">{dayLabel(date)}</h3>
          <div className="card list">
            {items.map((t) => <TxRow key={t.id} tx={t} cat={cats.get(t.categoryId)} onClick={() => onEdit(t)} />)}
          </div>
        </section>
      ))}
    </>
  )
}
