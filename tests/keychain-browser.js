// Static build and entirely simulated responses: no Keychain, X, or app server access.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { readFile } from 'node:fs/promises'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const origin = 'http://127.0.0.1:39177'
try {
  for (const type of ['native', 'web']) {
    const ctx = await browser.newContext({
      serviceWorkers: 'block',
      viewport: { width: type === 'native' ? 390 : 1200, height: 800 },
    })
    const page = await ctx.newPage()
    page.setDefaultTimeout(4000)
    const writes = [],
      errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await ctx.route('**/*', async (r) => {
      const request = r.request(),
        url = new URL(request.url())
      if (url.origin !== origin) {
        errors.push('external navigation')
        return r.abort()
      }
      if (request.method() !== 'GET') {
        writes.push([url.pathname, request.postDataJSON()])
        if (url.pathname !== '/api/keychain') return r.abort()
        if (writes.length === 1)
          return r.fulfill({ status: 400, json: { error: 'Simulated cancellation' } })
        return r.fulfill({ json: { credentialSource: 'macOS Keychain' } })
      }
      if (url.pathname === '/api/session')
        return r.fulfill({
          json: { canSaveApp: true, configured: false, callback: origin + '/auth/callback' },
        })
      const path = url.pathname === '/' ? '/index.html' : url.pathname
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
    await page.goto(origin)
    const button = (name) => page.getByRole('button', { name, exact: true }).first()
    await button('Connect X').click()
    await page.getByLabel('App type').selectOption(type)
    const id = 'fixture-client-id'
    await page.getByPlaceholder('Public OAuth 2.0 Client ID').fill(id)
    if (type === 'web') assert.ok(await button('Continue to X').isDisabled())
    await button('Save to Keychain').click()
    await page.getByText('Simulated cancellation').waitFor()
    await button('Save to Keychain').click()
    await page.getByText(/credentials loaded from macOS Keychain/).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Save to Keychain' }).count(), 0)
    assert.ok(await button('Continue to X').isEnabled())
    assert.deepEqual(writes, Array(2).fill(['/api/keychain', { type, clientId: id }]))
    assert.ok(
      !(await page.evaluate(
        (v) => JSON.stringify(localStorage).includes(v) || JSON.stringify(sessionStorage).includes(v),
        id,
      )),
    )
    assert.deepEqual(errors, [])
    await ctx.close()
  }
  console.log(
    'PASS: native and web save, retry, immediate use; no sign-in, external traffic or browser persistence.',
  )
} finally {
  await browser.close()
}
