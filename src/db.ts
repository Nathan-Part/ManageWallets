import Dexie, { type Table } from 'dexie'
import { toISO, todayISO } from './lib/dates'
import { getCurrency, isCurrency, setCurrency, type Currency } from './lib/money'
import { dueDates } from './lib/recurring'

export type TxType = 'expense' | 'income'

export interface Category {
  id: string
  name: string
  icon: string
  type: TxType
}

export interface Transaction {
  id: string
  type: TxType
  /** Montant en centimes, toujours positif. */
  amount: number
  /** Devise de l'opération : les montants en € et en ₪ restent séparés. */
  currency: Currency
  categoryId: string
  date: string
  note: string
  recurringId?: string
  /** Personne concernée par un remboursement. */
  person?: string
  /**
   * Remboursement en attente ('open') ou réglé ('settled').
   * Dépense = tu as avancé de l'argent, la personne te doit ; revenu = on t'a avancé, tu dois rembourser.
   */
  debt?: DebtStatus
  /** Non compté dans le solde ni les totaux (ex. abonnement déjà payé avant de commencer à utiliser l'appli). */
  excluded?: boolean
}

export type DebtStatus = 'open' | 'settled'
/** Catégories « Remboursement » (une de dépense, une de revenu). */
export const REFUND_CATEGORY: Record<TxType, string> = { expense: 'c-remb-d', income: 'c-remb' }
export const isRefundCategory = (id: string) => id === REFUND_CATEGORY.expense || id === REFUND_CATEGORY.income

export interface Recurring {
  id: string
  type: TxType
  amount: number
  currency: Currency
  categoryId: string
  note: string
  day: number
  startDate: string
  lastDate?: string
  active: boolean
}

/** Objectif d'épargne (achat à financer). L'argent mis de côté n'est pas une opération. */
export interface Goal {
  id: string
  name: string
  icon: string
  /** Prix visé, en centimes. */
  target: number
  /** Déjà mis de côté, en centimes. */
  saved: number
  currency: Currency
  /** Date souhaitée (facultative). */
  deadline?: string
  createdAt: string
}

/** Transactions dont rien n'est noté dans l'historique (création de la base). */
const quiet = new WeakSet<object>()

export type HistoryAction = 'add' | 'edit' | 'delete' | 'import'
export type HistoryEntity = 'tx' | 'rule' | 'goal' | 'category' | 'backup'

/** Entrée de l'historique des ajouts, modifications et suppressions. */
export interface HistoryEntry {
  id: string
  /** Horodatage ISO complet. */
  at: string
  action: HistoryAction
  entity: HistoryEntity
  /** Libellé au moment du changement (note, nom…). */
  label: string
  icon?: string
  categoryId?: string
  type?: TxType
  amount?: number
  currency?: Currency
  /** Précision sur la modification (ex. « 50,00 € → 60,00 € »). */
  detail?: string
  /** Opération créée automatiquement (récurrence). */
  auto?: boolean
  /** Élément supprimé, pour pouvoir le restaurer. */
  snapshot?: unknown
  restored?: boolean
}

class WalletDB extends Dexie {
  transactions!: Table<Transaction, string>
  categories!: Table<Category, string>
  recurring!: Table<Recurring, string>
  goals!: Table<Goal, string>
  history!: Table<HistoryEntry, string>

  constructor() {
    super('managewallets')
    this.version(1).stores({
      transactions: 'id, date, categoryId, recurringId',
      categories: 'id, type',
      recurring: 'id',
    })
    // v2 : chaque opération porte sa devise. Les anciennes données prennent la devise
    // qui était affichée jusqu'ici (c'est celle dans laquelle elles ont été saisies).
    this.version(2).stores({}).upgrade(async (tx) => {
      const c = getCurrency()
      await tx.table('transactions').toCollection().modify((t: Partial<Transaction>) => { if (!isCurrency(t.currency)) t.currency = c })
      await tx.table('recurring').toCollection().modify((r: Partial<Recurring>) => { if (!isCurrency(r.currency)) r.currency = c })
    })
    // v3 : catégorie « Remboursement » côté dépenses (et côté revenus si elle a été supprimée).
    this.version(3).stores({}).upgrade(async (tx) => {
      const cats = tx.table('categories')
      for (const id of Object.values(REFUND_CATEGORY)) {
        if (!(await cats.get(id))) await cats.add(DEFAULT_CATEGORIES.find((c) => c.id === id)!)
      }
    })
    // v4 : objectifs d'épargne.
    this.version(4).stores({ goals: 'id' })
    // v5 : historique des ajouts / modifications / suppressions.
    this.version(5).stores({ history: 'id, at' })
    this.on('populate', (tx) => {
      quiet.add(tx)
      tx.table('categories').bulkAdd(DEFAULT_CATEGORIES)
    })
  }
}

