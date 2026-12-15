import test from 'node:test'
import assert from 'node:assert/strict'
import { assessStatus, statusCandidates } from '../src/status.js'
import { profile, followingParams } from '../server/x.js'
import { progress } from '../server/cache.js'

const fixture = { id: '7', name: 'Moss', username: 'mosshq', recentId: '8' }
const direct = (text) => ({ text, authorId: '7', references: [] })
const account = (bio = '', latestPost) => {
  const a = { ...fixture, bio, latestPost }
  return { ...a, status: assessStatus(a) }
}
const first = (bio, post) => account(bio, post).status.evidence[0]

test('old snapshots are bio-only, not negative post evidence', () => {
  const a = account('Infrastructure • ACQ.   BY Example')
  assert.deepEqual(a.status.missing, ['latest post text', 'author', 'post type'])
  assert.equal(a.status.hasText, false)
  assert.equal(a.status.evidence[0].kind, 'acquired')
  assert.equal(a.status.evidence[0].source, 'bio')
  assert.deepEqual(statusCandidates([a], 'closed'), [])
  assert.deepEqual(statusCandidates([a], '', 'own'), [])
  assert.deepEqual(statusCandidates([a], 'both'), [])
})

test('differentiate acquisition, closure, deactivation, transition and relocation', () => {
  for (const [bio, kind] of [
    ['Account deactivated', 'inactive'],
    ['This account is no longer monitored.', 'inactive'],
    ['Archived account', 'inactive'],
    ['No longer tweeting', 'inactive'],
    ['We have shut down', 'closed'],
    ['Ceased operations in 2024', 'closed'],
    ['We’re winding down our business', 'closed'],
    ['We have moved to @another', 'moved'],
    ['Now part of Another', 'merged'],
    ['Moss was acquired by Another', 'acquired'],
  ]) {
    assert.equal(first(bio)?.kind, kind, bio)
  }
  const a = account('Acquired by Example. We have closed our doors.')
  assert.equal(statusCandidates([a], 'both').length, 1)
  assert.equal(
    statusCandidates(
      [account('', direct("We've been acquired by Example and are shutting down."))],
      'both',
      'own',
    ).length,
    1,
  )
})

test('self announcement is direct; acquirer, negation and ordinary mentions are not', () => {
  for (const text of [
    'We’ve been acquired by Example',
    'Example acquired Moss!',
    'Moss has been acquired by Example',
    'Example acquired us',
    'We’re shutting down.',
  ]) {
    const e = first('', direct(text))
    assert.equal(e?.source, 'own', text)
    assert.equal(e.level, 2, text)
  }
  for (const text of [
    'We acquired another startup',
    'Customer acquisition and marketing',
    'We are not shutting down',
    'We were never acquired by anyone',
    'Our team is hiring',
    'Acquired taste',
    'We are shutting down for maintenance',
  ])
    assert.equal(first('', direct(text)), undefined, text)
  assert.equal(first('', direct('News: Another firm has been acquired by Example')).level, 0)
})

test('history is demoted without suppressing independent deactivation or post evidence', () => {
  const a = account(
    'Founder at Other, acquired by Example. Now building something else.',
    direct('We are shutting down.'),
  )
  const h = statusCandidates([a], 'acquired', 'history')[0].lead
  assert.equal(h.level, 0)
  assert.match(h.reason, /career/)
  assert.equal(statusCandidates([a], 'acquired', 'likely').length, 0)
  assert.equal(statusCandidates([a], 'both').length, 0)
  assert.equal(statusCandidates([a], 'closed', 'own').length, 1)
  assert.equal(statusCandidates([a], 'closed', 'bio').length, 0)
  assert.equal(first('Investor. Account deactivated.').history, false)
})

test('quotes, reposts, replies, unknown authors or missing relationships are never direct', () => {
  const text = 'We have been acquired by Example'
  for (const [type, source] of [
    ['quoted', 'quote'],
    ['retweeted', 'repost'],
    ['reposted', 'repost'],
    ['replied_to', 'reply'],
    ['other', 'unknown'],
  ]) {
    const e = first('', { ...direct(text), references: [{ id: '10', type }] })
    assert.equal(e.source, source)
    assert.equal(e.level, 0)
  }
  for (const post of [
    { text },
    { text, authorId: '7' },
    { text, references: [] },
    { ...direct(text), authorId: '99' },
    direct('RT @another: ' + text),
  ]) {
    const e = first('', post)
    assert.equal(e.level, 0)
    assert.notEqual(e.source, 'own')
  }
})

test('bio survives quote; referenced text stays separate; no invented quote text', () => {
  const refs = [{ id: '12', type: 'quoted', text: 'We are shutting down' }]
  const a = account('Acquired by Example', { ...direct('Congratulations!'), references: refs })
  assert.equal(statusCandidates([a], 'acquired', 'bio').length, 1)
  assert.equal(statusCandidates([a], 'closed', 'reference')[0].lead.level, 0)
  assert.equal(statusCandidates([a], 'both').length, 0)
  const absent = account('', { ...direct('See below'), references: [{ type: 'quoted' }] })
  assert.equal(absent.status.evidence.length, 0)
  assert.ok(absent.status.missing.includes('referenced text'))
})

test('priority, filters and protection apply before review and never mutate input', () => {
  const career = account('Founder @A, acquired by B')
  const clear = account('Deactivated')
  const safe = { ...clear, safe: true }
  const possible = account('Now part of B')
  const rows = [career, safe, possible, clear, account()]
  const original = JSON.stringify(rows)
  assert.deepEqual(
    statusCandidates(rows).map((a) => a.lead.level),
    [2, 1, 0],
  )
  assert.deepEqual(
    statusCandidates(rows, '', 'strong').map((a) => a.bio),
    ['Deactivated'],
  )
  assert.equal(JSON.stringify(rows), original)
})

test('future opt-in uses the existing expansion and only retains normalized evidence when enabled', () => {
  assert.equal(followingParams(false).get('post.fields'), 'author_id,created_at')
  assert.equal(followingParams(true).get('post.fields'), 'author_id,created_at,text,referenced_posts')
  assert.equal(followingParams(true).get('expansions'), followingParams(false).get('expansions'))
  const user = { ...fixture, most_recent_post_id: '8' }
  const posts = new Map([
    [
      '8',
      {
        id: '8',
        author_id: '7',
        text: 'News',
        private: 'discard',
        referenced_posts: [{ id: '9', type: 'quoted' }],
      },
    ],
    ['9', { id: '9', text: 'Account deactivated', author_id: '42' }],
  ])
  assert.equal(profile(user, posts).latestPost, undefined)
  const cached = profile(user, posts, true)
  assert.deepEqual(cached.latestPost, {
    authorId: '7',
    text: 'News',
    references: [{ type: 'quoted', id: '9', authorId: '42', text: 'Account deactivated' }],
  })
  assert.equal(assessStatus(cached).evidence[0].source, 'quote')
  assert.equal(profile(user, new Map(), true).latestPost, undefined)
  posts.set('8', { id: '8', author_id: '7', text: 'Acquired by Example' })
  assert.equal(assessStatus(profile(user, posts, true)).evidence[0].source, 'unknown')
  assert.equal(progress({ accounts: [], cursors: ['p'] }).retainPosts, false)
  assert.equal(progress({ accounts: [], cursors: ['p'], retainPosts: true }).retainPosts, true)
})
