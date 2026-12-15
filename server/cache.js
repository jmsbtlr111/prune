import { mkdir, open, readFile, rename, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { failure } from './x.js'

const directory = join(homedir(), '.prune', 'following')
const fileFor = (id) => {
  if (!/^\d+$/.test(id)) throw failure(400, 'Invalid account ID.')
  return join(directory, `${id}.json`)
}

export async function readCache(id) {
  const file = fileFor(id)
  try {
    const data = JSON.parse(await readFile(file, 'utf8'))
    const { list, pending } = data
    if (
      data.version !== 1 ||
      data.accountId !== id ||
      (!list && !pending) ||
      (list && (!Array.isArray(list.accounts) || !Number.isFinite(list.synced))) ||
      (pending &&
        (!Array.isArray(pending.accounts) ||
          !Array.isArray(pending.cursors) ||
          !pending.cursors.length ||
          pending.cursors.some((c) => typeof c !== 'string' || !c)))
    ) {
      throw Error('Invalid snapshot')
    }
    return { list, pending }
  } catch (err) {
    if (err.code === 'ENOENT') return {}
    throw failure(
      500,
      'Cannot read the local following file. Check its contents and permissions. No refresh was started.',
    )
  }
}

export function progress(pending) {
  if (pending)
    return {
      count: pending.accounts.length,
      pages: pending.cursors.length,
      started: pending.started,
      retainPosts: pending.retainPosts === true,
    }
}

// Check write access before calling X. Each rename commits a whole page together
// with its next-page cursor, keeping the last finished list separate until done.
export async function updateCache(id, work) {
  const file = fileFor(id)
  const data = await readCache(id)
  const temp = `${file}.${process.pid}.tmp`
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 })
    await rm(temp, { force: true })
    const probe = await open(temp, 'wx', 0o600)
    await probe.close()
    await rm(temp)
  } catch {
    throw failure(500, 'Cannot write to ~/.prune/following. No X request was made.')
  }
  // Only normalized following data and non-authorizing pagination metadata.
  // Neither the OAuth session nor the raw API response belongs in this file.
  async function commit(list, pending, removing = false) {
    try {
      const handle = await open(temp, 'wx', 0o600)
      try {
        await handle.writeFile(JSON.stringify({ version: 1, accountId: id, list, pending }))
        await handle.sync()
      } finally {
        await handle.close()
      }
      await rename(temp, file)
    } catch {
      throw failure(
        500,
        removing
          ? 'X confirmed the unfollow, but the local file could not be updated. Do not repeat the unfollow.'
          : 'Could not save this page. Check disk space. The unsaved page may be charged again on retry.',
      )
    }
  }
  try {
    return await work(data, commit)
  } finally {
    await rm(temp, { force: true })
  }
}
