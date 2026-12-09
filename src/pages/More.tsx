import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState, type ReactNode } from 'react'
import { IMPORT_LIMITS, countedExpensesThisMonth, db, excludeTransactions, exportBackup, importBackup, newId, type Category, type Recurring, type Transaction, type TxType } from '../db'
import { Sheet } from '../components/Sheet'
import { HistoryCard, VersionFooter } from '../components/History'
import { CurrencySwitch, PaceCard } from '../components/Insights'
import { useBudgetSettings, useCategories, useCurrency, useFx, useInCurrency } from '../hooks'
import { RATE_MAX, RATE_MIN, refreshRate, setManualRate } from '../lib/fx'
import { setBudgetSettings } from '../lib/budget'
import { todayISO } from '../lib/dates'
import { centsToInput, currencySymbol, formatMoney, parseAmount } from '../lib/money'

export function More({ onEditRule }: { onEditRule: (rule?: Recurring) => void }) {
  const rules = useLiveQuery(() => db.recurring.toArray(), []) ?? []
  const cats = useCategories()
  const [catEdit, setCatEdit] = useState<{ item?: Category; type: TxType } | null>(null)
  const [message, setMessage] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  async function doExport() {
    const blob = new Blob([JSON.stringify(await exportBackup(), null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `managewallets-${todayISO()}.json`
    a.click()
    // Révoquer tout de suite peut annuler le téléchargement sur certains navigateurs.
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  async function doImport(file: File) {
    if (file.size > IMPORT_LIMITS.bytes) return setMessage('Fichier trop volumineux pour une sauvegarde ManageWallets')
    if (!confirm('Importer cette sauvegarde ? Toutes les données actuelles seront remplacées.')) return
    try {
      await importBackup(JSON.parse(await file.text()))
      setMessage('Sauvegarde importée ✓')
    } catch (e) {
      setMessage(e instanceof SyntaxError ? 'Fichier de sauvegarde invalide' : e instanceof Error ? e.message : 'Import impossible')
    }
  }

  const activeRules = useInCurrency(rules.filter((r) => r.active))
  const monthly = (activeRules?.items ?? []).reduce((s, r) => s + (r.type === 'income' ? r.amount : -r.amount), 0)

  return (
    <>
      <h1 className="page-title">Plus</h1>

      <div className="section-head"><h2>Afficher en</h2></div>
      <CurrencySwitch />
      <p className="hint">
        Chaque opération s'affiche dans sa devise d'origine (100 € reste 100 €). Les totaux, eux, additionnent tes € et
        tes ₪ après conversion dans la devise choisie ici.
      </p>

      <FxSettings />

      <BudgetSettings />

      <div className="section-head">
        <h2>Opérations récurrentes</h2>
        <button className="link" onClick={() => onEditRule()}>+ Ajouter</button>
      </div>
      <AdjustBalance />
      {rules.length ? (
        <>
          <div className="card list">
            {rules.map((r) => {
              const c = cats.get(r.categoryId)
              return (
                <div className="row" key={r.id}>
                  <button className="row-btn" onClick={() => onEditRule(r)}>
                    <span className={`row-icon ${r.type}`} aria-hidden>{c?.icon ?? '❔'}</span>
                    <span className="row-main">
                      <span className="row-title">{r.note || c?.name || 'Sans catégorie'}</span>
                      <span className="row-sub">{r.active ? 'Mensuel' : 'En pause'} · le {r.day}</span>
                    </span>
                    <span className={`amount ${r.type}`}>{r.type === 'income' ? '+' : '−'}{formatMoney(r.amount, r.currency)}</span>
                  </button>
                  <label className="switch" title={r.active ? 'Mettre en pause' : 'Réactiver'}>
                    <input type="checkbox" checked={r.active} aria-label="Active"
                      onChange={(e) => {
                        // À la réactivation, on repart d'aujourd'hui : pas de rattrapage des mois en pause.
                        const patch = e.target.checked ? { active: true, lastDate: todayISO() } : { active: false }
                        void db.recurring.update(r.id, patch)
                      }} />
                    <span />
                  </label>
                </div>
              )
            })}
          </div>
          <p className="hint">Solde récurrent : {monthly < 0 ? '−' : '+'}{formatMoney(Math.abs(monthly))} / mois</p>
        </>
      ) : (
        <p className="hint">Salaire, loyer, abonnements… ajoutés automatiquement chaque mois.</p>
      )}

      {(['expense', 'income'] as const).map((type) => (
        <section key={type}>
          <div className="section-head">
            <h2>Catégories de {type === 'expense' ? 'dépenses' : 'revenus'}</h2>
            <button className="link" onClick={() => setCatEdit({ type })}>+ Ajouter</button>
          </div>
          <div className="chips">
            {[...cats.values()].filter((c) => c.type === type).map((c) => (
              <button key={c.id} className="chip" onClick={() => setCatEdit({ item: c, type })}>
                <span aria-hidden>{c.icon}</span> {c.name}
              </button>
            ))}
          </div>
        </section>
      ))}

      <div className="section-head"><h2>Rythme de dépense</h2></div>
      <PaceCard onSetup={() => document.getElementById('budget-settings')?.scrollIntoView({ behavior: 'smooth' })} />

      <div className="section-head"><h2>Historique</h2></div>
      <HistoryCard />

      <div className="section-head"><h2>Sauvegarde</h2></div>
      <div className="card pad">
        <p className="hint no-margin">
          Tes données restent uniquement sur cet appareil. Exporte régulièrement une sauvegarde pour ne rien perdre
          (changement de téléphone, nettoyage du navigateur…).
        </p>
        <div className="actions">
          <button className="btn" onClick={() => void doExport()}>Exporter</button>
          <button className="btn" onClick={() => fileRef.current?.click()}>Importer</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void doImport(f) }} />
        </div>
        {message && <p className="hint no-margin" role="status">{message}</p>}
      </div>

      <VersionFooter />

      {catEdit && <CategorySheet {...catEdit} onClose={() => setCatEdit(null)} />}
    </>
  )
}

/**
 * « Ajuster mon solde » : choisir les dépenses du mois déjà payées avant de commencer à utiliser l'appli
 * (abonnements, loyer…), pour ne plus les compter et que le solde corresponde au compte réel.
 */
function AdjustBalance() {
  const list = useLiveQuery(() => countedExpensesThisMonth(), [])
  const [open, setOpen] = useState(false)
  const [done, setDone] = useState(0)
  if (!list?.length && !done) return null
  return (
    <>
      <button className="card adjust-card" onClick={() => { setOpen(true); setDone(0) }}>
        <span className="adjust-ico" aria-hidden>⚖️</span>
        <span className="adjust-text">
          <b>Ton solde ne correspond pas à ton compte ?</b>
          <span>{done
            ? `✓ ${done} opération${done > 1 ? 's' : ''} retirée${done > 1 ? 's' : ''} du solde.`
            : 'Retire les dépenses déjà payées avant de commencer (abonnements, loyer…).'}</span>
        </span>
        <span className="chevron" aria-hidden>›</span>
      </button>
      {open && list && <AdjustSheet list={list} onClose={(n) => { setOpen(false); if (n) setDone(n) }} />}
    </>
  )
}

function AdjustSheet({ list, onClose }: { list: Transaction[]; onClose: (excluded: number) => void }) {
  const cats = useCategories()
  // Récurrences précochées : ce sont en général les abonnements déjà prélevés.
  const [picked, setPicked] = useState(() => new Set(list.filter((t) => t.recurringId).map((t) => t.id)))
  const sorted = [...list].sort((a, b) => Number(!!b.recurringId) - Number(!!a.recurringId) || a.date.localeCompare(b.date))
  const chosen = useInCurrency(list.filter((t) => picked.has(t.id)))
  const total = chosen?.items.reduce((s, t) => s + t.amount, 0) ?? 0
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n })

  async function confirmPick() {
    await excludeTransactions([...picked])
    onClose(picked.size)
  }

  return (
    <Sheet title="Ajuster mon solde" onClose={() => onClose(0)}>
      <div className="form">
        <p className="hint no-margin">
          Coche les dépenses de ce mois que ton compte avait <b>déjà payées</b> avant que tu les ajoutes. Elles restent dans
          l'historique mais ne seront plus comptées dans ton solde.
        </p>
        <div className="card list adjust-list">
          {sorted.map((t) => {
            const c = cats.get(t.categoryId)
            return (
              <label className="row adjust-row" key={t.id}>
                <input type="checkbox" checked={picked.has(t.id)} onChange={() => toggle(t.id)} />
                <span className="row-main">
                  <span className="row-title">{t.note || c?.name || 'Sans catégorie'}</span>
                  <span className="row-sub">{c?.icon} {t.date.split('-').reverse().slice(0, 2).join('/')}{t.recurringId ? ' · 🔁 récurrent' : ''}</span>
                </span>
                <span className="amount expense">−{formatMoney(t.amount, t.currency)}</span>
              </label>
            )
          })}
        </div>
        <div className="actions">
          <button type="button" className="btn primary" disabled={!picked.size} onClick={() => void confirmPick()}>
            {picked.size ? `Ne pas compter (${picked.size}) · +${formatMoney(total)}` : 'Coche les dépenses déjà payées'}
          </button>
        </div>
      </div>
    </Sheet>
  )
}