const cat = (id: string, name: string, icon: string, type: TxType): Category => ({ id, name, icon, type })

export const DEFAULT_CATEGORIES: Category[] = [
  cat('c-courses', 'Courses', '🛒', 'expense'),
  cat('c-logement', 'Logement', '🏠', 'expense'),
  cat('c-transport', 'Transport', '🚗', 'expense'),
  cat('c-restos', 'Restos & sorties', '🍽️', 'expense'),
  cat('c-abos', 'Abonnements', '📱', 'expense'),
  cat('c-sante', 'Santé', '💊', 'expense'),
  cat('c-shopping', 'Shopping', '🛍️', 'expense'),
  cat('c-loisirs', 'Loisirs', '🎮', 'expense'),
  cat('c-remb-d', 'Remboursement', '🤝', 'expense'),
  cat('c-autre-d', 'Autre', '📦', 'expense'),
  cat('c-salaire', 'Salaire', '💼', 'income'),
  cat('c-freelance', 'Freelance', '💻', 'income'),
  cat('c-remb', 'Remboursement', '↩️', 'income'),
  cat('c-autre-r', 'Autre', '💰', 'income'),
]

export const db = new WalletDB()
export const newId = () => crypto.randomUUID()

// ---------------------------------------------------------------------------------------------
// Historique : chaque ajout, modification et suppression est noté via les « hooks » de Dexie.

/** Nombre maximal d'entrées gardées dans l'historique. */
export const HISTORY_MAX = 1000
let muted = 0
let auto = 0
/** Exécute fn sans rien noter dans l'historique (import, échéances passées d'une nouvelle récurrence). */
async function silently<T>(fn: () => Promise<T>): Promise<T> {
  muted++
  try { return await fn() } finally { muted-- }
}
/** Exécute fn en marquant ses ajouts comme automatiques (échéances récurrentes). */
async function automatically<T>(fn: () => Promise<T>): Promise<T> {
  auto++
  try { return await fn() } finally { auto-- }
}

const pending = new WeakMap<object, HistoryEntry[]>()
let seq = 0
function record(trans: { mode?: string; on(event: 'complete', fn: () => void): void }, e: Omit<HistoryEntry, 'id' | 'at'>) {
  // Rien n'est noté pendant les mises à jour de la base (catégories par défaut, migrations).
  if (muted || trans.mode === 'versionchange' || quiet.has(trans)) return
  // Horodatage + compteur : garde l'ordre des entrées créées dans la même milliseconde.
  const entry: HistoryEntry = { id: newId(), at: `${new Date().toISOString()}#${String(seq++ % 1e6).padStart(6, '0')}`, ...e }
  if (auto) entry.auto = true
  let list = pending.get(trans)
  if (!list) {
    list = []
    pending.set(trans, list)
    const l = list
    // On écrit l'historique une fois la transaction validée (rien n'est noté si elle échoue).
    trans.on('complete', () => { void db.history.bulkAdd(l).then(pruneHistory).catch(() => {}) })
  }
  list.push(entry)
}

async function pruneHistory() {
  const n = await db.history.count()
  if (n > HISTORY_MAX) await db.history.bulkDelete(await db.history.orderBy('at').limit(n - HISTORY_MAX).primaryKeys())
}

const money = (cents: number, c?: Currency) =>
  new Intl.NumberFormat('fr-FR', { style: 'currency', currency: c ?? getCurrency() }).format(cents / 100)

function describe(entity: HistoryEntity, o: Record<string, unknown>): Omit<HistoryEntry, 'id' | 'at' | 'action'> {
  if (entity === 'tx' || entity === 'rule') {
    const t = o as unknown as Transaction
    return { entity, label: t.note, categoryId: t.categoryId, type: t.type, amount: t.amount, currency: t.currency }
  }
  if (entity === 'goal') {
    const g = o as unknown as Goal
    return { entity, label: g.name, icon: g.icon, amount: g.target, currency: g.currency }
  }
  const c = o as unknown as Category
  return { entity, label: c.name, icon: c.icon, type: c.type }
}

