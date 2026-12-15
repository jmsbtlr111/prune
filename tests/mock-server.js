// Child process for cache.test.js. All fetches are replaced before loading the
// application. There is no fallback to network, even for unexpected requests.
import { appendFileSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import assert from 'node:assert/strict'
// Tests must never consult the user's real Keychain.
process.env.PRUNE_KEYCHAIN = 'off'
const home = homedir()
assert.equal(process.env.PRUNE_MOCK_HOME, home)
globalThis.fetch = async (url, opts) => {
  const { pathname, searchParams } = new URL(url)
  const plan = JSON.parse(readFileSync(home + '/plan.json', 'utf8'))
  if (pathname === '/2/oauth2/token')
    return Response.json({ access_token: 'mock-access-secret', refresh_token: 'mock-refresh-secret' })
  assert.equal(opts.headers.Authorization, 'Bearer mock-access-secret')
  if (pathname === '/2/users/me')
    return Response.json({ data: { id: plan.id, name: 'Test', username: 'example' } })
  if (opts.method === 'DELETE') return Response.json({ data: { following: !!plan.rejectDelete } })
  assert.equal(pathname, `/2/users/${plan.id}/following`)
  const page = searchParams.get('pagination_token') ?? 'first'
  appendFileSync(home + '/pages', page + '\n')
  if (page === plan.stop) {
    if (plan.status === 'hang') return new Promise(() => {})
    if (plan.status === 'invalid') return Response.json({})
    return Response.json({}, { status: plan.status })
  }
  const index = ['first', 'second', 'third'].indexOf(page)
  assert.notEqual(index, -1)
  const id = String((plan.start || 10) + index)
  const data = [
    {
      id,
      username: 'name' + id,
      name: 'Name ' + id,
      description: 'profile',
      connection_status: ['muting'],
      privateField: 'must-not-persist',
    },
  ]
  return Response.json({ data, meta: { next_token: ['second', 'third'][index] } })
}
await import('../server/index.js')
