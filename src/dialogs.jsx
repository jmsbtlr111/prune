import React, { useEffect, useState } from 'react'
import {
  ShieldCheck,
  ExternalLink,
  RefreshCw,
  CheckCircle2,
  ArrowRight,
  SkipForward,
} from 'lucide-react'
import { defaults, reasons, lastPost, fmt, matches } from './model'
import { Identity, Mutual, Signals, XLogo } from './parts'
import { ReviewPreview } from './ReviewPreview'
import { StatusDetails } from './StatusReview'

export function Rules({ initial, accounts, save }) {
  const [rules, set] = useState(initial)
  const change = (k, v) => set({ ...rules, [k]: v })
  const count = accounts.filter((a) => !a.safe && matches(a, rules).length).length
  const row = (key, description, choices) => (
    <div className="rule">
      <label>
        <input
          type="checkbox"
          checked={!!rules[key]}
          onChange={(e) => change(key, e.target.checked ? defaults[key] || true : false)}
        />
        <span>
          <b>{reasons[key]}</b>
          <small>{description}</small>
        </span>
      </label>
      {choices && (
        <select
          aria-label={reasons[key]}
          disabled={!rules[key]}
          value={rules[key] || defaults[key]}
          onChange={(e) => change(key, Number(e.target.value))}
        >
          {choices.map((n) => (
            <option key={n} value={n}>
              {n} {key === 'inactive' ? 'days' : `post${n === 1 ? '' : 's'}`}
            </option>
          ))}
        </select>
      )}
    </div>
  )
  return (
    <>
      <p>Flag accounts matching any rule. Protected accounts and unknown values are skipped.</p>
      {row('inactive', 'No post in the last…', [30, 60, 90, 180, 365, 730])}
      {row('rare', 'Average per 30 days (accounts 90+ days old) below…', [1, 2, 5, 10, 20])}
      {row('muted', 'Accounts you’ve muted on X.')}
      {row('none', 'No posts on the account.')}
      {row('oneWay', 'Accounts that don’t follow you back.')}
      <label className="field">
        Bio contains
        <input
          placeholder="Keywords, separated by commas"
          maxLength={200}
          value={rules.keywords}
          onChange={(e) => change('keywords', e.target.value)}
        />
      </label>
      <footer>
        <button className="text" onClick={() => set(defaults)}>
          Reset rules
        </button>
        <button className="button primary right" onClick={() => save(rules)}>
          Apply · {fmt(count)} flagged
        </button>
      </footer>
    </>
  )
}

