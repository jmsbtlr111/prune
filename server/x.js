import { createHash, randomBytes } from 'node:crypto'

export const nonce = () => randomBytes(32).toString('base64url')
export const failure = (status, message) => Object.assign(new Error(message), { status })

export function authorization(client, callback) {
  const verifier = nonce(),
    state = nonce()
  const query = new URLSearchParams({
    client_id: client,
    redirect_uri: callback,
    response_type: 'code',
    scope: 'tweet.read users.read follows.read follows.write',
    state,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  })
  return { verifier, state, url: `https://x.com/i/oauth2/authorize?${query}` }
}

async function request(path, init) {
  const response = await fetch('https://api.x.com/2/' + path, {
    ...init,
    signal: AbortSignal.timeout(30000),
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok || (body.errors?.length && !body.data)) {
    const status = response.ok ? 502 : response.status
    const messages = {
      401: 'Authorization expired. Disconnect and reconnect to X.',
      402: 'Check your X API credit balance in the Developer Console.',
      403: 'X denied access. Check your app permissions and API access.',
      429: 'X’s rate limit was reached. Wait before trying again.',
    }
    throw failure(
      status,
      messages[status] || `X could not complete the request (${status}). Try again later.`,
    )
  }
  return body
}

export async function login({ client, verifier }, secret, callback, code) {
  const headers = {}
  const body = new URLSearchParams({
    code,
    grant_type: 'authorization_code',
    redirect_uri: callback,
    code_verifier: verifier,
  })
  if (secret) headers.Authorization = `Basic ${Buffer.from(`${client}:${secret}`).toString('base64')}`
  else body.set('client_id', client)
  const token = await request('oauth2/token', { method: 'POST', headers, body })
  if (!token.access_token) throw failure(401, 'Missing access token')
  const auth = { Authorization: `Bearer ${token.access_token}` }
  const { data } = await request('users/me?user.fields=public_metrics,profile_image_url', {
    headers: auth,
  })
  if (!/^\d+$/.test(data?.id)) throw failure(502, 'Missing X account ID')
  return {
    auth,
    me: {
      id: data.id,
      username: data.username,
      name: data.name,
      avatar: data.profile_image_url,
      total: data.public_metrics?.following_count,
    },
    expires: Date.now() + Math.min(token.expires_in || 7200, 7200) * 1000,
  }
}

// No extra lookups: only normalize fields actually present on this following page.
function postEvidence(post, posts) {
  const refs = post.referenced_posts ?? post.referenced_tweets
  const references = Array.isArray(refs)
    ? refs.map((ref) => {
        const target = posts.get(ref?.id)
        return {
          type: ref?.type ?? 'unknown',
          id: ref?.id,
          text: target?.text,
          authorId: target?.author_id,
        }
      })
    : undefined
  return { text: post.text, authorId: post.author_id, references }
}

export function profile(user, posts, retainPosts = false) {
  const latest = user.most_recent_post_id
    ? posts.get(user.most_recent_post_id)
    : posts.get('by:' + user.id)
  const connections = user.connection_status
  return {
    id: user.id,
    name: user.name,
    username: user.username,
    bio: user.description,
    avatar: user.profile_image_url?.replace('_normal.', '_bigger.'),
    verified: user.verified,
    followers: user.public_metrics?.followers_count,
    posts: user.public_metrics?.tweet_count ?? user.public_metrics?.post_count,
    joined: user.created_at,
    last: latest?.created_at,
    recentId: latest?.id,
    ...(retainPosts && latest ? { latestPost: postEvidence(latest, posts) } : {}),
    muted: connections?.includes('muting'),
    mutual: connections?.includes('followed_by'),
  }
}

export function followingParams(retainPosts) {
  return new URLSearchParams({
    max_results: '1000',
    'user.fields': 'connection_status,created_at,description,profile_image_url,public_metrics,verified',
    expansions: 'most_recent_post_id',
    'post.fields': retainPosts ? 'author_id,created_at,text,referenced_posts' : 'author_id,created_at',
  })
}

export async function following(
  { auth, me },
  { pending, checkpoint, beforePage, retainPosts = false } = {},
) {
  // A resumed cursor must use the same field selection as its first page.
  if (pending) retainPosts = pending.retainPosts === true
  const params = followingParams(retainPosts)
  const users = new Map(pending?.accounts.map((a) => [a.id, a]))
  const removed = new Set(pending?.removed)
  const seen = new Set(pending?.cursors)
  const started = pending?.started ?? Date.now()
  let partial = pending?.partial ?? false
  let cursor = pending?.cursors.at(-1)
  do {
    beforePage?.()
    if (cursor) params.set('pagination_token', cursor)
    const page = await request(`users/${me.id}/following?${params}`, { headers: auth }).catch((err) => {
      if (cursor && err.status === 400)
        throw failure(
          400,
          'X rejected the saved page request. The cursor may have expired. Restarting fetches all pages again.',
        )
      throw err
    })
    // Reject broken responses rather than replacing a good snapshot with an empty list.
    const empty = page.data == null && page.meta?.result_count === 0
    if (!empty && (!Array.isArray(page.data) || page.data.some((user) => !/^\d+$/.test(user?.id))))
      throw failure(502, 'Invalid following page. The previous local list was not replaced.')
    const posts = new Map()
    for (const post of page.includes?.posts ?? page.includes?.tweets ?? []) {
      posts.set(post.id, post)
      // If X omits a user's most_recent_post_id, don't guess between several posts.
      const key = 'by:' + post.author_id
      if (post.author_id) posts.set(key, posts.has(key) ? undefined : post)
    }
    for (const user of page.data ?? [])
      if (!removed.has(user.id)) users.set(user.id, profile(user, posts, retainPosts))
    partial ||= Boolean(page.errors?.length)
    cursor = page.meta?.next_token
    if (seen.has(cursor)) throw failure(502, 'X returned a repeated page. Please try syncing later.')
    if (cursor) {
      if (typeof cursor !== 'string') throw failure(502, 'Invalid pagination cursor.')
      seen.add(cursor)
      await checkpoint?.({
        retainPosts,
        accounts: [...users.values()],
        partial,
        started,
        cursors: [...seen],
        removed: [...removed],
      })
    }
  } while (cursor)
  return { accounts: [...users.values()], synced: Date.now(), partial }
}

export async function unfollow(session, target) {
  if (!/^\d+$/.test(target) || !session.list?.accounts.some((a) => a.id === target)) {
    throw failure(400, 'This account is not in the synced following list.')
  }
  const { data } = await request(`users/${session.me.id}/following/${target}`, {
    method: 'DELETE',
    headers: session.auth,
  })
  if (data?.following !== false)
    throw failure(502, 'X did not confirm the unfollow. Sync to check the result.')
  session.list.accounts = session.list.accounts.filter((a) => a.id !== target)
}
