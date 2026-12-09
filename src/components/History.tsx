import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { db, restoreFromHistory, type HistoryEntry } from '../db'
import { useCategories } from '../hooks'
import { dayLabel } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { Sheet } from './Sheet'

const ACTION: Record<HistoryEntry['action'], { label: string; cls: string; mark: string }> = {
  add: { label: 'Ajout', cls: 'add', mark: '+' },
  edit: { label: 'Modification', cls: 'edit', mark: '✎' },
  delete: { label: 'Suppression', cls: 'delete', mark: '✕' },
  import: { label: 'Import', cls: 'edit', mark: '⇩' },
}

const ENTITY: Record<HistoryEntry['entity'], string> = {
  tx: 'Opération', rule: 'Récurrence', goal: 'Objectif', category: 'Catégorie', backup: 'Sauvegarde',
}

const time = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' })
const localDay = (at: string) => {
  const d = new Date(at.split('#')[0])
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Carte d'accès à l'historique (page Plus). */
export function HistoryCard() {
  const [open, setOpen] = useState(false)
  const count = useLiveQuery(() => db.history.count(), [])
  return (
    <>
      <button className="card adjust-card plain" onClick={() => setOpen(true)}>
        <span className="adjust-ico" aria-hidden>🕘</span>
        <span className="adjust-text">
          <b>Historique des modifications</b>
          {count ? `${count} changement${count > 1 ? 's' : ''} : ajouts, modifications, suppressions` : 'Aucun changement noté pour le moment'}
        </span>
        <span className="chevron" aria-hidden>›</span>
      </button>
      {open && <HistorySheet onClose={() => setOpen(false)} />}
    </>
  )
}

type Filter = 'all' | 'add' | 'edit' | 'delete'
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'Tout' }, { key: 'add', label: 'Ajouts' }, { key: 'edit', label: 'Modifs' }, { key: 'delete', label: 'Suppressions' },
]

function HistorySheet({ onClose }: { onClose: () => void }) {
  const [filter, setFilter] = useState<Filter>('all')
  const [limit, setLimit] = useState(100)
  const [error, setError] = useState('')
  const cats = useCategories()
  const list = useLiveQuery(() => db.history.orderBy('at').reverse().toArray(), [])
  if (!list) return null
  const shown = list.filter((e) => filter === 'all' || e.action === filter || (filter === 'edit' && e.action === 'import'))
  const page = shown.slice(0, limit)

  // Regroupe par jour.
  const days: { day: string; items: HistoryEntry[] }[] = []
  for (const e of page) {
    const day = localDay(e.at)
    if (days[days.length - 1]?.day !== day) days.push({ day, items: [] })
    days[days.length - 1].items.push(e)
  }

  async function restore(e: HistoryEntry) {
    setError('')
    try { await restoreFromHistory(e) } catch { setError('Restauration impossible : un élément avec le même identifiant existe déjà ?') }
  }

  return (
    <Sheet title="Historique" onClose={onClose}>
      <div className="segmented">
        {FILTERS.map((f) => (
          <button key={f.key} className={filter === f.key ? 'active' : ''} aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}>{f.label}</button>
        ))}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {!page.length && <p className="hint">Rien à afficher pour le moment.</p>}
      {days.map(({ day, items }) => (
        <div key={day} className="hist-day">
          <h3 className="hist-day-title">{dayLabel(day)}</h3>
          <div className="card list">
            {items.map((e) => {
              const a = ACTION[e.action]
              const cat = e.categoryId ? cats.get(e.categoryId) : undefined
              const icon = e.icon ?? cat?.icon ?? (e.entity === 'backup' ? '💾' : '❔')
              const title = e.label || cat?.name || ENTITY[e.entity]
              const sub = [
                e.auto ? 'Ajout automatique' : a.label,
                e.entity !== 'tx' && ENTITY[e.entity].toLowerCase(),
                e.detail,
                time.format(new Date(e.at.split('#')[0])),
              ].filter(Boolean).join(' · ')
              return (
                <div className={`row hist-row ${e.action === 'delete' ? 'deleted' : ''}`} key={e.id}>
                  <span className="row-icon hist-icon" aria-hidden>
                    {icon}<span className={`hist-mark ${a.cls}`}>{a.mark}</span>
                  </span>
                  <span className="row-main">
                    <span className="row-title">{title}</span>
                    <span className="row-sub">{sub}</span>
                  </span>
                  <span className="hist-side">
                    {e.amount != null && e.entity !== 'category' && (
                      <span className={`amount ${e.type ?? ''}`}>{e.type === 'expense' ? '−' : e.type === 'income' ? '+' : ''}{formatMoney(e.amount, e.currency)}</span>
                    )}
                    {e.action === 'delete' && e.snapshot != null && (
                      e.restored
                        ? <span className="hist-restored">Restauré ✓</span>
                        : <button className="link no-pad" onClick={() => void restore(e)}>Restaurer</button>
                    )}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      ))}
      {shown.length > limit && (
        <button className="btn hist-more" onClick={() => setLimit((l) => l + 100)}>Afficher plus</button>
      )}
      <p className="hint">Les {1000} derniers changements sont gardés, uniquement sur cet appareil.</p>
    </Sheet>
  )
}

/** Numéro de version en bas de la page Plus ; un appui affiche les dernières mises à jour. */
export function VersionFooter() {
  const [open, setOpen] = useState(false)
  const log = __CHANGELOG__
  return (
    <>
      <button className="version-footer" onClick={() => setOpen(true)}>
        ManageWallets v{__APP_VERSION__}{log[0] ? ` · ${shortDate(log[0].date)}` : ''}
        <span className="version-link">Nouveautés</span>
      </button>
      {open && (
        <Sheet title="Mises à jour" onClose={() => setOpen(false)}>
          <p className="hint no-margin">Chaque mise à jour de l'app crée une nouvelle version.</p>
          <ol className="changelog">
            {log.map((c, i) => (
              <li key={c.version} className={i === 0 ? 'current' : ''}>
                <span className="cl-version">v{c.version}{i === 0 && <span className="cl-badge">Actuelle</span>}</span>
                <span className="cl-subject">{c.subject}</span>
                <span className="cl-date">{shortDate(c.date)}</span>
              </li>
            ))}
          </ol>
          {!log.length && <p className="hint">Aucune information de version disponible.</p>}
        </Sheet>
      )}
    </>
  )
}

const dateFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
function shortDate(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  return y ? dateFmt.format(new Date(y, m - 1, d)) : iso
}