const rateFmt = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 4 })
const shortDate = (d: string) => d.split('-').reverse().join('/')

/** Taux de change € ↔ ₪ : automatique (taux BCE) ou saisi à la main. */
function FxSettings() {
  const fx = useFx()
  const rate = fx.manual ?? fx.auto
  const [value, setValue] = useState(fx.manual ? String(fx.manual).replace('.', ',') : '')
  const [status, setStatus] = useState<ReactNode>('')
  const [loading, setLoading] = useState(false)
  const [custom, setCustom] = useState(false)

  async function refresh() {
    setLoading(true)
    const ok = await refreshRate(true)
    setLoading(false)
    if (!ok) {
      return setStatus(<span className="error">
        Impossible de récupérer le taux officiel (hors ligne ?){fx.manual ? ' : ton taux personnalisé est conservé.' : '.'}
      </span>)
    }
    // Le taux officiel remplace le taux saisi à la main.
    setManualRate(undefined)
    setValue('')
    setStatus('Taux officiel appliqué ✓')
  }

  function save() {
    const v = value.trim().replace(',', '.')
    if (!v) { setManualRate(undefined); setCustom(false); return setStatus('Taux officiel utilisé ✓') }
    const n = Number(v)
    if (!/^\d+(\.\d{1,4})?$/.test(v) || n < RATE_MIN || n > RATE_MAX) {
      return setStatus(<span className="error">Taux invalide (ex. 3,85 — entre {RATE_MIN} et {RATE_MAX})</span>)
    }
    setManualRate(n)
    setCustom(false)
    setStatus('Taux personnalisé enregistré ✓')
  }

  return (
    <>
      <div className="section-head"><h2>Taux de change</h2></div>
      <div className="card pad fx-card">
        <div className="fx-top">
          <div className="fx-main">
            <span className="fx-pill">{rate ? <>1 € = <b>{rateFmt.format(rate)} ₪</b></> : 'Aucun taux connu'}</span>
            <span className="fx-meta">
              {fx.manual ? 'Taux personnalisé' : fx.auto ? `BCE · ${shortDate(fx.autoDate ?? '')}` : 'Téléchargé dès que tu es connecté'}
            </span>
          </div>
          <button className={`icon-btn fx-refresh ${loading ? 'spin' : ''}`} disabled={loading} onClick={() => void refresh()}
            aria-label="Mettre à jour le taux officiel" title="Mettre à jour le taux officiel">↻</button>
        </div>

        {rate && <FxConverter rate={rate} />}

        {custom ? (
          <form className="fx-custom" onSubmit={(e) => { e.preventDefault(); save() }}>
            <label className="fx-io">
              <span className="fx-io-pre">1 € =</span>
              <input inputMode="decimal" autoFocus aria-label="Taux personnalisé (₪ pour 1 €)" placeholder={fx.auto ? rateFmt.format(fx.auto) : '3,85'}
                value={value} onChange={(e) => { setValue(e.target.value); setStatus('') }} />
              <span className="fx-io-cur">₪</span>
            </label>
            <button type="submit" className="btn primary small-btn">OK</button>
            <button type="button" className="btn small-btn" onClick={() => { setCustom(false); setStatus('') }}>Annuler</button>
          </form>
        ) : (
          <button className="link no-pad fx-toggle" onClick={() => { setCustom(true); setStatus('') }}>
            {fx.manual ? 'Modifier le taux personnalisé' : 'Utiliser un taux personnalisé'}
          </button>
        )}
        {status && <p className="hint no-margin" role="status">{status}</p>}
        <p className="fx-privacy">Seul le taux est téléchargé : aucune de tes données ne quitte l'appareil.</p>
      </div>
    </>
  )
}

