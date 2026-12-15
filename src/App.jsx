import React, { useState, useEffect, useMemo } from 'react'
import { SlidersHorizontal, ArrowRight, RefreshCw } from 'lucide-react'
import { api } from './api'
import { remember } from './offline'
import { demoAccount, demoState } from './demo'
import { defaults, matches, reasons, sortBy, fmt } from './model'
import { Header, Stats, Modal } from './parts'
import { Rules, Connect, Review, Sync } from './dialogs'
import { Table } from './Table'
import { assessStatus, statusCandidates } from './status'

const initialFilter = { query: '', signal: '', relation: '', sort: '', dir: 1 }
const titles = {
  rules: 'Audit rules',
  account: 'Your X account',
  connect: 'Connect X',
  filters: 'Filters',
  demo: 'Demo mode',
}
const headings = {
  Following: ['Following audit', 'Find low-value accounts and make room for new follows.'],
  Protected: [
    'Protected accounts',
    'These accounts are excluded from review, even when they match your rules.',
  ],
  History: ['Unfollow history', 'Accounts you’ve unfollowed with Prune in this browser.'],
}
export default function App({
  configured,
  credentialSource,
  canSaveApp,
  credentialError,
  callback,
  me,
  list: initial,
  progress: initialProgress,
  readOnly = false,
  authError,
  supportsPostEvidence = false,
}) {
  const key = 'prune:v1:' + (me?.id || 'demo')
  const [store, save] = useState(
    () =>
      JSON.parse(localStorage.getItem(key)) || {
        rules: defaults,
        ...(me ? { safe: [], history: [] } : demoState()),
      },
  )
  const { rules, safe, history } = store
  const [list, setList] = useState(initial)
  const [progress, setProgress] = useState(initialProgress)
  const [view, setView] = useState('Following'),
    [all, setAll] = useState(false)
  const [selected, setSelected] = useState(new Set())
  const [filter, setFilter] = useState(initialFilter)
  const [modal, open] = useState(authError ? 'connect' : me && !list ? 'account' : '')
  const [error, setError] = useState(
    authError
      ? authError === 'cancelled'
        ? 'Connection cancelled.'
        : 'Connection failed. Check the app type, callback URL, client ID and permissions, then try again.'
      : '',
  )
  const [savedSource, setSavedSource] = useState(credentialSource)
  const [busy, setBusy] = useState(false),
    [toast, say] = useState('')
  const [queue, setQueue] = useState(null)
  const [draft, setDraft] = useState({})
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(store))
  }, [key, store])
  useEffect(() => {
    const otherTab = (e) => {
      if (e.key === key && e.newValue !== JSON.stringify(store)) location.reload()
    }
    window.addEventListener('storage', otherTab)
    return () => window.removeEventListener('storage', otherTab)
  }, [store, key])
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => say(''), 3000)
      return () => clearTimeout(t)
    }
  }, [toast])
  const demo = useMemo(() => (me ? [] : Array.from({ length: 1998 }, (_, i) => demoAccount(i))), [me])
  const accounts = useMemo(() => {
    const kept = new Set(safe),
      removed = new Set(history.map((a) => a.id))
    const data = me ? (list?.accounts ?? []) : demo.filter((a) => !removed.has(a.id))
    return data.map((a) => ({
      ...a,
      safe: kept.has(a.id),
      flags: matches(a, rules),
      status: assessStatus(a),
    }))
  }, [demo, list, me, safe, rules, history])
  const flagged = accounts.filter((a) => !a.safe && a.flags.length),
    protectedList = accounts.filter((a) => a.safe)
  const statusRows = statusCandidates(accounts)
  const coverage = {
    bios: accounts.filter((a) => a.bio?.trim()).length,
    posts: accounts.filter((a) => a.status.hasText).length,
    attributed: accounts.filter((a) => a.status.attributed).length,
  }
  const source =
    view === 'History'
      ? history
      : view === 'Protected'
        ? protectedList
        : filter.status
          ? filter.kind || filter.evidence
            ? statusCandidates(accounts, filter.kind, filter.evidence)
            : statusRows
          : all
            ? accounts
            : flagged
  const { signal, relation, query } = filter
  const rows = source.filter(
    (a) =>
      (!signal || a.flags?.includes(signal)) &&
      (!relation || a.mutual === (relation === 'yes')) &&
      (!query ||
        `${a.name} @${a.username} ${a.bio || ''}`.toLowerCase().includes(query.trim().toLowerCase())),
  )
  if (filter.sort) rows.sort(sortBy(filter.sort, filter.dir))
  const update = (patch) => setFilter({ ...filter, ...patch })
  const go = (tab) => {
    setView(tab === 'All' || tab === 'Status' ? 'Following' : tab)
    setAll(tab === 'All')
    setFilter(tab === 'Status' ? { ...initialFilter, status: true } : initialFilter)
  }
  const close = () => {
    open('')
    setQueue(null)
    setError('')
  }
  async function run(fn) {
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  function review(items, single = false) {
    if (!single) setSelected(new Set())
    setQueue({ items, index: 0, removed: 0, protectedCount: 0, single })
    open('review')
  }
  function advance(action) {
    setError('')
    if (queue.single) {
      close()
      return
    }
    setQueue({
      ...queue,
      index: queue.index + 1,
      removed: queue.removed + Number(action === 'remove'),
      protectedCount: queue.protectedCount + Number(action === 'protect'),
    })
  }
  function protect(items, add) {
    const ids = new Set(items.map((a) => a.id))
    save({ ...store, safe: add ? [...new Set([...safe, ...ids])] : safe.filter((id) => !ids.has(id)) })
    if (!queue || queue.single)
      say(
        `${add ? 'Protected' : 'Unprotected'} ${items.length === 1 ? '@' + items[0].username : fmt(items.length) + ' accounts'}`,
      )
    if (queue) advance('protect')
  }
  function remove(a) {
    run(async () => {
      if (a.safe || readOnly) return
      if (me && JSON.parse(localStorage.getItem(key))?.safe?.includes(a.id))
        throw Error('This account is protected. Reload to see the latest changes.')
      if (me) {
        await api('/api/following/' + a.id, 'DELETE', undefined, me.id)
        const next = { ...list, accounts: list.accounts.filter((item) => item.id !== a.id) }
        setList(next)
        await remember(me, next, progress)
      }
      const { id, name, username, avatar, logo, verified } = a
      save({
        ...store,
        history: [
          { id, name, username, avatar, logo, verified, removed: new Date().toISOString() },
          ...history,
        ],
      })
      if (queue.single) say(`Unfollowed @${a.username}${me ? '' : ' in demo'}`)
      advance('remove')
    })
  }
  function sync(mode, retainPosts) {
    if (readOnly) return
    run(async () => {
      try {
        const next = await api(
          '/api/sync',
          'POST',
          { mode, synced: list?.synced, ...(retainPosts ? { retainPosts: true } : {}) },
          me.id,
        )
        setList(next)
        setProgress(undefined)
        await remember(me, next)
        go('Following')
        close()
      } catch (err) {
        // Inspect only local state; never retry a potentially billable operation.
        const local = await api('/api/session').catch(() => null)
        if (local?.me?.id === me.id) {
          setList(local.list)
          setProgress(local.progress)
          await remember(me, local.list, local.progress)
        }
        throw err
      }
    })
  }
  const show = (name) => {
    setError('')
    setDraft(filter)
    open(name)
  }
  const candidates = rows.filter((a) => !a.safe)
  const picked = candidates.filter((a) => selected.has(a.id))
  return (
    <>
      <Header me={me} view={view} go={go} open={show} />
      <main className="wrap">
        <div className="heading">
          <div>
            <h1>{headings[view][0]}</h1>
            <p>{headings[view][1]}</p>
          </div>
          {view === 'Following' && (
            <div className="right controls">
              {me && (
                <button className="button" title="Sync following" onClick={() => show('account')}>
                  <RefreshCw />
                  <span>{readOnly ? 'Reconnect' : progress ? 'Resume' : 'Sync'}</span>
                </button>
              )}
              <button className="button" onClick={() => show('rules')}>
                <SlidersHorizontal />
                Audit rules
              </button>
              <button
                className="button primary"
                disabled={!candidates.length}
                onClick={() => review(picked.length ? picked : candidates)}
              >
                {picked.length ? `Review (${fmt(picked.length)})` : 'Start review'}
                <ArrowRight />
              </button>
            </div>
          )}
        </div>
        {view === 'Following' && (
          <Stats
            counts={[
              me && !list ? me.total : accounts.length,
              flagged.length,
              protectedList.length,
              history.length,
            ]}
            go={go}
          />
        )}
        {me && (list || progress) && (
          <p className="note">
            {readOnly && <b>Local copy · Reconnect to change follows or sync. </b>}
            {list && <>Saved locally · Last synced {new Date(list.synced).toLocaleString()}. </>}
            {progress && (
              <>
                {fmt(progress.count)} accounts saved in an unfinished sync.{' '}
                <button className="text" onClick={() => show('account')}>
                  View progress
                </button>
              </>
            )}
          </p>
        )}
        {list?.partial && (
          <p className="note">
            Some profiles or recent posts were unavailable. Unknown signals are not counted.
          </p>
        )}
        {me && !list && view !== 'History' ? (
          <div className="card empty">
            <h2>Load your following list</h2>
            <button className="button primary" onClick={() => show('account')}>
              {readOnly ? 'Reconnect' : progress ? 'Resume sync' : 'Sync following'}
            </button>
          </div>
        ) : (
          <Table
            {...{ selected, setSelected, picked, readOnly }}
            view={view}
            all={all}
            go={go}
            rows={rows}
            total={accounts.length}
            flaggedCount={flagged.length}
            statusCount={statusRows.length}
            coverage={coverage}
            query={query}
            filter={filter}
            update={update}
            review={review}
            protect={protect}
            me={me}
            open={show}
          />
        )}
      </main>
      {toast && !modal && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {modal && (
        <Modal
          title={
            queue
              ? queue.single
                ? queue.items[0].safe
                  ? 'Protected account'
                  : queue.items[0].lead
                    ? 'Status review'
                    : readOnly
                      ? 'Saved account'
                      : 'Unfollow account?'
                : `Review · ${Math.min(queue.index + 1, queue.items.length)} of ${fmt(queue.items.length)}`
              : titles[modal]
          }
          busy={busy}
          close={close}
        >
          {error && <p role="alert">{error}</p>}
          {modal === 'rules' && (
            <Rules
              accounts={accounts}
              initial={rules}
              save={(rules) => {
                save({ ...store, rules })
                go('Following')
                close()
              }}
            />
          )}
          {modal === 'connect' && (
            <Connect
              callback={callback}
              configured={configured || !!savedSource}
              credentialSource={savedSource}
              saveApp={
                canSaveApp &&
                ((type, clientId) =>
                  run(async () => {
                    const data = await api('/api/keychain', 'POST', { type, clientId })
                    setSavedSource(data.credentialSource)
                  }))
              }
              credentialError={credentialError}
              busy={busy}
              start={(client) =>
                run(async () => {
                  const data = await api('/auth/start', 'POST', { client })
                  location.assign(data.url)
                })
              }
            />
          )}
          {modal === 'demo' && (
            <>
              <p>
                Explore Prune with sample profiles. Nothing here affects your X account. Connect X to
                review your own follows.
              </p>
              <footer>
                <button
                  className="button"
                  onClick={() => {
                    localStorage.removeItem(key)
                    location.reload()
                  }}
                >
                  Reset demo
                </button>
                <button className="button primary right" onClick={() => show('connect')}>
                  Connect X
                </button>
              </footer>
            </>
          )}
          {modal === 'account' && (
            <Sync
              me={me}
              list={list}
              busy={busy}
              sync={sync}
              supportsPostEvidence={supportsPostEvidence}
              progress={progress}
              readOnly={readOnly}
              connect={() => show('connect')}
              disconnect={() =>
                run(async () => {
                  await api('/api/disconnect', 'POST')
                  await remember(null)
                  location.reload()
                })
              }
            />
          )}
          {modal === 'filters' && (
            <>
              <label className="field">
                Review signal
                <select
                  value={draft.signal}
                  onChange={(e) => setDraft({ ...draft, signal: e.target.value })}
                >
                  <option value="">Any signal</option>
                  {Object.keys(reasons)
                    .filter((k) => rules[k])
                    .map((k) => (
                      <option value={k} key={k}>
                        {reasons[k]}
                      </option>
                    ))}
                </select>
              </label>
              <label className="field">
                Follows you
                <select
                  value={draft.relation}
                  onChange={(e) => setDraft({ ...draft, relation: e.target.value })}
                >
                  <option value="">Everyone</option>
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </select>
              </label>
              <footer>
                <button
                  className="text"
                  onClick={() => setDraft({ ...draft, signal: '', relation: '' })}
                >
                  Reset
                </button>
                <button
                  className="button primary right"
                  onClick={() => {
                    setFilter(draft)
                    close()
                  }}
                >
                  Apply filters
                </button>
              </footer>
            </>
          )}
          {queue && (
            <Review
              {...{ queue, me, busy, close, remove, advance, readOnly }}
              protect={(a) => protect([a], true)}
            />
          )}
        </Modal>
      )}
    </>
  )
}