/** Résumé lisible d'une modification, ou null si elle n'intéresse pas l'utilisateur. */
function editDetail(entity: HistoryEntity, mods: Record<string, unknown>, old: Record<string, unknown>): string | null | undefined {
  const keys = Object.keys(mods)
  if (!keys.length || keys.every((k) => k === 'lastDate')) return null
  const cur = (old.currency as Currency | undefined)
  if (entity === 'goal' && keys.length === 1 && 'saved' in mods) {
    const diff = Number(mods.saved) - Number(old.saved)
    return `${diff >= 0 ? 'Mis de côté' : 'Retiré'} : ${money(Math.abs(diff), cur)}`
  }
  if ('excluded' in mods) return mods.excluded ? 'Retiré du solde' : 'Compté de nouveau dans le solde'
  if (mods.debt === 'settled') return 'Marqué comme remboursé'
  if ('active' in mods && keys.length === 1) return mods.active ? 'Reprise' : 'Mise en pause'
  if ('amount' in mods && mods.amount !== old.amount) {
    return `${money(Number(old.amount), cur)} → ${money(Number(mods.amount), (mods.currency as Currency | undefined) ?? cur)}`
  }
  return undefined
}

const watched: [Table<any, string>, HistoryEntity][] = [
  [db.transactions, 'tx'], [db.recurring, 'rule'], [db.goals, 'goal'], [db.categories, 'category'],
]
for (const [table, entity] of watched) {
  table.hook('creating', function (_key, obj, trans) {
    record(trans, { action: 'add', ...describe(entity, obj) })
  })
  table.hook('updating', function (mods, _key, obj, trans) {
    const detail = editDetail(entity, mods as Record<string, unknown>, obj)
    if (detail === null) return
    record(trans, { action: 'edit', ...describe(entity, { ...obj, ...mods }), detail, snapshot: obj })
  })
  table.hook('deleting', function (_key, obj, trans) {
    record(trans, { action: 'delete', ...describe(entity, obj), snapshot: obj })
  })
}

const TABLE_OF: Partial<Record<HistoryEntity, Table<any, string>>> = {
  tx: db.transactions, rule: db.recurring, goal: db.goals, category: db.categories,
}

/** Remet un élément supprimé tel qu'il était. */
export async function restoreFromHistory(entry: HistoryEntry): Promise<void> {
  const table = TABLE_OF[entry.entity]
  if (entry.action !== 'delete' || !table || !entry.snapshot) throw new Error('Rien à restaurer')
  await db.transaction('rw', [table, db.history], async () => {
    await table.put(entry.snapshot)
    await db.history.update(entry.id, { restored: true })
  })
}

/** Crée les opérations dues pour chaque règle récurrente. Idempotent (suivi via lastDate). */
export async function generateRecurring(today = todayISO()): Promise<void> {
  await automatically(() => db.transaction('rw', db.recurring, db.transactions, async () => {
    for (const rule of await db.recurring.toArray()) {
      const dates = dueDates(rule, today)
      if (!dates.length) continue
      await db.transactions.bulkAdd(
        dates.map((date) => ({
          id: newId(),
          type: rule.type,
          amount: rule.amount,
          currency: rule.currency,
          categoryId: rule.categoryId,
          note: rule.note,
          date,
          recurringId: rule.id,
        })),
      )
      await db.recurring.update(rule.id, { lastDate: dates[dates.length - 1] })
    }
  }))
}

/**
 * Crée les échéances d'une règle récurrente déjà passées (avant aujourd'hui) qui n'existent pas encore.
 * Avec `skipPast`, elles sont gardées dans l'historique mais non comptées dans le solde : elles ont en
 * général déjà été payées, et le solde réel du compte en tient déjà compte. Les échéances à partir
 * d'aujourd'hui sont ensuite créées normalement par generateRecurring.
 */
export async function backfillRecurring(rule: Recurring, skipPast: boolean, today = todayISO()): Promise<void> {
  // « Déjà payé » couvre aussi l'échéance du jour (souvent déjà prélevée).
  const yesterday = toISO(new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1, Number(today.slice(8, 10)) - 1))
  const dates = dueDates(rule, skipPast ? today : yesterday)
  if (dates.length) {
    // Les échéances passées accompagnent la création de la récurrence : déjà notée dans l'historique.
    await silently(() => db.transaction('rw', db.transactions, db.recurring, async () => {
      await db.transactions.bulkAdd(dates.map((date) => ({
        id: newId(), type: rule.type, amount: rule.amount, currency: rule.currency, categoryId: rule.categoryId,
        note: rule.note, date, recurringId: rule.id, ...(skipPast ? { excluded: true } : {}),
      })))
      await db.recurring.update(rule.id, { lastDate: dates[dates.length - 1] })
    }))
  }
  await generateRecurring(today)
}

