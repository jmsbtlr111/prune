// Run with npm run dev already running, on a machine with Google Chrome installed.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const home = await mkdtemp(join(tmpdir(), 'prune-browser-test-'))
const url = `http://127.0.0.1:${process.env.PORT || 3000}`
const launch = async () => {
  const ctx = await chromium.launchPersistentContext(home, { channel: 'chrome', headless: true })
  await ctx.route('**/*', (route) =>
    new URL(route.request().url()).origin === url ? route.continue() : route.abort(),
  )
  return ctx
}
let browser = await launch()
try {
  let p = await browser.newPage()
  p.setDefaultTimeout(3000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e))
  const button = (name, parent = p) => parent.getByRole('button', { name, exact: true }).first().click()
  let modal = p.locator('dialog')
  const expectText = async (sel, text) =>
    assert.equal((await p.locator(sel).first().textContent()).trim(), text)
  await p.goto(url)
  await expectText('.metric1 strong', '342')
  await button('Connect X')
  await modal.locator('code').waitFor()
  await button('Close')
  await p.getByRole('checkbox', { name: 'Select Launchpad' }).check()
  await button('Review (1)')
  await expectText('.profile b', 'Launchpad')
  await button('Close')
  await button('Start review')
  await button('Skip', modal)
  await expectText('.profile b', 'Launchpad')
  await button('Close')
  await p.getByRole('checkbox', { name: 'Select page' }).click()
  await button('Select all 342')
  await button('Review selected')
  await button('Protect', modal)
  await button('Unfollow', modal)
  await expectText('.profile b', 'Sophie Chen')
  await button('Close')
  await expectText('.metric0 strong', '1,997')
  await expectText('.metric1 strong', '340')
  await p.reload()
  await expectText('.metric1 strong', '340')
  await button('History')
  await expectText('.person b', 'Launchpad')
  await button('Protected')
  await expectText('.person b', 'Alex Morgan')
  await button('Unprotect')
  await button('Following')
  await button('Unfollow')
  await button('Cancel')
  await expectText('.metric1 strong', '341')
  await button('Audit rules')
  await modal.locator('input[type=checkbox]').first().uncheck()
  await modal.locator('.primary').click()
  await button('Filters')
  await modal.locator('select').first().selectOption('muted')
  await button('Apply filters')
  await expectText('.person b', 'Crypto Pulse')
  await button('Clear filters')
  await p.locator('input[type=search]').fill('Sophie')
  await p.getByText('No matching accounts').waitFor()
  await button('Clear search and filters')
  await button('Next page')
  await button('Previous page')
  await button('Demo mode')
  await button('Reset demo')
  await expectText('.metric1 strong', '342')
  for (const width of [320, 375, 390, 530, 650, 768, 820, 900, 1055, 1280, 1440]) {
    await p.setViewportSize({ width, height: 790 })
    const overflow = await p.evaluate(() =>
      Array.from(document.querySelectorAll('body,.tableCard,.metric,.actions>div,.toolbar,.heading'))
        .filter((el) => el.scrollWidth > el.clientWidth + 1)
        .map((el) => el.className),
    )
    if (overflow.length) console.log('Overflow', width, overflow)
  }
  await p.setViewportSize({ width: 375, height: 730 })
  await button('Start review')
  await button('Unfollow', modal)
  await expectText('.profile b', 'Launchpad')
  await button('Close')
  const data = { id: '1', username: 'testuser', name: 'Test', total: 1 }
  let writes = 0,
    syncs = 0
  await p.route('**/api/session', (r) => r.fulfill({ json: { me: data } }))
  const syncedList = {
    accounts: [{ id: '55', name: 'Mock Profile', username: 'mock', muted: true }],
    synced: Date.now(),
  }
  await p.route('**/api/sync', (r) => {
    syncs++
    assert.equal(r.request().postDataJSON().mode, 'sync')
    return r.fulfill({ json: syncedList })
  })
  await p.reload()
  await button('Sync following', modal)
  await modal.waitFor({ state: 'detached' })
  await expectText('.metric1 strong', '1')
  assert.equal(syncs, 1)
  await browser.close()
  browser = await launch()
  p = await browser.newPage()
  p.setDefaultTimeout(3500)
  p.on('pageerror', (e) => errors.push(e))
  modal = p.locator('dialog')
  await p.route('**/api/sync', (r) => {
    syncs++
    return r.abort()
  })
  await p.route('**/api/session', (r) => r.fulfill({ json: {} }))
  await p.goto(url)
  await p.getByText(/Local copy/).waitFor()
  await expectText('.person b', 'Mock Profile')
  await button('Start review')
  assert.equal(await modal.getByRole('button', { name: 'Unfollow' }).count(), 0)
  await button('Close')
  await p.route('**/api/session', (r) => r.fulfill({ json: { me: data, list: syncedList } }))
  await p.reload()
  await expectText('.person b', 'Mock Profile')
  await button('Sync')
  await button('Close')
  assert.equal(syncs, 1)
  await p.route('**/api/following/*', (r) => {
    assert.equal(r.request().method(), 'DELETE')
    assert.equal(r.request().url(), url + '/api/following/55')
    writes++
    return r.fulfill(
      writes === 1 ? { status: 429, json: { error: 'Rate limited' } } : { json: { ok: true } },
    )
  })
  await button('Unfollow')
  await button('Cancel')
  assert.equal(writes, 0)
  await button('Start review')
  await button('Unfollow', modal)
  await expectText('[role=alert]', 'Rate limited')
  await expectText('.metric1 strong', '1')
  await button('Unfollow', modal)
  await button('Done')
  assert.equal(writes, 2)
  await expectText('.metric1 strong', '0')
  await p.route('**/api/session', (r) => r.fulfill({ json: {} }))
  await p.reload()
  await p.getByText(/Local copy/).waitFor()
  await expectText('.metric0 strong', '0')
  assert.equal(syncs, 1)
  const pending = { count: 1000, pages: 1, started: Date.now() }
  await p.route('**/api/session', (r) => r.fulfill({ json: { me: data, progress: pending } }))
  let resumed = 0
  await p.route('**/api/sync', (r) => {
    resumed++
    assert.deepEqual(r.request().postDataJSON(), { mode: 'resume' })
    return r.fulfill({ json: syncedList })
  })
  await p.reload()
  await modal.getByText(/Sync paused/).waitFor()
  assert.equal(resumed, 0)
  await button('Resume sync', modal)
  await modal.waitFor({ state: 'detached' })
  assert.equal(resumed, 1)
  await expectText('.person b', 'Mock Profile')
  assert.deepEqual(errors, [])
  console.log('Demo and mocked X flows passed')
} finally {
  await browser.close()
  await rm(home, { recursive: true, force: true })
}
