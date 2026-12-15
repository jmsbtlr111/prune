import express from 'express'
import { keychain, loadAppCredentials, validClient } from './keychain.js'
import { fileURLToPath } from 'node:url'
import { readCache, updateCache, progress } from './cache.js'
import { authorization, failure, following, login, nonce, unfollow } from './x.js'

const app = express(),
  sessions = new Map()
const port = Number(process.env.PORT || 3000)
const origin = `http://127.0.0.1:${port}`
const callback = origin + '/auth/callback'
// Only public configuration status crosses the browser boundary. If macOS
// denies a prompt, keep offline review available but do not start OAuth.
let credentials
try {
  credentials = loadAppCredentials()
} catch {
  credentials = {
    error: 'App credentials unavailable. Check Keychain access or configuration and restart Prune.',
  }
  console.warn(credentials.error)
}
const canSaveApp = () =>
  process.platform === 'darwin' &&
  process.env.PRUNE_KEYCHAIN !== 'off' &&
  !credentials.clientId &&
  !credentials.error
const purge = () => {
  for (const [key, s] of sessions) if (s.expires <= Date.now()) sessions.delete(key)
}
setInterval(purge, 60000).unref()

app.disable('x-powered-by')
app.use((req, res, next) => {
  if (![new URL(origin).host, `localhost:${port}`].includes(req.headers.host)) return res.sendStatus(403)
  // Keep third-party scripts off Prune's origin (127.0.0.1) and away from its
  // cookies, IndexedDB and DOM. Only this static wrapper is served on localhost.
  if (req.hostname === 'localhost' && req.method === 'GET' && req.path === '/review-widget') {
    res.set({
      'Content-Security-Policy': `frame-ancestors ${origin}; base-uri 'none'; object-src 'none'; script-src 'unsafe-inline' https://platform.x.com https://platform.twitter.com`,
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    })
    return res.sendFile(fileURLToPath(new URL('./review-widget.html', import.meta.url)))
  }
  if (req.hostname === 'localhost') return res.redirect(origin + req.originalUrl)
  res.set({
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'X-Content-Type-Options': 'nosniff',
  })
  next()
})
app.use(
  ['/api', '/auth'],
  (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (req.method !== 'GET' && (req.get('Origin') !== origin || req.get('X-Prune') !== '1'))
      return res.sendStatus(403)
    purge()
    req.key = req.get('Cookie')?.match(/(?:^|;\s*)prune=([\w-]+)/)?.[1]
    req.session = sessions.get(req.key)
    next()
  },
  express.json({ limit: '2kb' }),
)

function setSession(req, res, session) {
  sessions.delete(req.key)
  const key = nonce()
  sessions.set(key, session)
  res.cookie('prune', key, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: session.expires - Date.now(),
  })
}
app.get('/api/session', async (req, res) => {
  const me = req.session?.me
  const { list, pending } = me ? await readCache(me.id) : {}
  res.json({
    configured: Boolean(credentials.clientId),
    canSaveApp: canSaveApp(),
    credentialSource: credentials.source,
    credentialError: credentials.error,
    callback,
    me,
    list,
    progress: progress(pending),
    supportsPostEvidence: true,
  })
})
app.post('/api/keychain', (req, res) => {
  if (!canSaveApp())
    throw failure(409, 'Keychain setup is not available. Reload Prune to check the current settings.')
  const { type, clientId } = req.body || {}
  if (!['native', 'web'].includes(type) || !validClient(clientId) || Object.keys(req.body).length !== 2)
    throw failure(400, 'Enter only the public OAuth 2.0 Client ID and app type.')
  try {
    credentials = keychain().saveFromUI(type, clientId)
  } catch (error) {
    throw failure(400, error.message)
  }
  res.json({ credentialSource: credentials.source })
})
app.post('/auth/start', (req, res) => {
  if (credentials.error) throw failure(503, credentials.error)
  const client = credentials.clientId || req.body?.client
  if (!validClient(client)) throw failure(400, 'Enter your X OAuth 2.0 client ID.')
  const { url, verifier, state } = authorization(client, callback)
  setSession(req, res, {
    verifier,
    state,
    client,
    secret: credentials.secret,
    expires: Date.now() + 600000,
  })
  res.json({ url })
})
app.get('/auth/callback', async (req, res) => {
  const s = req.session
  if (!s?.state || s.state !== req.query.state) return res.redirect('/?auth=invalid')
  sessions.delete(req.key)
  if (typeof req.query.code !== 'string') return res.redirect('/?auth=cancelled')
  try {
    setSession(req, res, await login(s, s.secret, callback, req.query.code))
    res.redirect('/')
  } catch {
    res.redirect('/?auth=failed')
  }
})
app.post('/api/disconnect', (req, res) => {
  sessions.delete(req.key)
  res.clearCookie('prune', { path: '/' })
  res.json({ ok: true })
})
app.use('/api', (req, res, next) => {
  if (!req.session?.me || req.get('X-Account') !== req.session.me.id)
    throw failure(401, 'Session changed. Reload and reconnect to X.')
  next()
})
// Serialize changes across all browser sessions for the same account.
const busy = new Set()
async function exclusive(id, work) {
  if (busy.has(id)) throw failure(409, 'Another action is still in progress.')
  busy.add(id)
  try {
    return await work()
  } finally {
    busy.delete(id)
  }
}
app.post('/api/sync', async (req, res) => {
  const { id } = req.session.me
  const mode = req.body?.mode ?? 'sync'
  const completed = await exclusive(id, () =>
    updateCache(id, async ({ list, pending }, commit) => {
      if (pending ? !['resume', 'restart'].includes(mode) : mode !== 'sync')
        throw failure(409, 'Sync progress changed. Reload to review the saved data before continuing.')
      if (req.body?.synced !== list?.synced)
        throw failure(409, 'A newer list is already saved. Reload to use it without another sync.')
      const result = await following(req.session, {
        pending: mode === 'resume' ? pending : undefined,
        retainPosts: req.body?.retainPosts === true,
        checkpoint: (page) => commit(list, page),
        beforePage() {
          if (
            res.destroyed ||
            sessions.get(req.key) !== req.session ||
            req.session.expires <= Date.now()
          )
            throw failure(401, 'Sync stopped. Reconnect and resume the saved pages.')
        },
      })
      await commit(result)
      return result
    }),
  )
  res.json(completed)
})
app.delete('/api/following/:id', async (req, res) => {
  const { id } = req.session.me
  await exclusive(id, () =>
    updateCache(id, async ({ list, pending }, commit) => {
      await unfollow({ ...req.session, list }, req.params.id)
      if (pending) {
        pending.accounts = pending.accounts.filter((a) => a.id !== req.params.id)
        pending.removed = [...(pending.removed ?? []), req.params.id]
      }
      await commit(list, pending, true)
    }),
  )
  res.json({ ok: true })
})
app.use((err, req, res, next) => {
  res.status(err.status || 502).json({
    error: err.status
      ? err.message
      : 'Unable to reach X. Check your connection and sync to verify any changes.',
  })
})
if (process.argv.includes('--dev')) {
  const { createServer } = await import('vite')
  const vite = await createServer({ server: { middlewareMode: true, host: '127.0.0.1' } })
  app.use(vite.middlewares)
} else app.use(express.static('dist'))
app.listen(port, '127.0.0.1', () => console.log(`Prune is ready at ${origin}`))
