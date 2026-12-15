import { test } from 'node:test'
import assert from 'node:assert/strict'
import { authorization, following, login, unfollow } from '../server/x.js'
import { defaults, day, matches, lastPost } from '../src/model.js'

const now = Date.now(),
  ago = (n) => new Date(now - n * day).toISOString()
test('never flags missing dates or unknown relationships', () => {
  assert.deepEqual(matches({}, { ...defaults, oneWay: true }, now), [])
  assert.equal(lastPost({}), 'Unknown')
  assert.deepEqual(matches({ joined: ago(30), posts: 1 }, defaults, now), [])
  assert.deepEqual(matches({ posts: 0, mutual: false }, defaults, now), ['none'])
})
test('uses rule thresholds and optional custom signals', () => {
  const account = {
    joined: ago(300),
    posts: 19,
    mutual: false,
    bio: 'Writing about BOOKS',
    last: ago(180),
    muted: true,
  }
  assert.deepEqual(matches(account, { ...defaults, oneWay: true, keywords: 'life, books' }, now), [
    'inactive',
    'rare',
    'muted',
    'oneWay',
    'keywords',
  ])
  assert.deepEqual(matches(account, { ...defaults, inactive: 365, rare: 1, muted: false }, now), [])
})
test('uses PKCE and server-side access token', async (t) => {
  const callback = 'http://127.0.0.1:3000/auth/callback'
  const attempt = authorization('native', callback)
  const params = new URL(attempt.url).searchParams
  assert.equal(params.get('code_challenge_method'), 'S256')
  assert.ok(!attempt.url.includes(attempt.verifier))
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('oauth2/token')) {
      assert.equal(options.body.get('code_verifier'), attempt.verifier)
      assert.equal(options.body.get('redirect_uri'), callback)
      assert.equal(options.body.get('client_id'), 'native')
      return Response.json({ access_token: 'test-token', expires_in: 7200 })
    }
    assert.equal(options.headers.Authorization, 'Bearer test-token')
    return Response.json({ data: { id: '1', username: 'test' } })
  })
  const s = await login({ ...attempt, client: 'native' }, null, callback, 'code')
  assert.equal(s.me.username, 'test')
  assert.ok(!JSON.stringify(s.me).includes('test-token'))
})
test('follows pagination, joins latest posts and removes only on X confirmation', async (t) => {
  const s = { me: { id: '1' }, auth: { Authorization: 'Bearer test' } }
  const first = {
    id: '2',
    username: 'name',
    most_recent_post_id: '87',
    connection_status: ['following', 'followed_by'],
    public_metrics: { tweet_count: 10 },
  }
  let confirmed = false
  const mock = t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (options.method === 'DELETE') {
      assert.equal(url, 'https://api.x.com/2/users/1/following/2')
      return Response.json({ data: { following: !confirmed } })
    }
    if (url.includes('pagination_token=next')) return Response.json({ data: [{ id: '3' }] })
    return Response.json({
      data: [first],
      includes: { posts: [{ id: '87', created_at: '2025-01-01' }] },
      meta: { next_token: 'next' },
    })
  })
  s.list = await following(s)
  assert.equal(s.list.accounts.length, 2)
  assert.equal(s.list.accounts[0].mutual, true)
  assert.equal(s.list.accounts[0].last, '2025-01-01')
  await assert.rejects(unfollow(s, '4'), /not in/)
  assert.equal(mock.mock.callCount(), 2)
  await assert.rejects(unfollow(s, '2'), /did not confirm/)
  assert.equal(s.list.accounts.length, 2)
  confirmed = true
  await unfollow(s, '2')
  assert.deepEqual(
    s.list.accounts.map((a) => a.id),
    ['3'],
  )
})
test('does not retry rate-limited writes', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json({}, { status: 429 }))
  const session = { me: { id: '1' }, list: { accounts: [{ id: '2' }] } }
  await assert.rejects(unfollow(session, '2'), /rate limit/)
  assert.equal(mock.mock.callCount(), 1)
  assert.equal(session.list.accounts.length, 1)
})
