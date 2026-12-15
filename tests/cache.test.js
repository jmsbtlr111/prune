import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { mkdtemp, writeFile, readFile, stat, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

async function fixture(t) {
  const home = await mkdtemp(join(tmpdir(), 'prune-mock-'))
  const address = createServer().listen(0, '127.0.0.1')
  await once(address, 'listening')
  const port = address.address().port
  await new Promise((r) => address.close(r))
  const origin = `http://127.0.0.1:${port}`
  let child,
    cookie = '',
    account = '1'
  const plan = (settings = {}) =>
    writeFile(join(home, 'plan.json'), JSON.stringify({ id: account, ...settings }))
  const pages = async () =>
    (await readFile(join(home, 'pages'), 'utf8')).trim().split('\n').filter(Boolean)
  const file = join(home, '.prune', 'following', '1.json')
  const stop = async () => {
    if (!child || child.exitCode !== null || child.signalCode) return
    const exited = once(child, 'exit')
    child.kill('SIGKILL')
    await exited
  }
  const start = async () => {
    child = fork(new URL('./mock-server.js', import.meta.url), [], {
      silent: true,
      env: { HOME: home, PRUNE_MOCK_HOME: home, PORT: String(port) },
    })
    child.stderr.pipe(process.stderr)
    await once(child.stdout, 'data', { signal: AbortSignal.timeout(5000) })
  }
  t.after(async () => {
    await stop()
    await rm(home, { recursive: true, force: true })
  })
  await writeFile(join(home, 'pages'), '')
  await start()
  async function request(path, method = 'GET', body) {
    const response = await fetch(origin + path, {
      method,
      redirect: 'manual',
      headers: {
        origin,
        cookie,
        'X-Prune': '1',
        'X-Account': account,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    })
    const next = response.headers.get('set-cookie')
    if (next) cookie = next.split(';')[0]
    return response
  }
  async function login(id = '1') {
    account = id
    await plan()
    const auth = await (await request('/auth/start', 'POST', { client: 'mock-client' })).json()
    const state = new URL(auth.url).searchParams.get('state')
    const res = await request(`/auth/callback?state=${state}&code=mock-authorization-code`)
    assert.equal(res.headers.get('location'), '/')
    return state
  }
  const session = async () => (await request('/api/session')).json()
  const sync = (mode = 'sync', synced) => request('/api/sync', 'POST', { mode, synced })
  return { file, start, stop, pages, plan, login, session, sync, request }
}
const ids = (list) => list.accounts.map((a) => a.id)

test('completed list survives reload, reauthentication and server restart; accounts and secrets are isolated', async (t) => {
  const f = await fixture(t)
  const state = await f.login()
  assert.equal((await f.session()).list, undefined)
  assert.deepEqual(await f.pages(), [])
  const list = await (await f.sync()).json()
  assert.deepEqual(ids(list), ['10', '11', '12'])
  assert.deepEqual((await f.session()).list, list)
  assert.deepEqual((await f.session()).list, list)
  const raw = await readFile(f.file, 'utf8')
  assert.deepEqual(Object.keys(JSON.parse(raw)).sort(), ['accountId', 'list', 'version'])
  assert.doesNotMatch(
    raw,
    /secret|Bearer|mock-client|authorization-code|must-not-persist|reader|verifier/i,
  )
  assert.ok(!raw.includes(state))
  assert.equal((await stat(f.file)).mode & 0o777, 0o600)
  await f.stop()
  await f.start()
  assert.equal((await f.session()).me, undefined)
  assert.equal((await f.sync()).status, 401)
  await f.login('2')
  assert.equal((await f.session()).list, undefined)
  await f.login()
  assert.deepEqual((await f.session()).list, list)
  assert.equal((await f.sync()).status, 409) // stale tab
  await f.plan({ rejectDelete: true })
  assert.equal((await f.request('/api/following/10', 'DELETE')).status, 502)
  assert.deepEqual((await f.session()).list, list)
  await f.plan()
  assert.equal((await f.request('/api/following/10', 'DELETE')).status, 200)
  await f.request('/api/disconnect', 'POST')
  await f.login()
  assert.deepEqual(ids((await f.session()).list), ['11', '12'])
  assert.deepEqual(await f.pages(), ['first', 'second', 'third'])
})

test('402 on page three preserves the prior snapshot and both pages; explicit resume requests only page three', async (t) => {
  const f = await fixture(t)
  await f.login()
  const list = await (await f.sync()).json()
  await f.plan({ start: 20, stop: 'third', status: 402 })
  assert.equal((await f.sync('sync', list.synced)).status, 402)
  const local = await f.session()
  assert.equal(local.progress.pages, 2)
  assert.equal(local.progress.count, 2)
  assert.deepEqual(local.list, list)
  await f.stop()
  await f.start()
  await f.login()
  assert.deepEqual((await f.session()).progress, local.progress)
  assert.equal((await f.sync('sync', list.synced)).status, 409)
  await f.plan({ start: 20 })
  const complete = await (await f.sync('resume', list.synced)).json()
  assert.deepEqual(ids(complete), ['20', '21', '22'])
  assert.equal((await f.session()).progress, undefined)
  assert.deepEqual(await f.pages(), ['first', 'second', 'third', 'first', 'second', 'third', 'third'])
})

test('server killed during page two: page one is durable and only the in-flight page is retried before page three', async (t) => {
  const f = await fixture(t)
  await f.login()
  await f.plan({ stop: 'second', status: 'hang' })
  const interrupted = f.sync().catch(() => null)
  for (let i = 0; i < 150 && (await f.pages()).length < 2; i++) await sleep(20)
  assert.deepEqual(await f.pages(), ['first', 'second'])
  assert.equal((await f.sync()).status, 409)
  await f.stop()
  await interrupted
  await f.start()
  await f.login()
  const local = await f.session()
  assert.equal(local.list, undefined)
  assert.equal(local.progress.pages, 1)
  const resumed = await (await f.sync('resume')).json()
  assert.deepEqual(ids(resumed), ['10', '11', '12'])
  assert.deepEqual(await f.pages(), ['first', 'second', 'second', 'third'])
})

test('expired cursor and malformed data do not trigger page one; start over requires explicit restart', async (t) => {
  const f = await fixture(t)
  await f.login()
  await f.plan({ stop: 'second', status: 400 })
  assert.equal((await f.sync()).status, 400)
  assert.equal((await f.sync('resume')).status, 400)
  await f.plan({ stop: 'second', status: 'invalid' })
  assert.equal((await f.sync('resume')).status, 502)
  assert.equal((await f.session()).progress.count, 1)
  assert.deepEqual(await f.pages(), ['first', 'second', 'second', 'second'])
  await f.plan()
  assert.equal((await f.sync('restart')).status, 200)
  assert.deepEqual((await f.pages()).slice(-3), ['first', 'second', 'third'])
})

test('no committed first page: failure keeps previous list and waits for explicit sync', async (t) => {
  const f = await fixture(t)
  await f.login()
  const list = await (await f.sync()).json()
  await f.plan({ stop: 'first', status: 402 })
  assert.equal((await f.sync('sync', list.synced)).status, 402)
  assert.deepEqual((await f.session()).list, list)
  assert.equal((await f.session()).progress, undefined)
  assert.deepEqual(await f.pages(), ['first', 'second', 'third', 'first'])
  await f.plan()
  assert.equal((await f.sync('sync', list.synced)).status, 200)
  assert.deepEqual((await f.pages()).slice(-3), ['first', 'second', 'third'])
})
