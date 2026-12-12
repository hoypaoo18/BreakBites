import assert from 'node:assert/strict'
import { mkdtempSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { createCloudStore, openCloudDatabase } from './cloud-database.mjs'

test('cloud snapshots survive reconnects, keep payment data, and reject stale overwrites', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'breakbites-cloud-test-'))
  const file = join(directory, 'orders.sqlite')
  const handles = []
  t.after(() => {
    for (const handle of handles) handle.close()
    unlinkSync(file)
    rmdirSync(directory)
  })

  async function openStore() {
    const sqlite = new DatabaseSync(file)
    const store = createCloudStore({
      async execute({ sql, args }) {
        const statement = sqlite.prepare(sql)
        if (statement.columns().length) return { rows: statement.all(...args), rowsAffected: 0 }
        return { rows: [], rowsAffected: statement.run(...args).changes }
      },
      close: () => sqlite.close(),
    })
    handles.push(store)
    await store.initialize()
    return store
  }

  const first = await openStore()
  const stale = await openStore()
  assert.equal(await first.load(), null)
  assert.equal(await stale.load(), null)
  const state = {
    menu: [], stores: [], seatingStatus: 'full', pickupSequence: 1,
    orders: [{
      id: 'sample-order',
      pickupNumber: 'P-001',
      pickupSlot: { start: '2026-12-12T11:00:00.000Z', end: '2026-12-12T11:10:00.000Z' },
      token: 'sample-order-access-token',
      status: 'ready',
      counterPayments: [{ receiptNumber: 'LC-C-SAMPLE', amount: 60 }],
    }],
  }
  await first.save(state)
  await assert.rejects(stale.save({ ...state, orders: [] }), { status: 409 })
  assert.deepEqual(await stale.load(), state)

  const completed = structuredClone(state)
  completed.orders[0].status = 'completed'
  await first.save(completed)
  await assert.rejects(stale.save({ ...state, pickupSequence: 2 }), { status: 409 })
  for (const handle of handles.splice(0)) handle.close()

  const restarted = await openStore()
  assert.deepEqual(await restarted.load(), completed)
  await restarted.save({ ...completed, pickupSequence: 2 })
  assert.equal((await restarted.load()).pickupSequence, 2)
})

test('cloud configuration rejects missing credentials and non-Turso destinations', () => {
  assert.throws(() => openCloudDatabase({ url: 'libsql://breakbites.turso.io' }), /Set both/)
  for (const url of ['http://breakbites.turso.io', 'libsql://untrusted.example', 'libsql://breakbites.turso.io?tls=0']) {
    assert.throws(() => openCloudDatabase({ url, authToken: 'test-only' }), /from Turso/)
  }
})
