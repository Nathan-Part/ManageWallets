import { useLiveQuery } from 'dexie-react-hooks'
import { db, settleDebt, type Transaction } from '../db'
import { useInCurrency } from '../hooks'
import { formatMoney } from '../lib/money'
import { Equiv, SkippedNotice } from './Insights'

/** Remboursements en attente : qui te doit de l'argent, à qui tu en dois. */
export function DebtsCard({ onEdit }: { onEdit: (tx: Transaction) => void }) {
  const open = useLiveQuery(() => db.transactions.filter((t) => t.debt === 'open').toArray(), [])
  const conv = useInCurrency(open)
  if (!open?.length || !conv) return null

  const sorted = [...open].sort((a, b) => a.date.localeCompare(b.date))
  const owedToMe = sorted.filter((t) => t.type === 'expense')
  const iOwe = sorted.filter((t) => t.type === 'income')
  const sum = (type: Transaction['type']) => conv.items.filter((t) => t.type === type).reduce((s, t) => s + t.amount, 0)

  async function settle(t: Transaction) {
    const who = t.person ?? 'cette personne'
    const amount = formatMoney(t.amount, t.currency)
    const msg = t.type === 'expense'
      ? `${who} t'a rendu ${amount} ? Un revenu « Remboursé par ${who} » sera ajouté aujourd'hui.`
      : `Tu as rendu ${amount} à ${who} ? Une dépense « Remboursé à ${who} » sera ajoutée aujourd'hui.`
    if (confirm(msg)) await settleDebt(t)
  }

  const row = (t: Transaction) => (
    <div className="row debt-row" key={t.id}>
      <button className="row-btn" onClick={() => onEdit(t)} aria-label={`Modifier : ${t.person}`}>
        <span className={`row-icon ${t.type}`} aria-hidden>{t.type === 'expense' ? '🫴' : '🤲'}</span>
        <span className="row-main">
          <span className="row-title">{t.person}</span>
          <span className="row-sub">{t.note || (t.type === 'expense' ? 'te doit' : 'à rembourser')} · {t.date.split('-').reverse().slice(0, 2).join('/')}</span>
        </span>
        <span className={`amount ${t.type === 'expense' ? 'income' : 'expense'}`}>{formatMoney(t.amount, t.currency)}</span>
      </button>
      <button className="btn small" onClick={() => void settle(t)}>Remboursé ✓</button>
    </div>
  )

  return (
    <>
      <div className="section-head"><h2>Remboursements</h2></div>
      <div className="debt-totals">
        <div className="card tile"><span>On te doit</span><b className="amount income">{formatMoney(sum('expense'))}</b><Equiv cents={sum('expense')} /></div>
        <div className="card tile"><span>Tu dois</span><b className="amount expense">{formatMoney(sum('income'))}</b><Equiv cents={sum('income')} /></div>
      </div>
      {owedToMe.length > 0 && (<><h3 className="group-title">Ils te doivent</h3><div className="card list">{owedToMe.map(row)}</div></>)}
      {iOwe.length > 0 && (<><h3 className="group-title">Tu dois rembourser</h3><div className="card list">{iOwe.map(row)}</div></>)}
      <SkippedNotice count={conv.skipped} />
    </>
  )
}
