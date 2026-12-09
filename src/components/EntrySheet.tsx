import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { backfillRecurring, db, generateRecurring, isRefundCategory, isValidDate, newId, type Recurring, type Transaction, type TxType } from '../db'
import { todayISO } from '../lib/dates'
import { centsToInput, currencySymbol, getCurrency, parseAmount, type Currency } from '../lib/money'
import { Sheet } from './Sheet'

export type EntryTarget =
  | { kind: 'tx'; item?: Transaction }
  | { kind: 'rule'; item?: Recurring }

/** Formulaire unique pour créer / modifier une opération ou une règle récurrente. */
export function EntrySheet({ target, onClose }: { target: EntryTarget; onClose: () => void }) {
  const { kind, item } = target
  const isRule = kind === 'rule'
  const [type, setType] = useState<TxType>(item?.type ?? 'expense')
  const [amount, setAmount] = useState(item ? centsToInput(item.amount) : '')
  const [currency, setCurrency] = useState<Currency>(item?.currency ?? getCurrency())
  const [categoryId, setCategoryId] = useState(item?.categoryId ?? '')
  const [date, setDate] = useState(item ? ('date' in item ? item.date : item.startDate) : todayISO())
  const [note, setNote] = useState(item?.note ?? '')
  const [repeat, setRepeat] = useState(false)
  const tx = item && 'date' in item ? item : undefined
  // Remboursement : « avance » = la personne te doit (dépense) ou tu lui dois (revenu).
  const [advance, setAdvance] = useState(tx ? tx.debt !== undefined : true)
  const [person, setPerson] = useState(tx?.person ?? '')
  const [error, setError] = useState('')
  // Opération comptée dans le solde (décochée = gardée dans l'historique mais ignorée dans les totaux).
  const [counted, setCounted] = useState(!tx?.excluded)
  // Nouvelle récurrence dont la première échéance est passée : déjà payée, non comptée par défaut.
  // null = choix par défaut : coché pour une dépense, décoché pour un revenu.
  const [paidChoice, setPaidChoice] = useState<boolean | null>(null)
  // Création rapide d'une catégorie sans quitter le formulaire.
  const [newCat, setNewCat] = useState<{ name: string; icon: string } | null>(null)

  const categories = useLiveQuery(() => db.categories.where('type').equals(type).toArray(), [type]) ?? []
  const selected = categories.find((c) => c.id === categoryId)?.id ?? categories[0]?.id
  const refund = !isRule && !!selected && isRefundCategory(selected)
  const createsRule = !item && (isRule || (repeat && !(refund && advance)))
  // Première échéance aujourd'hui ou avant : peut-être déjà payée (ou reçue).
  const pastStart = isValidDate(date) && date <= todayISO()
  const alreadyPaid = paidChoice ?? type === 'expense'
  const isDebt = refund && advance

  async function save() {
    const cents = parseAmount(amount)
    if (!cents) return setError('Saisis un montant valide (ex. 12,50)')
    if (!selected) return setError('Choisis une catégorie')
    if (!isValidDate(date)) return setError('Choisis une date valide (entre 2000 et 2100)')
    const who = person.trim()
    if (isDebt && !who) return setError('Indique qui doit rembourser (ou qui tu dois rembourser)')
    const base = { type, amount: cents, currency, categoryId: selected, note: note.trim() }
    const day = Number(date.slice(8, 10))
    // undefined efface le champ à la modification (opération qui n'est plus un remboursement).
    const debtFields = {
      person: refund && who ? who : undefined,
      debt: isDebt ? (tx?.debt === 'settled' ? 'settled' as const : 'open' as const) : undefined,
    }

    const skipPast = createsRule && pastStart && alreadyPaid

    if (isRule) {
      if (item) {
        await db.recurring.update(item.id, { ...base, day, startDate: date })
        await generateRecurring()
      } else {
        const rule = { id: newId(), ...base, day, startDate: date, active: true }
        await db.recurring.add(rule)
        await backfillRecurring(rule, skipPast)
      }
    } else if (item) {
      await db.transactions.update(item.id, { ...base, ...debtFields, date, excluded: counted ? undefined : true })
    } else {
      const recurringId = repeat && !isDebt ? newId() : undefined
      const rule = recurringId ? { id: recurringId, ...base, day, startDate: date, lastDate: date, active: true } : null
      await db.transaction('rw', db.transactions, db.recurring, async () => {
        // lastDate = date : cette première opération est déjà créée ci-dessous.
        if (rule) await db.recurring.add(rule)
        await db.transactions.add({
          id: newId(), ...base, date, recurringId,
          ...(debtFields.person ? { person: debtFields.person } : {}), ...(debtFields.debt ? { debt: debtFields.debt } : {}),
          ...((rule ? skipPast : !counted) ? { excluded: true } : {}),
        })
      })
      if (rule) await backfillRecurring(rule, skipPast)
    }
    onClose()
  }

  async function addCategory() {
    if (!newCat) return
    const name = newCat.name.trim()
    if (!name) return setError('Donne un nom à la catégorie')
    if (categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) return setError('Cette catégorie existe déjà')
    const id = newId()
    await db.categories.add({ id, name, icon: newCat.icon.trim() || '🏷️', type })
    setCategoryId(id)
    setNewCat(null)
    setError('')
  }

  async function remove() {
    if (!item) return
    const msg = isRule
      ? 'Supprimer cette récurrence ? Les opérations déjà créées sont conservées.'
      : 'Supprimer cette opération ?'
    if (!confirm(msg)) return
    if (isRule) await db.recurring.delete(item.id)
    else await db.transactions.delete(item.id)
    onClose()
  }

  const title = isRule
    ? item ? 'Modifier la récurrence' : 'Nouvelle récurrence'
    : item ? "Modifier l'opération" : 'Nouvelle opération'

  return (
    <Sheet title={title} onClose={onClose}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <div className={`segmented typed ${type}`} role="tablist">
          {(['expense', 'income'] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={type === t}
              className={type === t ? 'active' : ''} onClick={() => setType(t)}>
              {t === 'expense' ? 'Dépense' : 'Revenu'}
            </button>
          ))}
        </div>

        <div className={`amount-field ${type}`}>
          <label className="amount-input">
            <span className="sr-only">Montant</span>
            <input inputMode="decimal" placeholder="0" autoFocus={!item} value={amount}
              onChange={(e) => { setAmount(e.target.value); setError('') }} />
          </label>
          {/* Un appui sur le symbole change la devise de cette opération. */}
          <button type="button" className="currency-toggle"
            aria-label={`Devise : ${currency === 'EUR' ? 'euro' : 'shekel'}. Appuyer pour passer en ${currency === 'EUR' ? 'shekel' : 'euro'}`}
            onClick={() => setCurrency(currency === 'EUR' ? 'ILS' : 'EUR')}>
            {currencySymbol(currency)}<small aria-hidden>⇄ {currencySymbol(currency === 'EUR' ? 'ILS' : 'EUR')}</small>
          </button>
        </div>

        <div className="chips">
          {categories.map((c) => (
            <button key={c.id} type="button" className={`chip ${selected === c.id ? 'active' : ''}`}
              aria-pressed={selected === c.id} onClick={() => setCategoryId(c.id)}>
              <span aria-hidden>{c.icon}</span> {c.name}
            </button>
          ))}
          {!newCat && (
            <button type="button" className="chip add-chip" onClick={() => { setNewCat({ name: '', icon: '🏷️' }); setError('') }}>
              + Nouvelle
            </button>
          )}
        </div>
        {newCat && (
          <div className="new-cat" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void addCategory() } }}>
            <input className="new-cat-icon" aria-label="Icône" maxLength={4} value={newCat.icon}
              onFocus={(e) => e.target.select()} onChange={(e) => setNewCat({ ...newCat, icon: e.target.value })} />
            <input className="new-cat-name" aria-label={`Nom de la catégorie de ${type === 'expense' ? 'dépense' : 'revenu'}`}
              placeholder={type === 'expense' ? 'Ex. Animaux' : 'Ex. Prime'} maxLength={30} autoFocus value={newCat.name}
              onChange={(e) => { setNewCat({ ...newCat, name: e.target.value }); setError('') }} />
            <button type="button" className="btn primary small-btn" onClick={() => void addCategory()}>Ajouter</button>
            <button type="button" className="icon-btn" aria-label="Annuler" onClick={() => { setNewCat(null); setError('') }}>✕</button>
          </div>
        )}

        {refund && (
          <div className="refund-box">
            <div className="segmented small" role="group" aria-label="Type de remboursement">
              <button type="button" className={advance ? 'active' : ''} aria-pressed={advance} onClick={() => setAdvance(true)}>
                {type === 'expense' ? "J'avance (on me doit)" : "On m'avance (je dois)"}
              </button>
              <button type="button" className={!advance ? 'active' : ''} aria-pressed={!advance} onClick={() => setAdvance(false)}>
                {type === 'expense' ? 'Je rembourse quelqu’un' : 'On me rembourse'}
              </button>
            </div>
            <label className="field">
              <span>{isDebt ? (type === 'expense' ? 'Qui doit te rembourser ?' : 'Qui dois-tu rembourser ?') : 'Personne (facultatif)'}</span>
              <input type="text" maxLength={40} placeholder="Ex. Yossi" value={person}
                onChange={(e) => { setPerson(e.target.value); setError('') }} />
            </label>
            {isDebt && (
              <p className="hint no-margin">
                {tx?.debt === 'settled'
                  ? '✓ Déjà remboursé.'
                  : type === 'expense'
                    ? 'Apparaîtra dans « Remboursements » sur l’accueil jusqu’à ce que tu le marques comme remboursé.'
                    : 'Apparaîtra dans « Remboursements » sur l’accueil jusqu’à ce que tu l’aies remboursé.'}
              </p>
            )}
          </div>
        )}

        <label className="field">
          <span>{isRule ? 'Première échéance (puis chaque mois ce jour-là)' : 'Date'}</span>
          <input type="date" min="2000-01-01" max="2100-12-31" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="field">
          <span>Note (facultatif)</span>
          <input type="text" maxLength={80} placeholder={isRule ? 'Ex. Loyer, Netflix…' : 'Ex. Boulangerie'}
            value={note} onChange={(e) => setNote(e.target.value)} />
        </label>

        {!isRule && !item && !isDebt && (
          <label className="check">
            <input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} />
            <span>Répéter chaque mois</span>
          </label>
        )}

        {createsRule && pastStart && (
          <label className="check paid-check">
            <input type="checkbox" checked={alreadyPaid} onChange={(e) => setPaidChoice(e.target.checked)} />
            <span>
              {type === 'expense' ? 'Déjà payé' : 'Déjà reçu'} : ne pas compter dans mon solde {date === todayISO() ? "l'échéance d'aujourd'hui" : "les échéances jusqu'à aujourd'hui"}
              <small>Elles restent dans l'historique. Les prochaines seront comptées normalement.</small>
            </span>
          </label>
        )}
        {!isRule && !createsRule && (
          <label className="check">
            <input type="checkbox" checked={counted} onChange={(e) => setCounted(e.target.checked)} />
            <span>Compter dans le solde</span>
          </label>
        )}

        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          {item && <button type="button" className="btn danger" onClick={() => void remove()}>Supprimer</button>}
          <button type="submit" className="btn primary">Enregistrer</button>
        </div>
      </form>
    </Sheet>
  )
}
