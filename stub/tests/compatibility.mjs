/* global emit */
import { test } from 'tape'
import { randomUUID } from 'node:crypto'
import { setup } from '../index.mjs'

test('revisions, conflicts, bulk errors and teardown', async t => {
  const name = `compatibility-${randomUUID()}`
  const stub = await setup([], name)
  const db = stub.bindConfig({ couch: 'http://unused.invalid/test' })
  try {
    const created = await db.put({ _id: 'existing', value: 1 })
    t.ok(created.rev, 'creates a revision')
    const updated = await db.put({ _id: 'existing', _rev: created.rev, value: 2 })
    t.notEqual(updated.rev, created.rev, 'updates the revision')
    t.equal((await db.getAtRev('existing', created.rev)).value, 1, 'reads an older revision')
    const conflict = await db.patch('existing', { _rev: created.rev, value: 3 })
    t.equal(conflict.statusCode, 409, 'rejects a stale patch')
    const rows = await db.bulkSave([{ _id: 'existing', _rev: created.rev }, { _id: 'new' }])
    t.equal(rows[0].error, 'conflict', 'returns a CouchDB-shaped partial error')
    t.equal(rows[1].ok, true, 'saves the other bulk document')
    t.equal((await db.get('existing')).value, 2, 'retains the current document')
    const found = await db.bulkGetDictionary(['existing', 'missing'])
    t.equal(found.found.existing._id, 'existing', 'returns found documents')
    t.ok(found.notFound.missing, 'reports missing documents')
  } finally {
    await stub.teardown()
  }
  const fresh = await setup([], name)
  try {
    t.equal(await fresh.get({ couch: 'http://unused.invalid/test' }, 'existing'), null, 'teardown clears the database')
  } finally {
    await fresh.teardown()
  }
})

test('view keys, ranges, ordering, limits and built-in reduction', async t => {
  const designDoc = {
    _id: '_design/compatibility',
    views: {
      by_group: {
        map: function (doc) { if (doc.group) emit([doc.group, doc.position], doc.amount) },
        reduce: '_sum'
      }
    }
  }
  const stub = await setup([designDoc], `views-${randomUUID()}`)
  const config = { couch: 'http://unused.invalid/test' }
  const db = stub.bindConfig(config)
  try {
    await db.bulkSave([
      { _id: 'third', group: 'a', position: 3, amount: 30 },
      { _id: 'first', group: 'a', position: 1, amount: 10 },
      { _id: 'second', group: 'a', position: 2, amount: 20 },
      { _id: 'other', group: 'b', position: 1, amount: 40 }
    ])
    const view = '_design/compatibility/_view/by_group'
    const range = await db.query(view, { reduce: false, startkey: ['a', 1], endkey: ['a', 3], limit: 2, include_docs: true })
    t.deepEqual(range.rows.map(row => row.id), ['first', 'second'], 'collates array keys and applies range/limit')
    t.equal(range.rows[0].doc.amount, 10, 'includes the source document')
    const exact = await db.query(view, { reduce: false, key: ['a', 2] })
    t.deepEqual(exact.rows.map(row => row.id), ['second'], 'matches an exact key')
    const descending = await db.query(view, { reduce: false, descending: true, startkey: ['a', 3], endkey: ['a', 1] })
    t.deepEqual(descending.rows.map(row => row.id), ['third', 'second', 'first'], 'supports descending ranges')
    const grouped = await db.query(view, { group_level: 1 })
    t.deepEqual(grouped.rows.map(({ key, value }) => ({ key, value })), [{ key: ['a'], value: 60 }, { key: ['b'], value: 40 }], 'groups and reduces view rows')
    const streamed = []
    await stub.queryStream(config, view, { reduce: false, key: ['a', 2] }, row => { streamed.push(row.id) })
    t.deepEqual(streamed, ['second'], 'streams selected view rows')
  } finally {
    await stub.teardown()
  }
})
