// Build first. A new loopback server and disposable browser; no real credentials,
// API calls, syncs or unfollows. Never connect to the user's running instance.
import assert from 'node:assert/strict'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { fork } from 'node:child_process'
import { chromium } from 'playwright-core'

const home = await mkdtemp(join(tmpdir(), 'prune-preview-'))
const listener = createServer().listen(0, '127.0.0.1')
await once(listener, 'listening')
const port = listener.address().port
await new Promise((r) => listener.close(r))
const origin = `http://127.0.0.1:${port}`
const widgets = `http://localhost:${port}`
const child = fork(new URL('./mock-server.js', import.meta.url), [], {
  silent: true,
  env: { PORT: String(port), HOME: home, PRUNE_MOCK_HOME: home },
})
const accounts = ['alpha', 'beta', 'gamma', 'delta', 'epsilon'].map((username, i) => ({
  id: String(i + 20),
  name: 'Test ' + username,
  username,
  bio: `Sample profile for @${username}.`,
  recentId: i === 1 ? undefined : String(i + 100),
  muted: true,
  last: '2025-01-01',
  posts: 25,
  followers: 432,
  mutual: false,
}))
const session = {
  me: { id: '99', name: 'Sample', username: 'test' },
  list: { accounts, synced: 1000000000000 },
}
const mock = `window.twttr={ready(callback){
  async function draw(value,node,options){
    if (!options.dnt) throw Error('missing privacy flag')
    if (value==='102') throw Error('nonpublic')
    if (value==='103') return undefined
    if (value==='104') return new Promise(()=>{})
    const result=document.createElement('article')
    result.textContent='Embedded '+value
    node.append(result)
    return result
  }
  callback({widgets:{createTweet:draw,createTimeline:(source,node,options)=>draw(source.screenName,node,options)}})
}}`
let browser
try {
  await once(child.stdout, 'data', { signal: AbortSignal.timeout(5000) })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const ctx = await browser.newContext({ serviceWorkers: 'block' })
  const p = await ctx.newPage()
  p.setDefaultTimeout(4200)
  const forbidden = [],
    errors = [],
    blocked = [],
    scripts = []
  let data = {},
    mode = 'mock'
  p.on('pageerror', (e) => errors.push(e.message))
  await ctx.route('**/*', async (route) => {
    const req = route.request(),
      url = new URL(req.url())
    if (
      req.method() !== 'GET' ||
      (/^\/(api|auth)\//.test(url.pathname) && url.pathname !== '/api/session')
    ) {
      forbidden.push(req.url())
      return route.abort()
    }
    if (url.origin === origin && url.pathname === '/api/session') return route.fulfill({ json: data })
    if (url.origin === origin || (url.origin === widgets && url.pathname === '/review-widget'))
      return route.continue()
    if (url.href === 'https://platform.x.com/widgets.js') {
      scripts.push(mode)
      if (mode === 'blocked') return route.abort()
      if (mode === 'official')
        return route.fulfill({
          contentType: 'application/javascript',
          body: await readFile(process.env.WIDGET_ASSETS + '/widgets.js'),
        })
      return route.fulfill({ contentType: 'application/javascript', body: mock })
    }
    if (
      mode === 'official' &&
      url.origin === 'https://platform.twitter.com' &&
      /^\/js\/(tweet|timeline)\.[a-z0-9]+\.js$/.test(url.pathname)
    ) {
      return route.fulfill({
        contentType: 'application/javascript',
        body: await readFile(process.env.WIDGET_ASSETS + '/' + url.pathname.split('/').at(-1)),
      })
    }
    if (
      mode === 'official' &&
      url.origin === 'https://platform.twitter.com' &&
      /^\/widgets\/widget_iframe\.[a-z0-9]+\.html$/.test(url.pathname)
    ) {
      return route.fulfill({
        contentType: 'text/html',
        body: await readFile(process.env.WIDGET_ASSETS + '/' + url.pathname.split('/').at(-1)),
      })
    }
    blocked.push(url)
    return route.abort()
  })
  const modal = p.locator('dialog')
  const button = (label, root = modal) => root.getByRole('button', { name: label, exact: true }).first()
  const start = () => button('Start review', p).click()
  const frame = modal.frameLocator('iframe')
  const text = async (value) => {
    await modal.locator('iframe.inserted').waitFor()
    assert.equal(await frame.locator('article').innerText(), 'Embedded ' + value)
  }
  const fallback = async (username) => {
    const link = modal.getByRole('link', { name: 'Open on X', exact: true })
    assert.equal(await link.getAttribute('href'), 'https://x.com/' + username)
    assert.equal(await link.getAttribute('target'), '_blank')
    assert.ok(await link.isVisible())
  }
  const unavailable = () => modal.getByText('Preview unavailable').waitFor()
  await p.goto(origin)
  await start()
  await modal.locator('.samplePreview').waitFor()
  await button('Skip').click()
  assert.equal(await modal.locator('.sampleAuthor b').innerText(), 'Launchpad')
  assert.equal(scripts.length, 0)
  data = session
  await p.goto(origin)
  await start()
  await text('100')
  await fallback('alpha')
  assert.equal(await modal.locator('iframe').evaluate((el) => el.contentDocument), null)
  assert.equal(await modal.getByRole('button', { name: 'Unfollow' }).count(), 1)
  const info = await modal.locator('.reviewInfo').boundingBox(),
    slot = await modal.locator('.widgetSlot').boundingBox()
  assert.ok(slot.x >= info.x + info.width)
  await button('Timeline').click()
  await text('alpha')
  await button('Post at sync').click()
  await text('100')
  await button('Skip').click()
  await text('beta')
  await fallback('beta')
  await button('Protect').click()
  await unavailable()
  await fallback('gamma')
  await button('Skip').click()
  await unavailable()
  await fallback('delta')
  await button('Skip').click()
  await modal.getByText('Loading X preview…').waitFor()
  await fallback('epsilon')
  await modal.getByText('Preview unavailable').waitFor({ timeout: 14500 })
  await button('Skip').click()
  await modal.getByText('Review complete').waitFor()
  assert.equal(await modal.locator('iframe').count(), 0)
  await button('Done').click()
  mode = 'blocked'
  await start()
  await unavailable()
  await fallback('alpha')
  mode = 'mock'
  await button('Retry preview').click()
  await text('100')
  for (const width of [320, 375, 410, 768, 825, 1024]) {
    await p.setViewportSize({ width, height: 720 })
    assert.equal(
      await modal.evaluate((el) => el.scrollWidth > el.clientWidth + 1),
      false,
      'overflow ' + width,
    )
    assert.ok(await button('Skip').isVisible())
  }
  await button('Close').click()
  data = {}
  await p.goto(origin)
  await start()
  await text('100')
  assert.equal(await modal.getByRole('button', { name: 'Unfollow' }).count(), 0)
  await button('Timeline').click()
  await text('alpha')
  await button('Skip').click()
  await text('gamma')
  await fallback('gamma')
  assert.ok(await button('Protect').isVisible())
  await button('Close').click()
  console.log(
    'PASS: isolated demo, post/profile, advancing, blocked/rejected/empty/timeout, retry, mobile and read-only cached review',
  )
  if (process.env.WIDGET_ASSETS) {
    mode = 'official'
    await start()
    const until = async (fn) => {
      for (let i = 0; i < 70 && !blocked.some(fn); i++) await p.waitForTimeout(50)
      assert.ok(blocked.some(fn), `No matching request among ${blocked.map((u) => u.pathname)}`)
    }
    await until((u) => u.pathname === '/embed/Tweet.html' && u.searchParams.get('id') === '100')
    await button('Skip').click()
    // beta was protected earlier; the next reviewable account is gamma.
    await button('Timeline').click()
    await until((u) => u.pathname.endsWith('/screen-name/gamma'))
    await fallback('gamma')
    await button('Close').click()
    console.log(
      'PASS: official static library initiated the correct post and profile widgets. All widget content requests were intercepted and blocked.',
    )
  }
  assert.deepEqual(forbidden, [])
  assert.deepEqual(errors, [])
  console.log('No write, sync or auth requests. No non-local network access allowed.')
} finally {
  await browser?.close()
  child.kill()
  await rm(home, { recursive: true, force: true })
}
