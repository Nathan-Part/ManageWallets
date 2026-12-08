import { useLiveQuery } from 'dexie-react-hooks'
import { useId, useState } from 'react'
import { db, newId, type Goal } from '../db'
import { useCurrency, useInCurrency, useRate, useRules, useTransactionsBetween } from '../hooks'
import { computeProfitability, daysBetween } from '../lib/budget'
import { addMonths, monthLabel, monthOf, todayISO } from '../lib/dates'
import { convert } from '../lib/fx'
import { goalPlan } from '../lib/goals'
import { centsToInput, currencySymbol, formatMoney, getCurrency, parseAmount, type Currency } from '../lib/money'
import { SkippedNotice } from './Insights'
import { Sheet } from './Sheet'

const ICONS = ['🎯', '📱', '💻', '🚗', '✈️', '🏠', '🎮', '⌚', '👟', '💍', '🎁', '🛋️']

const parse = (date: string) => {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d)
}
const shortDay = (date: string) => parse(date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/^1 /, '1er ')

/** Anneau de progression avec l'emoji au centre. */
function Ring({ pct, size, icon, done }: { pct: number; size: number; icon: string; done?: boolean }) {
  const id = useId()
  const stroke = size > 80 ? 10 : 6
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <span className={`ring ${done ? 'done' : ''}`} style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={done ? '#14b8a6' : 'var(--accent)'} />
            <stop offset="100%" stopColor={done ? '#0a7d68' : 'var(--accent-2)'} />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" className="ring-bg" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`url(#${id})`} strokeWidth={stroke}
          strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(pct, 1.5) / 100)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <span className="ring-icon" style={{ fontSize: size * 0.36 }}>{icon}</span>
    </span>
  )
}

