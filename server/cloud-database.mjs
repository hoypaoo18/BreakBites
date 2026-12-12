import { createClient } from '@libsql/client/http'

function unavailable() {
  return Object.assign(new Error('Order storage is temporarily unavailable. Try again shortly.'), { status: 503 })
}

export function openCloudDatabase({ url, authToken }) {
  if (!url || !authToken) {
    throw new Error('Set both TURSO_DATABASE_URL and TURSO_AUTH_TOKEN for cloud order storage.')
  }
  const endpoint = URL.parse(url.replace(/^libsql:/, 'https:'))
  if (endpoint?.protocol !== 'https:' || !endpoint.hostname.endsWith('.turso.io')
    || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new Error('TURSO_DATABASE_URL must be the HTTPS or libSQL database URL from Turso.')
  }
  const client = createClient({
    url: endpoint.toString(),
    authToken,
    fetch: (request) => fetch(request, {
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    }),
  })
  return createCloudStore(client)
}

// The hosted demo stores one versioned snapshot, so payments, orders, and
// pickup numbers are saved together. A stale server cannot replace newer data.
export function createCloudStore(client) {
  let revision = 0

  async function execute(sql, args = []) {
    try {
      return await client.execute({ sql, args })
    } catch {
      throw unavailable()
    }
  }

  return {
    async initialize() {
      await execute(`CREATE TABLE IF NOT EXISTS breakbites_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        revision INTEGER NOT NULL CHECK (revision > 0),
        payload TEXT NOT NULL CHECK (json_valid(payload))
      )`)
    },
    async load() {
      const { rows: [row] } = await execute('SELECT revision, payload FROM breakbites_state WHERE id = 1')
      if (!row) {
        revision = 0
        return null
      }
      const state = JSON.parse(row.payload)
      if (!Array.isArray(state?.menu) || !Array.isArray(state.stores) || !Array.isArray(state.orders)) {
        throw unavailable()
      }
      revision = Number(row.revision)
      return state
    },
    async save(state) {
      const payload = JSON.stringify(state)
      const result = revision === 0
        ? await execute('INSERT INTO breakbites_state VALUES (1, 1, ?) ON CONFLICT(id) DO NOTHING', [payload])
        : await execute('UPDATE breakbites_state SET revision = revision + 1, payload = ? WHERE id = 1 AND revision = ?', [payload, revision])
      if (result.rowsAffected !== 1) {
        throw Object.assign(new Error('Order data changed. Please try again.'), { status: 409 })
      }
      revision++
    },
    close() {
      client.close()
    },
  }
}
