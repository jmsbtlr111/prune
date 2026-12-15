import { spawnSync } from 'node:child_process'

// The account labels distinguish a complete native setup from a web client
// whose secret was deleted. Never combine Keychain, environment or form values.
const entries = {
  native: ['prune.x.client-id', 'Prune Native'],
  web: ['prune.x.client-id', 'Prune Web'],
  secret: ['prune.x.client-secret', 'Prune Web'],
}
const unavailable = 'Cannot access Prune’s Keychain items. Unlock your login keychain and check access.'
const invalid = 'Invalid or incomplete Prune app credentials. Check the setup instructions.'
export const validClient = (value) => typeof value === 'string' && /^[\w.=-]{5,250}$/.test(value)

export function keychain(run = spawnSync) {
  function command(action, entry, prompt = false) {
    const [service, account] = entries[entry]
    const args = [action + '-generic-password', '-s', service, '-a', account]
    if (prompt) {
      // Empty trusted-app path: do not grant every invocation of security
      // silent access. A final -w (no argument) prompts on the user's TTY.
      args.push('-T', '', '-w')
    } else if (action === 'find') args.push('-w')
    const result = run('/usr/bin/security', args, {
      encoding: 'utf8',
      stdio: prompt ? 'inherit' : ['ignore', 'pipe', 'ignore'],
      shell: false,
    })
    // errSecItemNotFound (-25300) is exit status 44. Do not confuse denied
    // access, cancellation or command failures with an unconfigured Mac.
    if (!result.error && result.status === 44 && !prompt) return null
    if (result.error || result.status !== 0) throw Error(unavailable)
    if (action === 'find') return result.stdout.replace(/\r?\n$/, '')
  }
  function read() {
    const native = command('find', 'native')
    const web = command('find', 'web')
    const secret = command('find', 'secret')
    if (native === null && web === null && secret === null) return null
    if (validClient(native) && web === null && secret === null) return { clientId: native }
    if (native === null && validClient(web) && secret && !/\s/.test(secret))
      return { clientId: web, secret }
    throw Error(invalid)
  }
  function save(type, print) {
    if (type !== 'native' && type !== 'web') throw Error('Choose native or web.')
    if (read())
      throw Error('App credentials already exist. Remove them explicitly before replacing them.')
    print('Enter the X OAuth 2.0 Client ID at the hidden password prompt. Repeat if prompted.')
    command('add', type, true)
    if (type === 'web') {
      print('Enter the X OAuth 2.0 Client Secret at the hidden password prompt. Repeat if prompted.')
      command('add', 'secret', true)
    }
  }
  // Unlike the CLI, the browser never supplies a secret. Read it from the
  // local Mac's hidden prompt for confidential clients only.
  function saveFromUI(type, clientId) {
    if (!validClient(clientId) || !['native', 'web'].includes(type)) throw Error(invalid)
    if (read()) throw Error('App credentials already exist. Restart Prune to load them.')
    let secret
    if (type === 'web') {
      const dialog = run(
        '/usr/bin/osascript',
        [
          '-e',
          'text returned of (display dialog "Enter your X OAuth 2.0 Client Secret for this Web App. Do not enter your X password." with title "Prune — Save to Keychain" default answer "" with hidden answer buttons {"Cancel", "Save"} default button "Save" cancel button "Cancel")',
        ],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], shell: false, timeout: 120000 },
      )
      if (dialog.error || dialog.status !== 0)
        throw Error('Secret entry cancelled or unavailable. Nothing saved.')
      secret = dialog.stdout.replace(/\r?\n$/, '')
      if (!secret || /\s/.test(secret) || secret.length > 512)
        throw Error('Enter a valid Web App client secret.')
    }
    function add(entry, value) {
      const [service, account] = entries[entry]
      // Hex keeps input out of the command syntax. Pass it via a private pipe,
      // never through the shell, arguments, environment or a temporary file.
      const result = run('/usr/bin/security', ['-i'], {
        input: `add-generic-password -s ${service} -a "${account}" -T "" -X ${Buffer.from(value).toString('hex')}\n`,
        stdio: ['pipe', 'ignore', 'ignore'],
        shell: false,
      })
      // Interactive security can exit successfully even after a failed command.
      if (result.error || result.status !== 0 || command('find', entry) !== value)
        throw Error('Could not verify the Keychain entry. Check Keychain Access before retrying.')
    }
    // The web label prevents a partial pair being mistaken for a native app.
    add(type, clientId)
    if (type === 'web') add('secret', secret)
    return { clientId, ...(secret ? { secret } : {}), source: 'macOS Keychain' }
  }
  function remove() {
    for (const name of Object.keys(entries)) command('delete', name)
  }
  return { read, save, remove, saveFromUI }
}

export function loadAppCredentials(env = process.env, platform = process.platform, store = keychain()) {
  if (platform === 'darwin' && env.PRUNE_KEYCHAIN !== 'off') {
    const credentials = store.read()
    if (credentials) return { ...credentials, source: 'macOS Keychain' }
  }
  const { X_CLIENT_ID: clientId, X_CLIENT_SECRET: secret } = env
  if (!clientId && !secret) return {}
  if (!validClient(clientId) || (secret && /\s/.test(secret))) throw Error(invalid)
  return { clientId, secret, source: 'environment' }
}