export function Connect({
  configured,
  credentialSource,
  credentialError,
  callback,
  start,
  busy,
  saveApp,
}) {
  const [id, set] = useState('')
  const [type, setType] = useState('native')
  const web = !configured && type === 'web'
  const [copied, setCopied] = useState(false)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (busy || credentialError) return
        if (web) saveApp(type, id.trim())
        else start(configured ? '' : id.trim())
      }}
    >
      <p>
        Authorize Prune on X to read your profile, following list and recent posts, and unfollow accounts
        you confirm individually.
      </p>
      {credentialError && <p role="alert">{credentialError}</p>}
      {configured && credentialSource && (
        <div className="note">OAuth app credentials loaded from {credentialSource}.</div>
      )}
      {!configured && !credentialError && (
        <>
          <div className="note">
            <b>One-time setup</b>
            <ol>
              <li>
                In the{' '}
                <a href="https://console.x.com/" target="_blank" rel="noreferrer">
                  X Developer Console <ExternalLink />
                </a>
                , use {web ? 'a Web App' : 'a Native App'} with OAuth 2.0 and read/write access.
              </li>
              <li>
                Set the callback URL exactly as shown:<code>{callback}</code>
                <button
                  type="button"
                  className="text"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(callback)
                      setCopied(true)
                    } catch {
                      setCopied(false)
                    }
                  }}
                >
                  {copied ? 'Copied' : 'Copy callback URL'}
                </button>
              </li>
              <li>Copy the OAuth 2.0 Client ID below. Do not enter a password, secret or API key.</li>
            </ol>
          </div>
          {saveApp && (
            <label className="field">
              App type
              <select disabled={busy} value={type} onChange={(e) => setType(e.target.value)}>
                <option value="native">Native App · Client ID only</option>
                <option value="web">Web App · Client ID and secret</option>
              </select>
            </label>
          )}
          <label className="field">
            Client ID
            <input
              required
              minLength={5}
              maxLength={250}
              placeholder="Public OAuth 2.0 Client ID"
              autoComplete="off"
              disabled={busy}
              value={id}
              onChange={(e) => set(e.target.value)}
            />
          </label>
          {saveApp && (
            <>
              <button
                type="button"
                className="button primary"
                disabled={busy || !id.trim()}
                onClick={() => saveApp(type, id.trim())}
              >
                <ShieldCheck />
                {busy ? 'Please wait…' : 'Save to Keychain'}
              </button>
              <p className="fine">
                {web
                  ? 'Enter the Client Secret only in the macOS prompt. '
                  : 'Optional for Native Apps. '}
                Saving is local and does not sign you in.
              </p>
            </>
          )}
        </>
      )}
      <p className="fine">
        Signing in reads your X profile and may use credits. Your list is not refreshed until you
        explicitly sync. OAuth tokens stay in memory. Following data is saved on this computer and in
        this browser.
      </p>
      <footer>
        <button
          disabled={busy || !!credentialError || web || (!configured && !id.trim())}
          className="button black right"
        >
          <XLogo />
          Continue to X<ArrowRight />
        </button>
      </footer>
    </form>
  )
}

export function Sync({
  me,
  list,
  progress,
  busy,
  sync,
  disconnect,
  readOnly,
  connect,
  supportsPostEvidence,
}) {
  const [retainPosts, setRetainPosts] = useState(false)
  const [restart, setRestart] = useState(false)
  return (
    <>
      <div className="profile">
        <Identity a={me} />
      </div>
      {list && (
        <p>
          Showing {fmt(list.accounts.length)} saved accounts. Last synced{' '}
          {new Date(list.synced).toLocaleString()}. Reloading uses the local copy.
        </p>
      )}
      {progress && (
        <p className="note">
          Sync paused: {fmt(progress.count)} accounts saved across {progress.pages}{' '}
          {progress.pages === 1 ? 'page' : 'pages'}. Resume requests the next page, not the saved pages.
        </p>
      )}
      {readOnly ? (
        <p>Reconnect to X to sync or unfollow. Reconnecting does not refresh the saved list.</p>
      ) : (
        <>
          <p>
            {progress
              ? 'Continuing this sync'
              : `Syncing your following list ${me.total != null && !list ? `(${fmt(me.total)} accounts) ` : ''}and latest posts`}{' '}
            may use X API credits.
          </p>
          {supportsPostEvidence && (!progress || restart) && (
            <div className="rule">
              <label>
                <input
                  type="checkbox"
                  checked={retainPosts}
                  disabled={busy}
                  onChange={(e) => setRetainPosts(e.target.checked)}
                />
                <span>
                  <b>Save latest post evidence</b>
                  <small>
                    Request text, author and post relationships when available. Stores content on disk
                    and in this browser. X charges may apply.
                  </small>
                </span>
              </label>
            </div>
          )}
          {progress && supportsPostEvidence && !restart && (
            <p className="fine">
              Resuming with post evidence {progress.retainPosts ? 'enabled' : 'disabled'}.
            </p>
          )}
          {progress && (
            <label className="rule">
              <span>Start over and pay for all pages again</span>
              <input
                type="checkbox"
                checked={restart}
                disabled={busy}
                onChange={(e) => setRestart(e.target.checked)}
              />
            </label>
          )}
        </>
      )}
      <p className="fine">
        Disconnect clears this browser’s saved list. The local file stays on this computer for your next
        sign-in.
      </p>
      <footer>
        <button className="text" disabled={busy} onClick={disconnect}>
          Disconnect
        </button>
        {readOnly ? (
          <button className="button primary right" onClick={connect}>
            Reconnect X
          </button>
        ) : (
          <button
            className="button primary right"
            disabled={busy}
            onClick={() => {
              sync(progress ? (restart ? 'restart' : 'resume') : 'sync', retainPosts)
              setRestart(false)
            }}
          >
            <RefreshCw />
            {busy
              ? 'Syncing…'
              : progress
                ? restart
                  ? 'Restart sync'
                  : 'Resume sync'
                : 'Sync following'}
          </button>
        )}
      </footer>
    </>
  )
}

