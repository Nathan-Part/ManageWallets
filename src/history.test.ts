import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { db, generateRecurring, importBackup, restoreFromHistory, type HistoryEntry } from './db'

const flush = () => new Promise((r) => setTimeout(r, 30))
const entries = async (): Promise<HistoryEntry[]> => { await flush(); return db.history.orderBy('at').toArray() }

describe('historique', () => {
  it('note les ajouts, modifications et suppressions, et restaure un élément supprimé', async () => {
    await db.history.clear()
    const tx = { id: 't1', type: 'expense' as const, amount: 5000, currency: 'EUR' as const, categoryId: 'c-courses', date: '2026-12-01', note: 'Marché' }
    await db.transactions.add(tx)
    await db.transactions.update('t1', { amount: 6000 })
    await db.transactions.delete('t1')
    const h = await entries()
    expect(h.map((e) => e.action)).toEqual(['add', 'edit', 'delete'])
    expect(h[1].detail).toMatch(/50,00.*→.*60,00/)
    expect(h[2].label).toBe('Marché')

    await restoreFromHistory(h[2])
    expect((await db.transactions.get('t1'))?.amount).toBe(6000)
    expect((await db.history.get(h[2].id))?.restored).toBe(true)
  })

  it('marque les échéances récurrentes comme automatiques et ignore la mise à jour de lastDate', async () => {
    await db.history.clear()
    await db.recurring.add({ id: 'r1', type: 'expense', amount: 1000, currency: 'ILS', categoryId: 'c-abos', note: 'Netflix', day: 1, startDate: '2026-12-01', active: true })
    await generateRecurring('2026-12-02')
    const h = await entries()
    expect(h.map((e) => [e.entity, e.action, !!e.auto])).toEqual([['rule', 'add', false], ['tx', 'add', true]])
  })

  it("n'écrit qu'une ligne pour un import de sauvegarde", async () => {
    await db.history.clear()
    await importBackup({ app: 'managewallets', version: 1, currency: 'EUR', categories: [{ id: 'c-courses', name: 'Courses', icon: '🛒', type: 'expense' }, { id: 'c-salaire', name: 'Salaire', icon: '💼', type: 'income' }], transactions: [], recurring: [] })
    const h = await entries()
    expect(h.map((e) => e.action)).toEqual(['import'])
  })
})
