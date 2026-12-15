import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { TEST_DB_URL } from '../test/setup-db.mts'
import { query } from './query.mts'
import { queryStream } from './stream.mts'

// Defaults to the suite's isolated PouchDB. The same regressions can explicitly
// run against a disposable loopback CouchDB; no remote/customer DB is accepted.
test('buffered and streaming queries preserve ordinary keys and escape compound context keys', async t => {
  const explicit = process.env.HIDE_A_BED_QUERY_TEST_COUCH_URL
  const url = new URL(explicit ?? TEST_DB_URL)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const auth = url.username
    ? { username: decodeURIComponent(url.username), password: decodeURIComponent(url.password) }
    : undefined
  url.username = url.password = ''
  const config = { couch: url.href, ...(auth ? { auth } : {}) }
  const request = async (method: string, suffix = '', body?: unknown) => {
    const response = await fetch(`${url.href.replace(/\/$/, '')}${suffix}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(auth
          ? {
              authorization: `Basic ${Buffer.from(`${auth.username}:${auth.password}`).toString('base64')}`
            }
          : {})
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(10000)
    })
    assert.ok(
      response.ok || response.status === 412,
      `Fixture ${method} returned ${response.status}`
    )
    return response.json()
  }
  if (explicit) {
    assert.match(
      url.pathname,
      /^\/hide-query-test-[a-z0-9-]+$/,
      'Use a disposable hide-query-test-* database'
    )
    await request('PUT')
    t.after(async () => {
      await request('DELETE')
    })
  }
  const tag = randomUUID()
  const design = `query-escaping-${tag}`
  const view = `_design/${design}/_view/by_key` as const
  await request('PUT', `/_design/${design}`, {
    views: {
      by_key: {
        map: `function(doc) { if (doc.tag === '${tag}') emit(doc.lookup, null); }`
      }
    }
  })
  const keys = [
    'plain',
    'customer@example.test',
    'é雪😀',
    '["generic"]',
    'quote"slash\\line\n\t',
    'a&b+c%?#',
    [JSON.stringify(['team', 'team-a']), 'template', 'working', {}],
    42,
    false,
    null
  ]
  const ids: string[] = []
  for (let i = 0; i < keys.length; i++) {
    const id = `lookup-${tag}-${i}`
    ids.push(id)
    await request('PUT', `/${id}`, { _id: id, tag, lookup: keys[i] })
  }
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i]
    const exact = await query(config, view, { key, reduce: false })
    assert.deepEqual(
      exact.rows?.map(row => row.id),
      [ids[i]]
    )
    const range = await query(config, view, { startkey: key, endkey: key, reduce: false })
    assert.deepEqual(
      range.rows?.map(row => row.id),
      [ids[i]]
    )
    for (const options of [{ key }, { startkey: key, endkey: key }]) {
      const streamed: unknown[] = []
      await queryStream(config, view, { ...options, reduce: false }, row => streamed.push(row.id))
      assert.deepEqual(streamed, [ids[i]])
    }
  }
  // The buffered entry point retains its short-GET and large-POST multi-key paths.
  for (const keys of [
    ['plain'],
    ['plain', ...Array.from({ length: 200 }, (_, i) => `absent-${i}-${'x'.repeat(30)}`)]
  ]) {
    const result = await query(config, view, { keys, reduce: false })
    assert.deepEqual(
      result.rows?.map(row => row.id),
      [ids[0]]
    )
  }
})
