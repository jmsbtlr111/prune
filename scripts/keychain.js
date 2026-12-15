import { keychain } from '../server/keychain.js'

const [action, option, ...extra] = process.argv.slice(2)
const usage = `Prune OAuth app credentials (macOS)
  node scripts/keychain.js save          Native App: Client ID only
  node scripts/keychain.js save --web    Web App: Client ID and Client Secret
  node scripts/keychain.js status        Check saved configuration
  node scripts/keychain.js remove --confirm
Never supply credentials as command-line arguments.`

function main() {
  if (!action || action === '--help') return console.log(usage)
  if (process.platform !== 'darwin') throw Error('Keychain storage requires macOS.')
  if (extra.length) throw Error(usage)
  const store = keychain()
  if (action === 'status' && !option) {
    const config = store.read()
    console.log(
      config
        ? `Saved in Keychain: ${config.secret ? 'Web' : 'Native'} App.`
        : 'No Prune app credentials in Keychain.',
    )
    return
  }
  if (!process.stdin.isTTY || !process.stderr.isTTY) throw Error('Use an interactive terminal.')
  if (action === 'save' && (!option || option === '--web')) {
    store.save(option ? 'web' : 'native', console.log)
    console.log('Saved. Use the status command to verify the configuration.')
  } else if (action === 'remove' && option === '--confirm') {
    store.remove()
    console.log('Prune app entries removed. This does not revoke your X authorization.')
  } else throw Error(usage)
  console.log(
    'Changes take effect at the next Prune server start. Restarting ends any current X session.',
  )
}
try {
  main()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
