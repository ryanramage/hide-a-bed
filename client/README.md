### API Quick Reference

🍭 denotes a _Sugar_ API - helps make some tasks sweet and easy, but may hide some complexities you might want to deal with.

| Document Operations                          | Bulk Operations                                    | View Operations                 | Change Utilities                                   |
| -------------------------------------------- | -------------------------------------------------- | ------------------------------- | -------------------------------------------------- |
| [`get()`](#get)                              | [`bulkGet()`](#bulkget)                            | [`query()`](#query)             | [`watchDocs()`](#watchdocs) 🍭                     |
| [`put()`](#put)                              | [`bulkSave()`](#bulksave)                          | [`queryStream()`](#querystream) | [Standalone changes feed](#changes-feed-companion) |
| [`patch()`](#patch) 🍭                       | [`bulkRemove()`](#bulkremove)                      | [`remove()`](#remove)           |                                                    |
| [`patchDangerously()`](#patchdangerously) 🍭 | [`bulkRemoveMap()`](#bulkremovemap)                |                                 |                                                    |
| [`getAtRev()`](#getatrev) 🍭                 | [`bulkGetDictionary()`](#bulkgetdictionary) 🍭     |                                 |                                                    |
| [`createLock()`](#createlock) 🍭             | [`bulkSaveTransaction()`](#bulksavetransaction) 🍭 |                                 |                                                    |
| [`removeLock()`](#removelock) 🍭             |                                                    |                                 |                                                    |

And some utility APIs

- [`getDBInfo()`](#getdbinfo)
- [`headDB()`](#headdb)
- [`createQuery()`](#createquery) 🍭
- [`withRetry()`](#withretry)

### Migration Guides

- [v6 Migration Guide](./migration_guides/v6.md)
- [v7 Migration Guide](./migration_guides/v7.md)

### Setup

Depending on your environment, use import or require

```
import { get, put, query } from 'hide-a-bed'
```

or

```
const { get, put, query } = require('hide-a-bed')
```

### Config

Anywhere you see a config, it is an object with the following setup
`{ couch: 'https://the.couch.url.com:5984' }`
And it is passed in as the first argument of all the functions
`const doc = await get(config, 'doc-123')`

If your CouchDB requires basic auth, pass `auth` on the config:

```javascript
const config = {
  couch: 'https://the.couch.url.com:5984/mydb',
  auth: {
    username: process.env.COUCHDB_USER,
    password: process.env.COUCHDB_PASSWORD
  }
}
```

You can also set default request controls on the config:

```javascript
const config = {
  couch: 'https://the.couch.url.com:5984/mydb',
  request: {
    timeout: 5000,
    signal: abortController.signal,
    dispatcher
  }
}
```

See [Advanced Config Options](#advanced-config-options) for more advanced settings.

#### bindConfig

bindConfig function is a convenience method to bind the config, so you don't need to pass it in every call.
Usually, you label the variable returned db so method calls appear to operate on the bound db.

```
import { bindConfig } from 'hide-a-bed'
const db = bindConfig(process.env)
const services = { db } // see example below
const doc = await db.get('doc-123')
```

##### Config Overrides

You also can quickly override (or more) config settings for a particular call using db.options(optionOverrides)

e.g.

```
const db = bindConfig({ couch: 'http://localhost:5984/db', throwOnGetNotFound: false  })
const doc = await db.options({ throwOnGetNotFound: true }).get('doc-id')
```

You can pass any of [Config Options](#advanced-config-options) to db.options to override the original config bindings.

### Document Operations

#### get

Get a single document by ID.

**Parameters:**

- `config`: Object with
  - `couch` URL string
  - `throwOnGetNotFound` default false. If true, 404 docs throw
- `id`: Document ID string
- `options`: Optional object with `validate`
- Returns: Promise resolving to the document object, or `null` when the document does not exist and `throwOnGetNotFound` is false
- Throws: `NotFoundError` when the document does not exist and `throwOnGetNotFound` is true

```javascript
const config = { couch: 'http://localhost:5984/mydb' }
const doc = await get(config, 'doc-123')
console.log(doc._id, doc._rev)

const missing = await get(config, 'notFound')
console.log(missing) // null

try {
  await get({ ...config, throwOnGetNotFound: true }, 'notFound')
} catch (err) {
  if (err.name === 'NotFoundError') {
    console.log(err.statusCode) // 404
    console.log(err.docId) // notFound
  }
}
```

#### put

Save a document.

**Parameters:**

- `config`: Object with `couch` URL string
- `doc`: Document object with `_id` property
- Returns: Promise resolving to response with `ok`, `id`, `rev` properties, eg: { ok: boolean, id: string, rev: string }
- Throws: `ConflictError` when CouchDB returns a 409 for a single-document write

```javascript
const config = { couch: 'http://localhost:5984/mydb' }
const doc = {
  _id: 'doc-123',
  type: 'user',
  name: 'Alice'
}
const result = await put(config, doc)
// result: { ok: true, id: 'doc-123', rev: '1-abc123' }

try {
  await put(config, { _id: 'notThereDoc', _rev: '32-does-not-compute' })
} catch (err) {
  if (err.name === 'ConflictError') {
    console.log(err.statusCode) // 409
    console.log(err.docId) // notThereDoc
  }
}
```

#### patch

The patch function lets you update specific properties of a document. The \_rev value must be set, and passed in with properties.

**Parameters:**

- `config`: Object with couch URL string
- `id`: Document ID string
- `properties`: Object with properties to update, must include \_rev property
- Returns: Promise resolving to response with `ok`, `id`, `rev` properties

```javascript
const config = {
  couch: 'http://localhost:5984/mydb',
  retries: 3
}
const properties = {
  _rev: '3-fdskjhfsdkjhfsd',
  name: 'Alice Smith',
  updated: true
}
const result = await patch(config, 'doc-123', properties)
// result: { ok: true, id: 'doc-123', rev: '2-xyz789' }
```

#### patchDangerously

Update specific properties of a document, no \_rev is needed.

**Parameters:**

- `config`: Object with couch URL string
- `id`: Document ID string
- `properties`: Object with properties to update

_Warning_: patchDangerously can clobber data. It will retry even if a conflict happens. There are some use cases for this, but you have been warned, hence the name.

- `id`: Document ID string
- `properties`: Object with properties to update
- Returns: Promise resolving to response with `ok`, `id`, `rev` properties

```javascript
const config = {
  couch: 'http://localhost:5984/mydb',
  retries: 3
}
const properties = {
  name: 'Alice Smith',
  updated: true
}
const result = await patchDangerously(config, 'doc-123', properties)
// result: { ok: true, id: 'doc-123', rev: '2-xyz789' }
```

#### getAtRev

Return a document at the rev specified.

**Parameters:**

- `config`: Object with couch URL string
- `id`: Document ID string
- `rev`: Revision string to retrieve

_CouchDB_ is not a version control db. This is a special function for unique situations. The \_rev might not be around as couch cleans up old revs.

```javascript
const config = { couch: 'http://localhost:5984/mydb' }
const doc = await getAtRev(config, 'doc-123', '2-fsdjfsdakljfsajlksd')
console.log(doc._id, doc._rev)
```

#### createLock

Create a lock document to try and prevent concurrent modifications.

Note this does not internally lock the document that is referenced by the id. People can still mutate it with
all the other document mutation functions. This should just be used at an app level to coordinate access
on long running document editing.

**Parameters:**

- `config`: Object with `couch` URL string
- `docId`: Document ID string to lock
- `options`: Lock options object:
  - `enableLocking`: Boolean to enable/disable locking (default: true)
  - `username`: String identifying who created the lock

Returns a Promise resolving to boolean indicating if lock was created successfully.

#### removeLock

Remove a lock from a document.

**Parameters:**

- `config`: Object with `couch` URL string
- `docId`: Document ID string to unlock
- `options`: Lock options object:
  - `enableLocking`: Boolean to enable/disable locking (default: true)
  - `username`: String identifying who is removing the lock

Only the user who created the lock can remove it.

```javascript
const config = { couch: 'http://localhost:5984/mydb' }
const options = {
  enableLocking: true,
  username: 'alice'
}

const locked = await createLock(config, 'doc-123', options)
if (locked) {
  // Document is now locked for exclusive access
  // Perform your updates here
  await removeLock(config, 'doc-123', options)
}
// Lock is now removed if it existed and was owned by 'alice'
```

### Bulk Operations

#### bulkSave

Save multiple documents in one request.

**Parameters:**

- `config`: Object with `couch` URL string
- `docs`: Array of document objects, each with `_id`
- Returns: Promise resolving to array of results with `ok`, `id`, `rev` for each doc

```javascript
const config = { couch: 'http://localhost:5984/mydb' }
const docs = [
  { _id: 'doc1', type: 'user', name: 'Alice' },
  { _id: 'doc2', type: 'user', name: 'Bob' }
]
const results = await bulkSave(config, docs)
// [
//   { ok: true, id: 'doc1', rev: '1-abc123' },
//   { ok: true, id: 'doc2', rev: '1-def456' }
// ]
```

#### bulkGet

Get multiple documents by ID.

**Parameters:**

- `config`: Object with `couch` URL string
- `ids`: Array of document ID strings
- `options` _(optional)_:
  - `validate.docSchema`: zod v4 schema applied to each found document before returning.
- Returns: Promise resolving to the optionally validated bulk response

Warning: documents that are not found will still have a row in the results. The doc property will be null, and the error property will be set.

```javascript
import z from 'zod'

const config = { couch: 'http://localhost:5984/mydb' }
const ids = ['doc1', 'doc2', 'doesNotExist']
const docs = await bulkGet(config, ids, {
  docSchema: z.looseObject({
    _id: z.string(),
    type: z.string(),
    name: z.string()
  })
})
// rows: [
//   { id: 'doc1', doc: { _id: 'doc1', type: 'user', name: 'Alice' } },
//   { id: 'doc2', doc: { _id: 'doc2', type: 'user', name: 'Bob' } },
//   { key: 'doesNotExist', error: 'not_found' }
// ]
```

#### bulkRemove

Delete multiple documents in one request.

**Parameters:**

- `config`: Object with `couch` URL string
- `ids`: Array of document ID strings to delete
- Returns: Promise resolving to array of results with `ok`, `id`, `rev` for each deletion
- Throws: `RetryableError` or `OperationError` only for request-level failures. Missing documents remain item-level outcomes.

```javascript
const config = { couch: 'http://localhost:5984/mydb' }
const ids = ['doc1', 'doc2']
const results = await bulkRemove(config, ids)
// results: [
//   { ok: true, id: 'doc1', rev: '2-ghi789' },
//   { ok: true, id: 'doc2', rev: '2-jkl012' }
// ]
```

#### remove

Delete document from DB with id and rev.

Allows more efficient deletion of document by providing only id and rev. This is useful for deleting documents that are large, or have a lot of data.

**Parameters:**

- `config`: Object with `couch` URL string
- `id`: document ID to delete
- `rev`: rev of the document to delete
- Returns: Promise resolving to the deletion result with `ok`, `id`, `rev`
- Throws: `NotFoundError` when the document does not exist

```javascript
const config = { couch: 'http://localhost:5984/mydb' }
const id = 'doc1'
const rev = '2-ghi789'
const result = await remove(config, id, rev)
// result:
//   { ok: true, id: 'doc1', rev: '2-ghi789' }
```

#### bulkRemoveMap

Delete multiple documents in one request. Same inputs and outputs as [bulkRemove](#bulkremove), but internally the logic will handle one document at a time instead of using couch bulk operations. Useful for working with documents that have large data requirements (1MB or more).

**Parameters:**

- `config`: Object with `couch` URL string
- `ids`: Array of document ID strings to delete
- Returns: Promise resolving to array of results with `ok`, `id`, `rev` for each deletion
- Throws: `RetryableError` or `OperationError` only for request-level failures while deleting an item. Missing or otherwise unremovable items are skipped.

```javascript
const config = { couch: 'http://localhost:5984/mydb' }
const ids = ['doc1', 'doc2']
const results = await bulkRemoveMap(config, ids)
// results: [
//   { ok: true, id: 'doc1', rev: '2-ghi789' },
//   { ok: true, id: 'doc2', rev: '2-jkl012' }
// ]
```

#### bulkGetDictionary

Adds convenience to bulkGet. Organizes found and notFound documents into properties that are {id:result}. This makes it easy to deal with the results.

**Parameters:**

- `config`: Object with `couch` URL string
- `ids`: Array of document ID strings to get
- `options` _(optional)_:
  - `validate.docSchema`: zod v4 schema applied to each found document before returning.
- Returns: Promise resolving to an object with found and notFound properties.

_found_ looks like

```
{
  doc1: { _id: 'doc1', _rev: '1-221', data: {} },
  doc2: { _id: 'doc2', _rev: '4-421', data: {} },
}
```

_notFound_ looks like

```
{
  doesNotExist: { key: 'doesNotExist', error: 'not_found' }
}
```

```javascript
import z from 'zod'

const config = { couch: 'http://localhost:5984/mydb' }
const ids = ['doc1', 'doc2', 'doesNotExist']
const results = await bulkGetDictionary(config, ids, {
  docSchema: z.looseObject({
    _id: z.string(),
    data: z.record(z.any())
  })
})
// results: {
//   found: {
//     doc1: { _id: 'doc2', _rev: '1-221', data: {} },
//     doc2: { _id: 'doc2', _rev: '4-421', data: {} },
//   },
//   notFound: {
//      doesNotExist: { key: 'doesNotExist', error: 'not_found' }
//   }
// }
```

#### bulkSaveTransaction

Perform a bulk save operation with all-or-nothing semantics.

**Parameters:**

- `config`: Object with `couch` URL string
- `transactionId`: Unique identifier for the transaction
- `docs`: Array of document objects to save
- Returns: Promise resolving to array of results with `ok`, `id`, `rev` for each doc

This operation ensures that either all documents are saved successfully, or none are, maintaining data consistency. If any document fails to save, the operation will attempt to roll back all changes.

Note: The transactionId has to be unique for the lifetime of the app. It is used to prevent two processes from executing the same transaction. It is up to you to craft a transactionId that uniquely represents this transaction, and that also is the same if another process tries to generate it.

Exceptions to handle:

- `TransactionSetupError`: Thrown if the transaction document cannot be created. Usually because it already exists
- `TransactionVersionConflictError`: Thrown if there are version conflicts with existing documents.
- `TransactionBulkOperationError`: Thrown if the bulk save operation fails for some documents.
- `TransactionRollbackError`: Thrown if the rollback operation fails after a transaction failure.

```javascript
const config = { couch: 'http://localhost:5984/mydb' }
const transactionId = 'txn-123'
const docs = [
  { _id: 'doc1', type: 'user', name: 'Alice', _rev: '1-abc123' },
  { _id: 'doc2', type: 'user', name: 'Bob', _rev: '1-def456' }
]

try {
  const results = await bulkSaveTransaction(config, transactionId, docs)
  console.log('Transaction successful:', results)
} catch (error) {
  if (error instanceof TransactionSetupError) {
    // the transaction could not start - usually an existing transaction with the same id
    console.error('Transaction setup failed:', error)
  } else if (error instanceof TransactionVersionConflictError) {
    // one or more of the versions of the docs provided dont match with what is currently in the db
    console.error('Version conflict error:', error)
  } else if (error instanceof TransactionRollbackError) {
    // the transaction was rolled back - so the 'or none' condition occured
    console.error('Rollback error:', error)
  } else {
    console.error('Unexpected error:', error)
  }
}
```

#### getDBInfo()

Get basic info about a db in couch

```
const config = { couch: 'http://localhost:5984/mydb' }
const result = await getDBInfo({
  ...config,
  request: { timeout: 2000 }
})
// result: { db_name: 'test', doc_count: 3232 }
```

#### headDB()

Run a lightweight database health check using CouchDB's `HEAD /{db}` route.

```javascript
const config = { couch: 'http://localhost:5984/mydb' }
const healthy = await headDB({
  ...config,
  request: { timeout: 2000 }
})
// healthy: true
```

### View Queries

#### query

Query a view with options.

**Parameters:**

- `config`: Object with `couch` URL string
- `view`: View path string (e.g. '\_design/doc/\_view/name')
- `options`: Optional object with query parameters:
  - `startkey`: Start key for range
  - `endkey`: End key for range
  - `key`: Exact key match
  - `descending`: Boolean to reverse sort
  - `skip`: Number of results to skip
  - `limit`: Max number of results
  - `include_docs`: Boolean to include full docs
  - `reduce`: Boolean to reduce results
  - `group`: Boolean to group results
  - `group_level`: Number for group level
- Returns: Promise resolving to response with `rows` array

```javascript
const config = { couch: 'http://localhost:5984/mydb' }
const view = '_design/users/_view/by_name'
const options = {
  startkey: 'A',
  endkey: 'B',
  include_docs: true,
  limit: 10
}
const result = await query(config, view, options)
// result: {
//   rows: [
//     {
//       id: 'doc1',
//       key: 'Alice',
//       value: 1,
//       doc: { _id: 'doc1', name: 'Alice', type: 'user' }
//     },
//     // ... more rows
//   ]
// }
```

Some notes on the keys. Use native js types for arrays keys, rather then strings. Eg

- `{ startkey: ['ryan'], endkey: ['ryan', {}] }`
- `{ startkey: [47, null], endkey: [48, null] }`
- `{ startkey: [customerIdVar], endkey: [customerIdVar, {}] }`
- `{ startkey: [teamId, userId, startTimestamp], endkey: [teamId, userId, endTimestamp] }`

#### createQuery()

Create a query builder to help construct view queries with a fluent interface. Note we have stuck to couch naming conventions and not camel case.

- Returns: QueryBuilder instance with methods:
  - `key(value)`: Set exact key match
  - `startkey(value)`: Set range start key
  - `endkey(value)`: Set range end key
  - `descending(bool)`: Set descending sort order
  - `skip(number)`: Set number of results to skip
  - `limit(number)`: Set max number of results
  - `include_docs(bool)`: Include full documents
  - `reduce(bool)`: Enable/disable reduce
  - `group(bool)`: Enable/disable grouping
  - `group_level(number)`: Set group level
  - `build()`: Return the constructed query options object

```javascript
const options = createQuery().startkey('A').endkey('B').include_docs(true).limit(10).build()

const result = await query(config, view, options)
```

Again, use js types for array keys

- `.startkey([teamId, userId]).endkey([teamId, userId, {}])`
- `.startkey([teamId, userId, startTimestamp]).endkey([teamId, userId, endTimestamp])`

#### queryStream

Use Cases _Streaming Data_

**Parameters:**

- `config`: Object with couch URL string
- `view`: View path string
- `options`: Query options object
- `onRow`: Function called for each row in the results

Want to stream data from couch? You can with queryStream. It looks identical to query, except you add an extra 'onRow' function

Here is a small hapi example of streaming data from couch to the client as ndjson.
We do a small transform by only streaming the doc. you can do a lot of things in the onrow function.

```
import Hapi from '@hapi/hapi';
import { Readable } from 'stream';
import { queryStream } from bindConfig(process.env)
const view = '_design/users/_view/by_name'

const init = async () => {
  const server = Hapi.server({ port: 3000 })
  server.route({
    method: 'GET',
    path: '/stream',
    handler: async (req, h) => {
      const stream = new Readable({ read() {} });
      const onRow = ({id, key, value, doc}) => stream.push(JSON.stringify(doc) + '\n')
      const options = { startkey: req.query.startLetter, endkey: req.query.startLetter + '|', include_docs: true}
      await queryStream(view, options, onRow)
      stream.push(null) // end stream
      return h.response(stream).type('application/x-ndjson');
    }
  })

  await server.start();
  console.log(`Server running on ${server.info.uri}`);
}
init()
```

Want to consume this in the browser? I'd recommend [ndjson-readablestream](https://www.npmjs.com/package/ndjson-readablestream)
An [example react component](https://github.com/Azure-Samples/azure-search-openai-demo/pull/532/files#diff-506debba46b93087dc46a916384e56392808bcc02a99d9291557f3e674d4ad6c)
that consumes the readable stream.

#### Changes feed companion

The main client no longer bundles the legacy `changes-stream` dependency. Install `hide-a-bed-changes` when you need a CouchDB `_changes` feed helper:

```
npm install hide-a-bed-changes
```

Usage mirrors the original API:

```javascript
import { changes } from 'hide-a-bed-changes'

const config = { couch: 'http://localhost:5984/mydb' }

const feed = await changes(
  config,
  change => {
    console.log('Document changed:', change.id)
  },
  { since: 'now', include_docs: true }
)

feed.on('error', console.error)

// later
feed.stop()
```

`hide-a-bed-changes` reuses the same config structure and resolves `since: 'now'` to the current `update_seq` before starting the feed.

#### watchDocs ()

Watch specific documents for changes in real-time.

**Parameters:**

- `config`: Object with `couch` URL string
- `docIds`: String or array of document IDs to watch (max 100)
- `onChange`: Function called for each change
- `options`: Optional object with parameters:
  - `include_docs`: Boolean - include full documents (default false)
  - `maxRetries`: Number - maximum reconnection attempts (default: 10)
  - `initialDelay`: Number - initial reconnection delay in ms (default 1000)
  - `maxDelay`: Number - maximum reconnection delay in ms (default: 30000)

Request controls for `watchDocs()` come from `config.request`. Aborting `config.request.signal` stops the watcher.

Returns an EventEmitter that emits:

- 'change' events with change objects.
- 'error' events when max retries reached.
- 'end' events with last sequence number.

```javascript
const config = { couch: 'http://localhost:5984/mydb' }

// Watch a single document
const feed = await watchDocs(config, 'doc123', change => {
  console.log('Document changed:', change.id)
  console.log('New revision:', change.changes[0].rev)
})

// Watch multiple documents with full doc content
const feed = await watchDocs(
  config,
  ['doc1', 'doc2', 'doc3'],
  change => {
    if (change.doc) {
      console.log('Updated document:', change.doc)
    }
  },
  { include_docs: true }
)

// Handle errors
feed.on('error', error => {
  console.error('Watch error:', error)
})

// Handle end of feed
feed.on('end', ({ lastSeq }) => {
  console.log('Feed ended at sequence:', lastSeq)
})

// Stop watching
feed.stop()
```

The watchDocs feed is useful for:

1.  Building real-time applications focused on specific documents
2.  Triggering actions when particular documents change
3.  Maintaining cached copies of frequently-accessed documents

### Advanced Config Options

The config object supports the following properties:

| Property           | Type            | Default   | Description                                                                      |
| ------------------ | --------------- | --------- | -------------------------------------------------------------------------------- |
| couch              | string          | required  | The URL of the CouchDB database                                                  |
| auth               | object          | undefined | Basic auth credentials for CouchDB requests                                      |
| request            | object          | undefined | Default request controls: `signal`, `timeout`, and `dispatcher`                  |
| throwOnGetNotFound | boolean         | false     | If true, `get()` throws `NotFoundError` on 404. If false, `get()` returns `null` |
| bindWithRetry      | boolean         | true      | When using bindConfig(), adds retry logic to bound methods                       |
| maxRetries         | number          | 3         | Maximum number of retry attempts for retryable operations                        |
| maxAuthRetries     | number          | 3         | Maximum number of retry attempts for transient `401`/`403` auth errors           |
| initialDelay       | number          | 1000      | Initial delay in milliseconds before first retry                                 |
| backoffFactor      | number          | 2         | Multiplier for exponential backoff between retries                               |
| useConsoleLogger   | boolean         | false     | If true, enables console logging when no logger is provided                      |
| logger             | object/function | undefined | Custom logging interface (winston-style object or function)                      |

Example configuration with all options:

```javascript
const config = {
  couch: 'http://localhost:5984/mydb',
  auth: {
    username: process.env.COUCHDB_USER,
    password: process.env.COUCHDB_PASSWORD
  },
  request: {
    timeout: 5000
  },
  throwOnGetNotFound: true,
  bindWithRetry: true,
  maxRetries: 5,
  initialDelay: 2000,
  backoffFactor: 1.5,
  useConsoleLogger: true,
  logger: (level, ...args) => console.log(level, ...args)
}
```

`bindConfig()` and `withRetry()` perform bounded built-in retries (default `3`, configurable via `maxAuthRetries`) for transient `401` and `403` responses before surfacing the error.

### withRetry

`withRetry(fn, options)` wraps an async function and retries based on the built-in retry rules.

```javascript
import { withRetry, get } from 'hide-a-bed'

const getWithCustomRetry = withRetry(id => get({ couch: 'http://localhost:5984/mydb' }, id), {
  maxRetries: 2,
  initialDelay: 250
})
```

### Migration Note

`needleOpts` has been removed from the main `client` package. If you were passing transport-specific `needle` options through `config.needleOpts`, remove that configuration when upgrading. If you used `needleOpts.username` or `needleOpts.password`, move them to `config.auth.username` and `config.auth.password`. Couch URLs with embedded credentials are no longer supported and will fail validation. The package now uses native `fetch` internally and only supports the documented top-level config fields above.

Native request controls now live under `config.request`. This surface intentionally only supports `signal`, `timeout`, and `dispatcher`.

Single-document APIs now throw typed errors for non-success outcomes. Use `NotFoundError`, `ConflictError`, `RetryableError`, and `OperationError` for control flow, and rely on `statusCode`, `docId`, and `couchError` instead of parsing `.message`. Bulk APIs still return per-item result payloads for partial success and failure.

### Logging Support

The library supports flexible logging options that can be configured through the config object:

```javascript
// Enable console logging (error, warn, info, debug)
const config = {
  couch: 'http://localhost:5984/mydb',
  useConsoleLogger: true
}

// Use a custom logger object (winston-style)
const config = {
  couch: 'http://localhost:5984/mydb',
  logger: {
    error: msg => console.error(msg),
    warn: msg => console.warn(msg),
    info: msg => console.info(msg),
    debug: msg => console.debug(msg)
  }
}

// Use a simple function logger
const config = {
  couch: 'http://localhost:5984/mydb',
  logger: (level, ...args) => console.log(level, ...args)
}
```

The logger will track operations including:

- Document operations (get, put, patch)
- Bulk operations
- View queries
- Streaming operations
- Retries and error handling

Each operation logs appropriate information at these levels:

- error: Fatal/unrecoverable errors.
- warn: Retryable errors, conflicts.
- info: Operation start/completion.
- debug: Detailed operation information.

### find

`find(config, options)` and `bindConfig(config).find(options)` POST a native CouchDB
Mango query to `_find`. `options` contains `selector`, with optional `use_index`,
`limit`, `skip`, `bookmark`, `fields`, `sort`, `conflicts`, read quorum `r`,
`update`, `stable`, deprecated `stale`, `execution_stats`, and `allow_fallback`.
Returns `{docs, bookmark?, warning?, execution_stats?}` without discarding metadata.
Use config auth/request controls and bound retries as with `query`. Check your
CouchDB version before using `allow_fallback`. Mango was introduced in
[CouchDB 2.0](https://docs.couchdb.org/en/stable/whatsnew/2.0.html); it does not
require MongoDB. Individual options and statistics depend on the server version.

Index creation and planner verification belong to deployment. Before using
`use_index`, create the named index in the target database; `find` does not create
indexes. CouchDB's documentation covers the setup:

- [Mango index design](https://docs.couchdb.org/en/stable/ddocs/mango.html#indexes)
  explains index definitions, JSON indexes, and partial indexes.
- [`POST /{db}/_index`](https://docs.couchdb.org/en/stable/api/database/find.html#api-db-find-index-post)
  documents index creation, with request examples and the `fields`, `ddoc`, and
  `name` settings used to define and identify an index.
- [`POST /{db}/_explain`](https://docs.couchdb.org/en/stable/api/database/find.html#api-db-find-explain)
  shows which index a query will use. Check the selector and sort against the
  intended index before deploying; queries without a suitable index may fall back
  to a full database scan.

```javascript
const result = await db.find({
  selector: { type: 'job' },
  use_index: ['_design/jobs-geo-mango', 'published_lat_lng_expiry'],
  limit: 100
})
```

`MangoQuery`, `MangoSelector`, `MangoSort`, `MangoExecutionStats`, and
`MangoResponse<Doc>` are inferred from/reuse the exported Zod schemas. The older
`FindOptions` / `FindResponse<Doc>` names remain aliases. Both standalone and
bound methods support `find<Job>(...)`; omitting the generic keeps
`Record<string, unknown>` documents. A generic is a compile-time assertion, not
runtime validation of your domain fields. Projections can omit `_id` and `_rev`.

`find` validates response envelopes and the five named execution-stat fields.
Use `createMangoResponseSchema(jobSchema).parse(result)` for domain/document
validation. Envelope and execution-stat schemas preserve additional response
metadata. `MangoQuerySchema` rejects unknown request options.

```typescript
import { createMangoResponseSchema, type MangoQuery } from 'hide-a-bed'
import { z } from 'zod'

const query: MangoQuery = { selector: { type: 'job' }, fields: ['title'] }
const result = await db.find<{ title: string }>(query)
const validated = createMangoResponseSchema(z.object({ title: z.string() })).parse(result)
```

View query serialization JSON-quotes view keys (`key`, `keys`, `startkey` and
`endkey`). Document ID cursors (`startkey_docid` and `endkey_docid`) remain plain
strings, URL-encoded without JSON quotes, as required by CouchDB. Mango options
are validated separately by `MangoQuerySchema` and sent as a JSON POST body to
`_find`; they do not change view query serialization.

Mango options/statistics are documented in the [CouchDB Mango API reference](https://docs.couchdb.org/en/stable/api/database/find.html)
and [Apache Nano's Mango definitions](https://github.com/apache/couchdb-nano/blob/main/lib/nano.d.ts).
No Nano dependency is required.

String components of view key options (`key`, `keys`, `startkey`, `endkey`)
are JSON-escaped, including embedded quotes, backslashes and control characters.
Other serialization behavior is unchanged from 7.3.1, including its handling of
nested empty arrays and top-level object keys. Cursor document IDs remain raw
URL-encoded strings. Pass raw JavaScript values, without pre-escaping strings.

The 7.3.2 string-escaping regression is covered by a frozen 7.3.1 reference
comparison across 20,000 queries, all JSON control characters, buffered/streamed
exact and range queries, and buffered short-GET/large-POST multi-key requests.
The same query regression can run against a disposable loopback CouchDB using
`HIDE_A_BED_QUERY_TEST_COUCH_URL` and
`node --test impl/queryString.integration.test.mts`. Its database name must start
with `hide-query-test-`; it creates and deletes that disposable database.
The normal suite uses its isolated PouchDB fixture instead.

Large **streamed** multi-key requests can still fail because of the existing
stream request's retained query-string handling. This was reproduced against real
CouchDB on both published 7.3.1 and the string-escaping branch. It is a separate
limitation; this patch does not change multi-key request construction.