const fxInput = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2, useGrouping: false })

/** Petit convertisseur € ⇄ ₪ : taper dans un champ calcule l'autre. */
function FxConverter({ rate }: { rate: number }) {
  const [from, setFrom] = useState<'EUR' | 'ILS'>('EUR')
  const [text, setText] = useState('100')
  const n = Number(text.trim().replace(/\s/g, '').replace(',', '.'))
  const valid = text.trim() !== '' && Number.isFinite(n) && n >= 0
  const other = valid ? fxInput.format(from === 'EUR' ? n * rate : n / rate) : ''
  const eur = from === 'EUR' ? text : other
  const ils = from === 'ILS' ? text : other
  const field = (cur: 'EUR' | 'ILS', v: string) => (
    <label className={`fx-io ${from === cur ? 'typing' : ''}`}>
      <input inputMode="decimal" aria-label={cur === 'EUR' ? 'Montant en euros' : 'Montant en shekels'} placeholder="0"
        value={v} onChange={(e) => { setFrom(cur); setText(e.target.value) }} onFocus={(e) => e.target.select()} />
      <span className="fx-io-cur">{cur === 'EUR' ? '€' : '₪'}</span>
    </label>
  )
  return (
    <div className="fx-conv" aria-label="Convertisseur">
      {field('EUR', eur)}
      <span className="fx-swap" aria-hidden>⇄</span>
      {field('ILS', ils)}
    </div>
  )
}

