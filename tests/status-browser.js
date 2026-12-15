// Test the compiled UI entirely from fixtures. No app server, cookies or network.
import { chromium } from 'playwright-core'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const origin = 'http://127.0.0.1:39177'
const profiles = [
  { bio: 'Product studio. Acquired by Example.' },
  { bio: 'Founder of Other, acquired by Another.' },
  { bio: 'Account deactivated.' },
  {
    bio: 'A creative team',
    latestPost: {
      text: 'We have been acquired by Another. We are shutting down.',
      authorId: '4',
      references: [],
    },
  },
  {
    bio: 'News agency',
    latestPost: {
      text: 'News:',
      authorId: '5',
      references: [{ type: 'quoted', id: '99', text: 'We were acquired by Example' }],
    },
  },
  { bio: 'Account deactivated.' },
  { bio: 'A regular account.' },
].map((a, i) => ({
  id: String(i + 1),
  username: 'sample' + (i + 1),
  name: 'Example ' + (i + 1),
  posts: 40,
  ...a,
}))
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const ctx = await browser.newContext({ serviceWorkers: 'block' })
  const p = await ctx.newPage()
  p.setDefaultTimeout(4000)
  const errors = [],
    blocked = []
  p.on('pageerror', (e) => errors.push(e.message))
  const saved = {
    safe: ['6'],
    history: [],
    rules: { inactive: 180, rare: 2, none: true, muted: true, oneWay: false, keywords: '' },
  }
  await p.addInitScript((store) => localStorage.setItem('prune:v1:100', JSON.stringify(store)), saved)
  const data = {
    supportsPostEvidence: true,
    me: { id: '100', username: 'mock', name: 'Mock' },
    list: { synced: Date.now(), accounts: profiles },
  }
  await ctx.route('**/*', async (r) => {
    const req = r.request(),
      u = new URL(req.url())
    if (req.method() !== 'GET') {
      blocked.push(u.pathname)
      return r.abort()
    }
    if (u.origin === origin && u.pathname === '/api/session') return r.fulfill({ json: data })
    if (u.hostname === 'localhost' && u.pathname === '/review-widget')
      return r.fulfill({ contentType: 'text/html', body: '<p>Widget disabled for test</p>' })
    if (u.origin !== origin || /^\/(api|auth)\//.test(u.pathname)) {
      blocked.push(u.pathname)
      return r.abort()
    }
    const path = u.pathname === '/' ? '/index.html' : u.pathname
    return r.fulfill({
      body: await readFile('./dist' + path),
      contentType: path.endsWith('.js')
        ? 'text/javascript'
        : path.endsWith('.css')
          ? 'text/css'
          : path.endsWith('html')
            ? 'text/html'
            : 'application/octet-stream',
    })
  })
  const button = (name) => p.getByRole('button', { name, exact: true }).first()
  const dialog = p.locator('dialog')
  const go = () => p.locator('.tabs button').filter({ hasText: 'Status review' }).click()
  const count = async (n) => assert.equal(await p.locator('tbody tr').count(), n)
  const evidence = p.getByLabel('Evidence', { exact: true }),
    change = p.getByLabel('Change', { exact: true })
  await p.goto(origin)
  await go()
  await count(5)
  assert.match(
    await p.locator('.statusBar').innerText(),
    /7 bios · 2 latest posts with text · 2 with author and type/,
  )
  await change.selectOption('acquired')
  await evidence.selectOption('history')
  await count(1)
  await button('Start review').click()
  await dialog.locator('.statusDetails').waitFor()
  assert.match(await dialog.innerText(), /Possible career history/)
  assert.match(await dialog.innerText(), /Not saved: latest post text, author, post type/)
  assert.equal(await dialog.locator('mark').innerText(), 'acquired by')
  await button('Skip').click()
  await button('Done').click()
  await evidence.selectOption('reference')
  await count(1)
  await button('Review').click()
  assert.match(await dialog.innerText(), /referenced post/)
  await button('Close').click()
  await evidence.selectOption('own')
  await change.selectOption('both')
  await count(1)
  await button('Start review').click()
  assert.equal(await dialog.locator('mark').count(), 2)
  await button('Close').click()
  await button('Reset status').click()
  await evidence.selectOption('likely')
  await count(3)
  await change.selectOption('inactive')
  await count(1)
  assert.equal(await p.locator('tbody .person b').innerText(), 'Example 3')
  for (const width of [1280, 955, 820, 768, 390, 320]) {
    await p.setViewportSize({ width, height: 850 })
    assert.equal(
      await p.evaluate(() =>
        Array.from(document.querySelectorAll('.toolbar,.statusBar,.tabs,.tableCard'))
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => el.className)
          .join(','),
      ),
      '',
      'overflow at ' + width,
    )
  }
  await p.setViewportSize({ width: 1280, height: 800 })
  await button('Sync').click()
  assert.equal(await dialog.locator('input[type=checkbox]').isChecked(), false)
  await button('Close').click()
  data.readOnly = true
  data.list.accounts = profiles.map(({ latestPost, ...a }) => a)
  await p.reload()
  await go()
  await count(3)
  assert.match(await p.locator('.statusBar').innerText(), /No post text saved/)
  await button('Start review').click()
  assert.equal(await dialog.getByRole('button', { name: 'Unfollow' }).count(), 0)
  assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('prune:v1:100'))), saved)
  assert.deepEqual(errors, [])
  assert.deepEqual(blocked, [])
  console.log(
    'PASS: fixture-only status tab, source and change filters, excerpts, protected exclusion, skip, read-only, opt-in default and responsive layout. No network or write requests.',
  )
} finally {
  await browser.close()
}
