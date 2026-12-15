import assert from 'node:assert/strict'
import test, { suite } from 'node:test'
import { queryString } from './queryString.mts'
import { legacyQueryString } from './fixtures/queryString731.mts'
import type { ViewOptions } from '../../schema/couch/couch.input.schema.ts'

const keysToQuote: Array<keyof ViewOptions> = ['endkey', 'key', 'keys', 'startkey']

suite('queryString', () => {
  test('queryString quotes string values for KEYS_TO_QUOTE except keys array', () => {
    const encodedByKey = new Map<string, string | null>()

    for (const key of keysToQuote) {
      if (key === 'keys') continue
      const optionValue: ViewOptions = {
        [key]: key === 'update' ? 'lazy' : 'banana'
      } as ViewOptions
      const encoded = queryString(optionValue)
      const params = new URLSearchParams(encoded)
      encodedByKey.set(key as string, params.get(key as string))
    }

    assert.deepEqual(Object.fromEntries(encodedByKey), {
      endkey: '"banana"',
      key: '"banana"',
      startkey: '"banana"'
    })
  })

  test('queryString preserves document ID cursors as unquoted strings', () => {
    const start = 'campaign|recipient/001 "first" & ?#'
    const end = 'campaign|recipient/099 "last" & ?#'
    const params = new URLSearchParams(
      queryString({
        startkey: 'shared-key',
        endkey: 'shared-key',
        startkey_docid: start,
        endkey_docid: end,
        skip: 1,
        limit: 100
      })
    )
    assert.equal(params.get('startkey'), '"shared-key"')
    assert.equal(params.get('endkey'), '"shared-key"')
    assert.equal(params.get('startkey_docid'), start)
    assert.equal(params.get('endkey_docid'), end)
  })

  test('queryString leaves primitive options outside KEYS_TO_QUOTE unchanged', () => {
    const encoded = queryString({ descending: true })
    const params = new URLSearchParams(encoded)
    assert.equal(params.get('descending'), 'true')
  })

  test('queryString stringifies array values for keys option', () => {
    const encoded = queryString({
      keys: ['alpha', null, 42, {}, { foo: 'bar' }]
    })
    const params = new URLSearchParams(encoded)
    assert.equal(params.get('keys'), '["alpha",null,42,{}, {"foo":"bar"}]'.replace(' ', ''))
  })
})

suite('CouchDB view-key string escaping', () => {
  const value = ['["generic"]', 'quote"backslash\\line\n', ['nested', null], { name: 'é雪' }]
  for (const key of ['key', 'keys', 'startkey', 'endkey'] as const) {
    test(`round-trips ${key} with exact-context JSON strings and nested Unicode values`, () => {
      const params = new URLSearchParams(queryString({ [key]: value } as ViewOptions))
      assert.deepEqual(JSON.parse(params.get(key)!), value)
    })
  }
  test('round-trips scalar string keys and keeps document IDs unquoted', () => {
    const id = 'quote"\\line\n雪'
    const params = new URLSearchParams(
      queryString({ key: id, startkey_docid: id, endkey_docid: id })
    )
    assert.equal(JSON.parse(params.get('key')!), id)
    assert.equal(params.get('startkey_docid'), id)
    assert.equal(params.get('endkey_docid'), id)
  })
})

suite('7.3.1 consumer compatibility', () => {
  test('preserves 20,000 existing serialized queries outside the string-escaping fix', () => {
    const atoms: unknown[] = [
      null,
      true,
      false,
      0,
      -1,
      1.5,
      1e30,
      '',
      'plain',
      'user|id',
      'a+b&c%?#',
      'é雪😀',
      {},
      [],
      [1],
      [[]],
      { nested: [] },
      { nested: ['quote"', 'slash\\'] }
    ]
    let seed = 731
    const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0)
    for (let i = 0; i < 4000; i++) {
      const value =
        i % 2
          ? atoms[next() % atoms.length]
          : Array.from({ length: next() % 5 }, () => atoms[next() % atoms.length])
      for (const key of ['key', 'startkey', 'endkey', 'keys', 'none']) {
        const options: ViewOptions = {
          descending: i % 2 === 0,
          include_docs: true,
          inclusive_end: false,
          limit: i % 100,
          skip: i % 7,
          reduce: false,
          group: false,
          group_level: 1,
          stable: false,
          sorted: true,
          update: 'lazy',
          update_seq: true,
          startkey_docid: 'raw"\\cursor\n雪',
          endkey_docid: 'end+&%?#',
          ...(key !== 'none' ? { [key]: key === 'keys' ? [value] : value } : {})
        }
        assert.equal(queryString(options), legacyQueryString(options), `case ${i}/${key}`)
      }
    }
  })
  test('escapes every JSON control character and quotes/backslashes in scalar and array strings', () => {
    for (const char of [
      '"',
      '\\',
      ...Array.from({ length: 32 }, (_, i) => String.fromCharCode(i))
    ]) {
      const text = `prefix${char}suffix`
      for (const key of ['key', 'startkey', 'endkey']) {
        const params = new URLSearchParams(queryString({ [key]: text }))
        assert.equal(JSON.parse(params.get(key)!), text)
        const array = new URLSearchParams(queryString({ [key]: [text, 42, null, {}] }))
        assert.deepEqual(JSON.parse(array.get(key)!), [text, 42, null, {}])
      }
    }
  })
})