/** Dépenses du mois jusqu'à aujourd'hui inclus encore comptées dans le solde (pour « Ajuster mon solde »). */
export async function countedExpensesThisMonth(today = todayISO()): Promise<Transaction[]> {
  return db.transactions.where('date').between(`${today.slice(0, 7)}-01`, today, true, true)
    .filter((t) => t.type === 'expense' && !t.excluded).toArray()
}

/** Ne plus compter ces opérations dans le solde (elles restent dans l'historique). */
export async function excludeTransactions(ids: string[]): Promise<void> {
  await db.transaction('rw', db.transactions, async () => {
    for (const id of ids) await db.transactions.update(id, { excluded: true })
  })
}

export interface Backup {
  app: 'managewallets'
  version: 1
  exportedAt: string
  currency?: Currency
  transactions: Transaction[]
  categories: Category[]
  recurring: Recurring[]
  goals?: Goal[]
}

export async function exportBackup(): Promise<Backup> {
  const [transactions, categories, recurring, goals] = await Promise.all([
    db.transactions.toArray(),
    db.categories.toArray(),
    db.recurring.toArray(),
    db.goals.toArray(),
  ])
  return { app: 'managewallets', version: 1, exportedAt: new Date().toISOString(), currency: getCurrency(), transactions, categories, recurring, goals }
}

// Limites d'une sauvegarde : un fichier piégé ne doit pas pouvoir bloquer l'app ni saturer le stockage.
export const IMPORT_LIMITS = { bytes: 10 * 1024 * 1024, transactions: 100_000, categories: 200, recurring: 200, goals: 50 }
/** Plus gros montant accepté : 1 milliard, en centimes. */
const MAX_CENTS = 100_000_000_000

type Rec = Record<string, unknown>
const isObj = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v)
const isType = (v: unknown): v is TxType => v === 'expense' || v === 'income'
const isId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(v)
const isCents = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0 && (v as number) <= MAX_CENTS
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')

/** Date 'YYYY-MM-DD' réelle, entre 2000 et 2100 (borne aussi la génération des récurrences). */
export function isValidDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const [y, m, d] = v.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  return y >= 2000 && y <= 2100 && dt.getMonth() === m - 1 && dt.getDate() === d
}

/** Garde un seul enregistrement par identifiant (sinon l'ajout groupé échouerait). */
function unique<T extends { id: string }>(list: T[], max: number): T[] {
  const seen = new Map<string, T>()
  for (const item of list) if (!seen.has(item.id)) seen.set(item.id, item)
  return [...seen.values()].slice(0, max)
}