export function Review({ queue, me, readOnly, advance, close, busy, remove, protect }) {
  const { items, index, removed, protectedCount, single } = queue
  // Prevent a double click from confirming the next account as well.
  const [readyIndex, setReadyIndex] = useState(0)
  const [preferPost, setPost] = useState(true)
  useEffect(() => {
    if (!me || !index) return
    const t = setTimeout(() => setReadyIndex(index), 650)
    return () => clearTimeout(t)
  }, [index, me])
  const a = items[index]
  if (!a)
    return (
      <div className="done">
        <CheckCircle2 />
        <h3>Review complete</h3>
        <p>
          {removed} unfollowed · {protectedCount} protected · {items.length - removed - protectedCount}{' '}
          skipped
        </p>
        <button className="button primary" onClick={close}>
          Done
        </button>
      </div>
    )
  return (
    <div key={a.id} className="reviewBody">
      {!single && <progress aria-label="Review progress" value={index + 1} max={items.length} />}
      <div className="reviewSplit">
        <div className="reviewInfo">
          <div className="profile" aria-live="polite">
            <Identity a={a} />
          </div>
          <p>{a.bio || 'No bio available.'}</p>
          <Signals a={a} full />
          <StatusDetails a={a} />
          <div className="detail">
            {[
              ['Last post', lastPost(a)],
              ['Posts', fmt(a.posts)],
              ['Followers', fmt(a.followers)],
              ['Follows you', <Mutual a={a} />],
            ].map(([name, value]) => (
              <div key={name}>
                <small>{name}</small>
                <b>{value}</b>
              </div>
            ))}
          </div>
          {me && /^\d{1,20}$/.test(a.recentId ?? '') && (
            <a
              href={`https://x.com/${a.username}/status/${a.recentId}`}
              target="_blank"
              rel="noreferrer"
            >
              Open post from last sync <ExternalLink />
            </a>
          )}
        </div>
        <ReviewPreview a={a} demo={!me} preferPost={preferPost} setPost={setPost} />
        <div className="reviewActions">
          {a.safe ? (
            <p>Remove protection from the Protected tab to review this account.</p>
          ) : (
            <>
              <p className="fine">
                {readOnly
                  ? 'Local copy. Reconnect to X before unfollowing.'
                  : me
                    ? `Unfollow will immediately unfollow @${a.username} on X as @${me.username}.`
                    : 'Demo mode · No changes will be made on X.'}
              </p>
              <footer>
                <button
                  className="button"
                  disabled={busy}
                  onClick={() => protect(a)}
                  title="Keep and exclude from future reviews"
                >
                  <ShieldCheck />
                  Protect
                </button>
                <button
                  className="button right"
                  disabled={busy}
                  onClick={single ? close : () => advance('skip')}
                >
                  {single ? (
                    'Cancel'
                  ) : (
                    <>
                      Skip
                      <SkipForward />
                    </>
                  )}
                </button>
                {!readOnly && (
                  <button
                    className="button danger"
                    disabled={busy || (me && index !== readyIndex)}
                    onClick={() => remove(a)}
                  >
                    {busy ? 'Working…' : 'Unfollow'}
                  </button>
                )}
              </footer>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
