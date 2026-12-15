// Read-only aggregate diagnostics. No identifiers, account text or session data in output.
import { homedir } from 'node:os'
import { join } from 'node:path'
import { readFile, readdir } from 'node:fs/promises'
import { assessStatus, statusCandidates, statusKinds, statusSources } from '../src/status.js'
const directory = join(homedir(), '.prune', 'following')
for (const file of await readdir(directory, { withFileTypes: true })) {
  if (!file.isFile() || !/^\d+\.json$/.test(file.name)) continue
  const { list } = JSON.parse(await readFile(join(directory, file.name), 'utf8'))
  if (!list) continue
  const rows = list.accounts.map((a) => ({ ...a, status: assessStatus(a) }))
  const matches = statusCandidates(rows)
  const countBy = (filters, fn) =>
    Object.fromEntries(
      Object.keys(filters)
        .filter(Boolean)
        .map((key) => [key, fn(key).length]),
    )
  console.log({
    total: rows.length,
    bios: rows.filter((a) => a.bio?.trim()).length,
    postText: rows.filter((a) => a.status.hasText).length,
    candidates: matches.length,
    kinds: countBy(statusKinds, (k) => statusCandidates(rows, k)),
    sources: countBy(statusSources, (k) => statusCandidates(rows, '', k)),
    bestEvidence: ['context', 'possible', 'direct'].map((label, level) => [
      label,
      matches.filter((a) => a.lead.level === level).length,
    ]),
  })
}