/** Vérifie et nettoie une sauvegarde champ par champ. Les enregistrements invalides sont ignorés. */
export function sanitizeBackup(data: unknown): Required<Pick<Backup, 'transactions' | 'categories' | 'recurring' | 'goals'>> & Pick<Backup, 'currency'> {
  if (!isObj(data) || data.app !== 'managewallets' || !Array.isArray(data.transactions)
    || !Array.isArray(data.categories) || !Array.isArray(data.recurring)) {
    throw new Error('Fichier de sauvegarde invalide')
  }
  // Anciennes sauvegardes : une seule devise globale, appliquée aux opérations sans devise.
  const fallback: Currency = isCurrency(data.currency) ? data.currency : 'EUR'
  const cur = (v: unknown): Currency => (isCurrency(v) ? v : fallback)
  const categories = unique(
    data.categories.filter(isObj).flatMap((c): Category[] => {
      const name = str(c.name, 30).trim()
      if (!isId(c.id) || !isType(c.type) || !name) return []
      return [{ id: c.id, name, icon: str(c.icon, 8).trim() || '🏷️', type: c.type }]
    }),
    IMPORT_LIMITS.categories,
  )
  // Les catégories « Remboursement » sont toujours présentes (suivi des remboursements).
  for (const id of Object.values(REFUND_CATEGORY)) {
    if (!categories.some((c) => c.id === id)) categories.push(DEFAULT_CATEGORIES.find((c) => c.id === id)!)
  }
  // Chaque type garde au moins une catégorie, sinon plus rien ne pourrait être saisi.
  for (const type of ['expense', 'income'] as const) {
    if (!categories.some((c) => c.type === type)) categories.push(...DEFAULT_CATEGORIES.filter((c) => c.type === type && !categories.some((x) => x.id === c.id)))
  }
  const recurring = unique(
    data.recurring.filter(isObj).flatMap((r): Recurring[] => {
      if (!isId(r.id) || !isType(r.type) || !isCents(r.amount) || !isId(r.categoryId) || !isValidDate(r.startDate)) return []
      const day = Number(r.day)
      if (!Number.isInteger(day) || day < 1 || day > 31) return []
      return [{
        id: r.id, type: r.type, amount: r.amount, currency: cur(r.currency), categoryId: r.categoryId, note: str(r.note, 80), day,
        startDate: r.startDate, ...(isValidDate(r.lastDate) ? { lastDate: r.lastDate } : {}), active: r.active === true,
      }]
    }),
    IMPORT_LIMITS.recurring,
  )
  const transactions = unique(
    data.transactions.filter(isObj).flatMap((t): Transaction[] => {
      if (!isId(t.id) || !isType(t.type) || !isCents(t.amount) || !isId(t.categoryId) || !isValidDate(t.date)) return []
      return [{
        id: t.id, type: t.type, amount: t.amount, currency: cur(t.currency), categoryId: t.categoryId, note: str(t.note, 80), date: t.date,
        ...(isId(t.recurringId) ? { recurringId: t.recurringId } : {}),
        ...(str(t.person, 40).trim() ? { person: str(t.person, 40).trim() } : {}),
        ...(t.debt === 'open' || t.debt === 'settled' ? { debt: t.debt } : {}),
        ...(t.excluded === true ? { excluded: true } : {}),
      }]
    }),
    IMPORT_LIMITS.transactions,
  )
  // Objectifs : facultatifs (absents des anciennes sauvegardes).
  const goals = unique(
    (Array.isArray(data.goals) ? data.goals : []).filter(isObj).flatMap((g): Goal[] => {
      const name = str(g.name, 40).trim()
      const saved = g.saved === 0 ? 0 : isCents(g.saved) ? g.saved : null
      if (!isId(g.id) || !name || !isCents(g.target) || saved === null || !isValidDate(g.createdAt)) return []
      return [{
        id: g.id, name, icon: str(g.icon, 8).trim() || '🎯', target: g.target, saved, currency: cur(g.currency),
        ...(isValidDate(g.deadline) ? { deadline: g.deadline } : {}), createdAt: g.createdAt,
      }]
    }),
    IMPORT_LIMITS.goals,
  )
  return { currency: isCurrency(data.currency) ? data.currency : undefined, transactions, categories, recurring, goals }
}

/**
 * Marque un remboursement comme réglé et enregistre l'opération inverse (aujourd'hui, même devise),
 * pour que le solde reflète l'argent rendu ou reçu.
 */
export async function settleDebt(tx: Transaction, date = todayISO()): Promise<void> {
  const type: TxType = tx.type === 'expense' ? 'income' : 'expense'
  const who = tx.person ?? 'quelqu’un'
  await db.transaction('rw', db.transactions, async () => {
    await db.transactions.update(tx.id, { debt: 'settled' })
    await db.transactions.add({
      id: newId(), type, amount: tx.amount, currency: tx.currency, categoryId: REFUND_CATEGORY[type], date,
      note: type === 'income' ? `Remboursé par ${who}` : `Remboursé à ${who}`, person: tx.person,
    })
  })
}

/** Remplace toutes les données par celles de la sauvegarde (vérifiée au préalable). */
export async function importBackup(data: unknown): Promise<void> {
  const b = sanitizeBackup(data)
  await silently(() => db.transaction('rw', [db.transactions, db.categories, db.recurring, db.goals], async () => {
    await Promise.all([db.transactions.clear(), db.categories.clear(), db.recurring.clear(), db.goals.clear()])
    await db.categories.bulkAdd(b.categories)
    await db.transactions.bulkAdd(b.transactions)
    await db.recurring.bulkAdd(b.recurring)
    await db.goals.bulkAdd(b.goals)
  }))
  await db.history.add({
    id: newId(), at: `${new Date().toISOString()}#${String(seq++ % 1e6).padStart(6, '0')}`, action: 'import', entity: 'backup',
    label: 'Sauvegarde importée', detail: `${b.transactions.length} opérations, ${b.recurring.length} récurrences, ${b.goals.length} objectifs`,
  })
  setCurrency(b.currency)
}
