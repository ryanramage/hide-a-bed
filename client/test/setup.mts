import { setTimeout } from 'timers/promises'
import { TEST_DB_PORT, TEST_DB_URL } from './setup-db.mts'
import { spawn } from 'child_process'
import { putJson } from './http.mts'

let db_server: ReturnType<typeof spawn> | null = null

export async function globalSetup() {
  console.log('Starting pouchdb-server for tests...')
  db_server = spawn(
    'node_modules/.bin/pouchdb-server',
    ['--in-memory', '--port', `${TEST_DB_PORT}`],
    { stdio: 'inherit' }
  )

  try {
    // Wait for HTTP readiness rather than assuming startup takes one second.
    for (let attempt = 0; ; attempt++) {
      try {
        const response = await fetch(new URL('/', TEST_DB_URL), {
          signal: AbortSignal.timeout(1000)
        })
        await response.arrayBuffer()
        if (!response.ok) throw new Error(`PouchDB startup returned ${response.status}`)
        break
      } catch (error) {
        if (attempt === 49 || db_server.exitCode !== null) throw error
        await setTimeout(100)
      }
    }

    // Create a test database only after the server accepts requests.
    await putJson(TEST_DB_URL)
  } catch (error) {
    await globalTeardown()
    throw error
  }

  console.log('Pouchdb-server started and test database created.')
}

export async function globalTeardown() {
  console.log('Tearing down pouchdb-server...')

  if (db_server) {
    console.log('Stopping pouchdb-server...')
    db_server.kill()
    db_server = null
  }
  console.log('Global test teardown complete.')
}