/** Page « Objectifs » : résumé global puis grille des objectifs ; un appui ouvre le détail. */
export function GoalsPage() {
  const goals = useLiveQuery(() => db.goals.toArray(), [])
  const view = useCurrency()
  const rate = useRate()
  const [open, setOpen] = useState<{ goal?: Goal; edit?: boolean } | null>(null)
  if (!goals) return null
  const today = todayISO()
  const sorted = [...goals].sort((a, b) => Number(a.saved >= a.target) - Number(b.saved >= b.target) || a.createdAt.localeCompare(b.createdAt))
  // Totaux dans la devise affichée (objectifs en € et en ₪ convertis).
  let saved = 0, target = 0, skipped = 0
  for (const g of goals) {
    const t = convert(g.target, g.currency, view, rate)
    const s = convert(Math.min(g.saved, g.target), g.currency, view, rate)
    if (t === null || s === null) skipped++
    else { target += t; saved += s }
  }
  const pct = target ? (saved / target) * 100 : 0
  const doneCount = goals.filter((g) => g.saved >= g.target).length

  return (
    <>
      <div className="page-head">
        <h1 className="page-title">Objectifs</h1>
        {goals.length > 0 && <button className="btn primary small-btn" onClick={() => setOpen({ edit: true })}>+ Nouvel objectif</button>}
      </div>

      {goals.length ? (
        <>
          <section className="goals-summary">
            <Ring pct={pct} size={84} icon="🎯" done={doneCount === goals.length} />
            <div>
              <span className="hero-label">Mis de côté au total</span>
              <b className="goals-summary-value">{formatMoney(saved)}</b>
              <span className="goals-summary-sub">
                sur {formatMoney(target)} · {goals.length} objectif{goals.length > 1 ? 's' : ''}
                {doneCount > 0 && ` · ${doneCount} atteint${doneCount > 1 ? 's' : ''} 🎉`}
              </span>
            </div>
          </section>
          <SkippedNotice count={skipped} />

          <div className="goal-grid">
            {sorted.map((g) => {
              const p = goalPlan(g, today)
              return (
                <button key={g.id} className={`goal-card ${p.done ? 'done' : ''}`} onClick={() => setOpen({ goal: g })}
                  aria-label={`${g.name} : ${Math.round(p.pct)} %`}>
                  <Ring pct={p.pct} size={58} icon={g.icon} done={p.done} />
                  <span className="goal-name">{g.name}</span>
                  <span className="goal-sub">
                    {p.done ? '🎉 Atteint' : <>reste <b>{formatMoney(p.remaining, g.currency)}</b></>}
                  </span>
                  {g.deadline && !p.done && <span className="goal-sub">d'ici le {shortDay(g.deadline)}</span>}
                  <span className="goal-pct">{Math.round(p.pct)} %</span>
                </button>
              )
            })}
          </div>
        </>
      ) : (
        <section className="goals-empty">
          <span className="goals-empty-icon" aria-hidden>🎯</span>
          <h2>Un achat en tête ?</h2>
          <p>Ajoute ce que tu veux t'offrir : l'appli te dit combien mettre de côté chaque mois et quand tu pourras l'avoir.</p>
          <button className="btn primary" onClick={() => setOpen({ edit: true })}>Créer mon premier objectif</button>
        </section>
      )}
      {open && <GoalSheet goal={open.goal} startEditing={open.edit} onClose={() => setOpen(null)} />}
    </>
  )
}

function GoalSheet({ goal, startEditing, onClose }: { goal?: Goal; startEditing?: boolean; onClose: () => void }) {
  // Toujours la version à jour (après un ajout d'argent, une modification…).
  const live = useLiveQuery(() => (goal ? db.goals.get(goal.id) : undefined), [goal?.id]) ?? goal
  const [editing, setEditing] = useState(!!startEditing || !goal)
  if (editing) {
    // Modification depuis le détail : on y revient ensuite. Création : on ferme.
    const back = live ? () => setEditing(false) : onClose
    return (
      <Sheet title={live ? "Modifier l'objectif" : 'Nouvel objectif'} onClose={back}>
        <GoalForm goal={live} onDone={back} />
      </Sheet>
    )
  }
  if (!live) return null
  return (
    <Sheet title="Objectif" onClose={onClose}>
      <GoalDetail goal={live} onEdit={() => setEditing(true)} onDeleted={onClose} />
    </Sheet>
  )
}

function GoalDetail({ goal, onEdit, onDeleted }: { goal: Goal; onEdit: () => void; onDeleted: () => void }) {
  const today = todayISO()
  // Marge mensuelle (revenus - dépenses moyennes), ramenée dans la devise de l'objectif.
  const txs = useInCurrency(useTransactionsBetween(`${addMonths(monthOf(today), -3)}-01`, today), goal.currency)
  const rules = useInCurrency(useRules(), goal.currency)
  const [amount, setAmount] = useState('')
  const [error, setError] = useState('')
  if (!txs || !rules) return null
  const margin = computeProfitability({ today, txs: txs.items, rules: rules.items }).margin
  const p = goalPlan(goal, today, margin)

  async function move(sign: 1 | -1, value?: number) {
    const cents = value ?? parseAmount(amount)
    if (!cents) return setError('Saisis un montant valide (ex. 50)')
    const saved = Math.max(0, goal.saved + sign * cents)
    await db.goals.update(goal.id, { saved })
    setAmount('')
    setError('')
  }

  async function remove() {
    if (!confirm(`Supprimer l'objectif « ${goal.name} » ?`)) return
    await db.goals.delete(goal.id)
    onDeleted()
  }

  // Suggestions : l'effort mensuel (arrondi à l'unité supérieure), 50 et 100.
  const quick = [p.perMonth && Math.ceil(p.perMonth / 100) * 100, 5000, 10000].filter((v, i, a): v is number => !!v && v > 0 && a.indexOf(v) === i).slice(0, 3)

  return (
    <div className="goal-detail">
      <div className="goal-hero">
        <Ring pct={p.pct} size={132} icon={goal.icon} done={p.done} />
        <h3>{goal.name}</h3>
        <p className="goal-amounts">
          <b>{formatMoney(goal.saved, goal.currency)}</b> <span>sur {formatMoney(goal.target, goal.currency)}</span>
        </p>
      </div>

      {p.done ? (
        <p className="goal-callout ok">🎉 Objectif atteint ! Tu as tout ce qu'il faut pour te l'offrir.</p>
      ) : (
        <>
          <div className="goal-missing">
            <span>Il te manque</span>
            <b>{formatMoney(p.remaining, goal.currency)}</b>
          </div>

          <ul className="goal-plan">
            {goal.deadline && (p.deadlinePassed ? (
              <li><span aria-hidden>📅</span><span>La date prévue ({shortDay(goal.deadline)}) est passée. Choisis une nouvelle date dans « Modifier ».</span></li>
            ) : (
              <li>
                <span aria-hidden>📅</span>
                <span>
                  Pour l'avoir d'ici le <b>{shortDay(goal.deadline)}</b>, mets de côté <b>{formatMoney(p.perMonth!, goal.currency)} / mois</b>
                  {' '}(≈ {formatMoney(p.perWeek!, goal.currency)} / semaine).
                  {p.marginShare !== undefined && (p.marginShare <= 1
                    ? <> C'est {Math.max(1, Math.round(p.marginShare * 100))} % de ce que tu économises chaque mois.</>
                    : <> C'est plus que ce que tu économises en ce moment ({formatMoney(margin, goal.currency)} / mois) : il faudra réduire tes dépenses ou repousser la date.</>)}
                </span>
              </li>
            ))}
            <li>
              <span aria-hidden>⏳</span>
              {p.etaMonth ? (
                <span>
                  À ton rythme actuel (tu économises ~{formatMoney(margin, goal.currency)} / mois), tu pourras te l'offrir vers <b>{monthLabel(p.etaMonth).toLowerCase()}</b>
                  {' '}({p.etaMonths === 1 ? 'dans 1 mois' : `dans ${p.etaMonths} mois`}).
                </span>
              ) : (
                <span>Tu ne mets rien de côté en ce moment : réduis un peu tes dépenses pour avancer vers cet objectif.</span>
              )}
            </li>
            {!goal.deadline && (
              <li><span aria-hidden>💡</span><span>Ajoute une date dans « Modifier » pour savoir combien mettre de côté chaque mois.</span></li>
            )}
          </ul>
        </>
      )}

      <form className="goal-add" onSubmit={(e) => { e.preventDefault(); void move(1) }}>
        <div className="amount-field small income">
          <label className="amount-input">
            <span className="sr-only">Montant à mettre de côté</span>
            <input inputMode="decimal" placeholder="0" value={amount} onChange={(e) => { setAmount(e.target.value); setError('') }} />
          </label>
          <span className="goal-cur">{currencySymbol(goal.currency)}</span>
        </div>
        {quick.length > 0 && !p.done && (
          <div className="chips">
            {quick.map((v) => (
              <button key={v} type="button" className="chip" onClick={() => void move(1, v)}>+ {formatMoney(v, goal.currency)}</button>
            ))}
          </div>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          <button type="button" className="btn" onClick={() => void move(-1)} disabled={!goal.saved}>− Retirer</button>
          <button type="submit" className="btn primary">+ Mettre de côté</button>
        </div>
      </form>

      <div className="goal-footer">
        <button className="link no-pad" onClick={onEdit}>Modifier</button>
        <button className="link no-pad danger-link" onClick={() => void remove()}>Supprimer</button>
      </div>
    </div>
  )
}

function GoalForm({ goal, onDone }: { goal?: Goal; onDone: () => void }) {
  const [name, setName] = useState(goal?.name ?? '')
  const [icon, setIcon] = useState(goal?.icon ?? '🎯')
  const [target, setTarget] = useState(goal ? centsToInput(goal.target) : '')
  const [saved, setSaved] = useState(goal?.saved ? centsToInput(goal.saved) : '')
  const [currency, setCurrency] = useState<Currency>(goal?.currency ?? getCurrency())
  const [deadline, setDeadline] = useState(goal?.deadline ?? '')
  const [error, setError] = useState('')
  const today = todayISO()

  async function save() {
    const n = name.trim()
    if (!n) return setError('Donne un nom à ton objectif (ex. iPhone)')
    const t = parseAmount(target)
    if (!t) return setError('Indique le prix visé (ex. 1200)')
    const s = saved.trim() ? parseAmount(saved) : 0
    if (s === null) return setError('Montant déjà mis de côté invalide')
    if (deadline && daysBetween(today, deadline) < 0 && deadline !== goal?.deadline) return setError('Choisis une date à venir')
    const data = { name: n, icon: icon.trim() || '🎯', target: t, saved: s, currency }
    // undefined efface la date à la modification.
    if (goal) await db.goals.update(goal.id, { ...data, deadline: deadline || undefined })
    else await db.goals.add({ id: newId(), ...data, ...(deadline ? { deadline } : {}), createdAt: today })
    onDone()
  }

  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); void save() }}>
      <div className="chips icon-chips" role="group" aria-label="Icône">
        {ICONS.map((i) => (
          <button key={i} type="button" className={`chip ${icon === i ? 'active' : ''}`} aria-pressed={icon === i} onClick={() => setIcon(i)}>{i}</button>
        ))}
      </div>
      <label className="field">
        <span>Que veux-tu t'offrir ?</span>
        <input value={name} maxLength={40} placeholder="Ex. iPhone, voyage à Rome…" autoFocus={!goal}
          onChange={(e) => { setName(e.target.value); setError('') }} />
      </label>

      <span className="field-label">Prix visé</span>
      <div className="amount-field income">
        <label className="amount-input">
          <span className="sr-only">Prix visé</span>
          <input inputMode="decimal" placeholder="0" value={target} onChange={(e) => { setTarget(e.target.value); setError('') }} />
        </label>
        <button type="button" className="currency-toggle" aria-label="Changer de devise"
          onClick={() => setCurrency(currency === 'EUR' ? 'ILS' : 'EUR')}>
          {currencySymbol(currency)}<small aria-hidden>⇄ {currencySymbol(currency === 'EUR' ? 'ILS' : 'EUR')}</small>
        </button>
      </div>

      <div className="field-row">
        <label className="field grow">
          <span>Déjà de côté ({currencySymbol(currency)})</span>
          <input inputMode="decimal" placeholder="0" value={saved} onChange={(e) => { setSaved(e.target.value); setError('') }} />
        </label>
        <label className="field grow">
          <span>Pour quand ? (facultatif)</span>
          <input type="date" min={today} max="2100-12-31" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
        </label>
      </div>

      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button type="submit" className="btn primary">{goal ? 'Enregistrer' : "Créer l'objectif"}</button>
      </div>
    </form>
  )
}