/** Budget par période et jour de réinitialisation (pour l'alerte de l'accueil). */
function BudgetSettings() {
  const currency = useCurrency()
  const { resetDay, amounts } = useBudgetSettings()
  const saved = amounts[currency]
  const [value, setValue] = useState(saved ? centsToInput(saved) : '')
  const [status, setStatus] = useState<ReactNode>('')

  function save() {
    const v = value.trim()
    const cents = v ? parseAmount(v) : undefined
    if (cents === null) return setStatus(<span className="error">Montant invalide (ex. 2500)</span>)
    const next = { ...amounts }
    if (cents) next[currency] = cents
    else delete next[currency]
    setBudgetSettings({ amounts: next })
    setStatus(cents ? 'Budget enregistré ✓' : 'Budget retiré : tes revenus serviront de budget ✓')
  }

  return (
    <>
      <div className="section-head" id="budget-settings"><h2>Budget & alerte</h2></div>
      <div className="card pad">
        <p className="hint no-margin">
          Comme une jauge qui se recharge à date fixe : la carte « Rythme de dépense » ci-dessous te prévient si, à ton rythme actuel, tu vas tout
          dépenser avant que ton budget reparte à zéro. Laisse vide pour utiliser tes revenus de la période comme budget.
        </p>
        <form className="field-row" onSubmit={(e) => { e.preventDefault(); save() }}>
          <label className="field grow">
            <span>Budget de dépenses par période ({currencySymbol()})</span>
            <input inputMode="decimal" placeholder="Ex. 2500" value={value}
              onChange={(e) => { setValue(e.target.value); setStatus('') }} />
          </label>
          <button type="submit" className="btn primary self-end">OK</button>
        </form>
        <label className="field">
          <span>Ton budget repart à zéro le</span>
          <select value={resetDay} onChange={(e) => setBudgetSettings({ resetDay: Number(e.target.value) })}>
            {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
              <option key={d} value={d}>{d === 1 ? '1er' : d} de chaque mois{d === 1 ? ' (début du mois)' : ''}</option>
            ))}
          </select>
        </label>
        {status && <p className="hint no-margin" role="status">{status}</p>}
      </div>
    </>
  )
}

function CategorySheet({ item, type, onClose }: { item?: Category; type: TxType; onClose: () => void }) {
  const [name, setName] = useState(item?.name ?? '')
  const [icon, setIcon] = useState(item?.icon ?? '🏷️')
  const [error, setError] = useState('')

  async function save() {
    const n = name.trim()
    if (!n) return setError('Donne un nom à la catégorie')
    const i = icon.trim() || '🏷️'
    if (item) await db.categories.update(item.id, { name: n, icon: i })
    else await db.categories.add({ id: newId(), name: n, icon: i, type })
    onClose()
  }

  async function remove() {
    if (!item) return
    const used = (await db.transactions.where('categoryId').equals(item.id).count())
      + (await db.recurring.filter((r) => r.categoryId === item.id).count())
    if (used) return setError(`Impossible : catégorie utilisée par ${used} opération(s). Change-les d'abord de catégorie.`)
    if ((await db.categories.where('type').equals(type).count()) <= 1) return setError('Garde au moins une catégorie.')
    await db.categories.delete(item.id)
    onClose()
  }

  return (
    <Sheet title={item ? 'Modifier la catégorie' : 'Nouvelle catégorie'} onClose={onClose}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <div className="field-row">
          <label className="field icon-field">
            <span>Icône</span>
            <input value={icon} maxLength={4} onChange={(e) => setIcon(e.target.value)} />
          </label>
          <label className="field grow">
            <span>Nom</span>
            <input value={name} maxLength={30} autoFocus={!item} onChange={(e) => { setName(e.target.value); setError('') }} />
          </label>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          {item && <button type="button" className="btn danger" onClick={() => void remove()}>Supprimer</button>}
          <button type="submit" className="btn primary">Enregistrer</button>
        </div>
      </form>
    </Sheet>
  )
}
