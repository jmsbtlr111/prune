import test from 'node:test'
import assert from 'node:assert/strict'
import { keychain, loadAppCredentials } from '../server/keychain.js'

// Capture commands, not real credentials. No test invokes the system Keychain.
const id = 'test-public-id',
  secret = 'test-confidential-secret'
function fixture() {
  const values = new Map(),
    calls = []
  const run = (executable, args, opts) => {
    calls.push({ executable, args, opts })
    const [verb, , service, , account] = args
    const key = service + ':' + account
    if (verb === 'add-generic-password') {
      values.set(key, service.endsWith('secret') ? secret : id)
      return { status: 0 }
    }
    if (!values.has(key)) return { status: 44 }
    if (verb === 'delete-generic-password') {
      values.delete(key)
      return { status: 0 }
    }
    assert.equal(verb, 'find-generic-password')
    return { status: 0, stdout: values.get(key) + '\n' }
  }
  return { store: keychain(run), values, calls }
}
const env = { X_CLIENT_ID: 'another-client-id', X_CLIENT_SECRET: 'unrelated-env-secret' }
test('public native setup does not inherit an environment secret', () => {
  const { store, values } = fixture()
  store.save('native', () => {})
  assert.equal(values.size, 1)
  assert.deepEqual(loadAppCredentials(env, 'darwin', store), { clientId: id, source: 'macOS Keychain' })
  assert.throws(() => store.save('web', () => {}), /already exist/)
})
test('web pair round trips with native hidden prompts, never in argv, shell or logs', () => {
  const { store, values, calls } = fixture()
  const output = []
  store.save('web', (s) => output.push(s))
  assert.deepEqual(loadAppCredentials(env, 'darwin', store), {
    clientId: id,
    secret,
    source: 'macOS Keychain',
  })
  values.set('other:App', 'unrelated')
  store.remove()
  assert.equal(store.read(), null)
  assert.equal(values.size, 1)
  assert.equal(calls.filter((c) => c.args[0] === 'add-generic-password').length, 2)
  for (const { executable, args, opts } of calls) {
    assert.equal(executable, '/usr/bin/security')
    assert.equal(opts.shell, false)
    if (args[0] === 'add-generic-password') {
      assert.deepEqual(args.slice(-3), ['-T', '', '-w'])
      assert.equal(opts.stdio, 'inherit')
    } else {
      assert.deepEqual(opts.stdio, ['ignore', 'pipe', 'ignore'])
    }
  }
  assert.doesNotMatch(
    JSON.stringify({ calls, output }),
    /test-public-id|test-confidential-secret|unrelated-env-secret/,
  )
})
test('missing entries use fallback; disabled and non-macOS modes never query Keychain', () => {
  const { store } = fixture()
  assert.deepEqual(loadAppCredentials({}, 'darwin', store), {})
  assert.equal(loadAppCredentials(env, 'darwin', store).source, 'environment')
  const forbidden = { read: () => assert.fail('unexpected lookup') }
  assert.deepEqual(loadAppCredentials({}, 'linux', forbidden), {})
  assert.deepEqual(loadAppCredentials({ PRUNE_KEYCHAIN: 'off' }, 'darwin', forbidden), {})
})
test('partial, malformed, and conflicting items block login instead of mixing sources', () => {
  const { store, values } = fixture()
  values.set('prune.x.client-id:Prune Web', id)
  assert.throws(() => loadAppCredentials(env, 'darwin', store), /incomplete/)
  values.set('prune.x.client-secret:Prune Web', secret)
  values.set('prune.x.client-id:Prune Native', id)
  assert.throws(() => loadAppCredentials(env, 'darwin', store), /incomplete/)
  values.clear()
  values.set('prune.x.client-id:Prune Native', 'bad id')
  assert.throws(() => loadAppCredentials(env, 'darwin', store), /incomplete/)
})
test('cancellation and denied access never surface tool output or fall back', () => {
  const store = keychain(() => ({ status: 1, stderr: secret, stdout: id }))
  assert.throws(
    () => loadAppCredentials(env, 'darwin', store),
    (err) =>
      err.message.includes('Cannot access') &&
      !err.message.includes(secret) &&
      !err.message.includes(id),
  )
})

function uiFixture({ cancel = false, drop = false } = {}) {
  const values = new Map()
  const store = keychain((cmd, args, options) => {
    assert.equal(options.shell, false)
    assert.ok(!args.join(' ').includes(secret))
    if (cmd === '/usr/bin/osascript') return { status: cancel ? 1 : 0, stdout: secret + '\n' }
    assert.equal(cmd, '/usr/bin/security')
    if (args[0] === 'find-generic-password') {
      const item = values.get(args[2] + ':' + args[4])
      return item ? { status: 0, stdout: item + '\n' } : { status: 44 }
    }
    assert.deepEqual(args, ['-i'])
    assert.deepEqual(options.stdio, ['pipe', 'ignore', 'ignore'])
    const [, service, account, hex] = options.input.match(
      /^add-generic-password -s (\S+) -a "(Prune (?:Native|Web))" -T "" -X ([0-9a-f]+)\n$/,
    )
    if (!drop) values.set(service + ':' + account, Buffer.from(hex, 'hex').toString())
    return { status: 0 }
  })
  return { store, values }
}
test('UI saves and verifies native or web settings; rejects attempts to overwrite', () => {
  for (const type of ['native', 'web']) {
    const { store, values } = uiFixture()
    const saved = store.saveFromUI(type, id)
    assert.equal(saved.clientId, id)
    assert.equal(saved.secret, type === 'web' ? secret : undefined)
    assert.equal(values.size, type === 'web' ? 2 : 1)
    assert.deepEqual(loadAppCredentials({}, 'darwin', store), saved)
    assert.throws(() => store.saveFromUI(type, 'other-id'), /already exist/)
  }
})
test('cancelled secret prompt, invalid input, and failed read-back do not report success', () => {
  const { store, values } = uiFixture({ cancel: true })
  assert.throws(() => store.saveFromUI('web', id), /cancelled/)
  assert.throws(() => store.saveFromUI('native', 'client\ninvalid'), /Invalid/)
  assert.throws(() => store.saveFromUI('unknown', id), /Invalid/)
  assert.equal(values.size, 0)
  assert.throws(() => uiFixture({ drop: true }).store.saveFromUI('native', id), /verify/)
})
