import React, { useEffect, useRef, useState } from 'react'
import {
  Search,
  ListFilter,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ShieldPlus,
  ShieldOff,
  X,
  ArrowRight,
  ShieldCheck,
  SearchX,
  ExternalLink,
  CircleHelp,
} from 'lucide-react'
import { fmt, reasons, lastPost } from './model'
import { Identity, Mutual, Signals } from './parts'
import { StatusBar, StatusSummary } from './StatusReview'

export function Table({
  readOnly,
  selected,
  setSelected,
  picked,
  view,
  all,
  go,
  rows,
  flaggedCount,
  statusCount,
  coverage,
  total,
  query,
  filter,
  update,
  review,
  protect,
  me,
  open,
}) {
  const [page, setPage] = useState(0)
  const search = useRef(),
    list = useRef(),
    select = useRef()
  const following = view === 'Following',
    history = view === 'History'
  const size = 12,
    last = Math.max(0, Math.ceil(rows.length / size) - 1),
    current = Math.min(last, page),
    start = current * size
  const accounts = rows.slice(start, start + size)
  const available = accounts.filter((a) => !a.safe)
  const checked = available.filter((a) => selected.has(a.id)).length
  const selectPage = checked > 0 && checked === available.length
  const toggle = (items, on) => {
    const next = new Set(selected)
    for (const a of items) on ? next.add(a.id) : next.delete(a.id)
    setSelected(next)
  }
  const clear = () => setSelected(new Set())
  const reset = () => {
    clear()
    setPage(0)
  }
  useEffect(() => {
    reset()
  }, [filter, query, view, all])
  useEffect(() => {
    if (select.current) select.current.indeterminate = checked > 0 && !selectPage
  })
  useEffect(() => {
    const key = (e) => {
      if (
        e.key === '/' &&
        !document.querySelector('dialog') &&
        document.activeElement !== search.current
      ) {
        e.preventDefault()
        search.current?.focus()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  function move(n) {
    setPage(n)
    list.current.scrollIntoView({ block: 'start' })
  }
  const active = filter.signal || filter.relation
  function heading(label, key, cls) {
    const current = filter.sort === key
    const Sort = current ? (filter.dir > 0 ? ArrowUp : ArrowDown) : ArrowUpDown
    return (
      <th className={cls} aria-sort={current ? (filter.dir > 0 ? 'ascending' : 'descending') : 'none'}>
        <button
          onClick={() =>
            update({ sort: current && filter.dir === -1 ? '' : key, dir: current ? -filter.dir : 1 })
          }
        >
          {label}
          <Sort />
        </button>
      </th>
    )
  }
  return (
    <div ref={list} className="card tableCard">
      <div className="toolbar">
        {following ? (
          <div className="tabs">
            {[
              ['Flagged', flaggedCount],
              ['All following', total],
              ['Status review', statusCount],
            ].map(([label, count], i) => (
              <button
                key={label}
                aria-pressed={i === (filter.status ? 2 : all ? 1 : 0)}
                onClick={() => go(['Following', 'All', 'Status'][i])}
              >
                {label}
                <span>{fmt(count)}</span>
              </button>
            ))}
          </div>
        ) : (
          <strong>
            {fmt(rows.length)} account{rows.length === 1 ? '' : 's'}
          </strong>
        )}
        <div className="right tools">
          <label className="search">
            <Search />
            <input
              type="search"
              ref={search}
              placeholder="Search accounts..."
              aria-label="Search accounts"
              value={query}
              onChange={(e) => update({ query: e.target.value })}
            />
            {!query && <kbd>/</kbd>}
          </label>
          {following && (
            <button
              onClick={() => open('filters')}
              className={'button filters ' + (active ? 'active' : '')}
            >
              <ListFilter />
              Filters{active ? ' •' : <ChevronDown />}
            </button>
          )}
        </div>
      </div>
      {following && filter.status && (
        <StatusBar filter={filter} update={update} count={rows.length} coverage={coverage} />
      )}
      {active && (
        <div className="applied">
          {filter.signal && reasons[filter.signal]}{' '}
          {filter.relation === 'yes'
            ? 'Follows you'
            : filter.relation === 'no'
              ? 'Doesn’t follow you'
              : ''}{' '}
          · {fmt(rows.length)} found{' '}
          <button onClick={() => update({ signal: '', relation: '' })}>
            Clear filters <X />
          </button>
        </div>
      )}
      <table className={following ? '' : history ? 'other history' : 'other'}>
        <thead>
          <tr>
            {following && (
              <th className="box">
                <input
                  ref={select}
                  aria-label="Select page"
                  type="checkbox"
                  disabled={!available.length}
                  checked={selectPage}
                  onChange={() => toggle(available, !selectPage)}
                />
              </th>
            )}
            {heading('Account', 'name', 'name')}
            {following && (
              <th className="signalsCol">
                {filter.status ? (
                  'Status evidence'
                ) : (
                  <button title="Edit the rules behind these signals" onClick={() => open('rules')}>
                    Review signals
                    <CircleHelp />
                  </button>
                )}
              </th>
            )}
            {history ? heading('Unfollowed', 'removed', 'date') : heading('Last post', 'last', 'date')}
            {!history && heading('Followers', 'followers', 'followers')}
            {!history && <th className="relation">Follows you</th>}
            <th className="actions">Actions</th>
          </tr>
        </thead>
        <tbody>
          {accounts.map((a) => (
            <tr key={a.id + (a.removed || '')} className={selected.has(a.id) && !a.safe ? 'picked' : ''}>
              {following && (
                <td className="box">
                  <input
                    type="checkbox"
                    aria-label={`Select ${a.name}`}
                    disabled={a.safe}
                    checked={selected.has(a.id) && !a.safe}
                    onChange={(e) => toggle([a], e.target.checked)}
                  />
                </td>
              )}
              <td className="name">
                {history ? (
                  <div className="person">
                    <Identity a={a} />
                  </div>
                ) : (
                  <button
                    className="person"
                    title={'Review @' + a.username}
                    onClick={() => review([a], true)}
                  >
                    <Identity a={a} />
                  </button>
                )}
                {following && (
                  <div className="compact">{a.lead ? <StatusSummary a={a} /> : <Signals a={a} />}</div>
                )}
              </td>
              {following && (
                <td className="signalsCol">{a.lead ? <StatusSummary a={a} /> : <Signals a={a} />}</td>
              )}
              <td
                className="date"
                title={
                  history
                    ? new Date(a.removed).toLocaleString()
                    : a.last && new Date(a.last).toLocaleString()
                }
              >
                {history
                  ? new Date(a.removed).toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })
                  : lastPost(a)}
              </td>
              {!history && <td className="followers">{fmt(a.followers)}</td>}
              {!history && (
                <td className="relation">
                  <Mutual a={a} />
                </td>
              )}
              <td className="actions">
                <div>
                  {history ? (
                    me ? (
                      <a href={`https://x.com/${a.username}`} target="_blank" rel="noreferrer">
                        View on X<ExternalLink />
                      </a>
                    ) : (
                      <span>Demo</span>
                    )
                  ) : a.safe ? (
                    <button className="button small" onClick={() => protect([a], false)}>
                      <ShieldOff />
                      Unprotect
                    </button>
                  ) : (
                    <>
                      <button
                        className="icon protect"
                        title={'Protect @' + a.username}
                        aria-label={'Protect @' + a.username}
                        onClick={() => protect([a], true)}
                      >
                        <ShieldPlus />
                      </button>
                      <button className="button small unfollow" onClick={() => review([a], true)}>
                        {readOnly || a.lead ? 'Review' : 'Unfollow'}
                      </button>
                    </>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length ? (
        <div className="empty">
          <SearchX />
          <h3>
            {filter.status
              ? 'No matching status evidence'
              : query || active
                ? 'No matching accounts'
                : history
                  ? 'No unfollows yet'
                  : following
                    ? 'No accounts to review'
                    : 'No protected accounts'}
          </h3>
          {filter.status ? (
            <button className="text" onClick={() => go('Status')}>
              Reset status filters
            </button>
          ) : query || active ? (
            <button className="text" onClick={() => go(all ? 'All' : view)}>
              Clear search and filters
            </button>
          ) : (
            <button className="text" onClick={() => (following ? open('rules') : go('Following'))}>
              {following ? 'Edit audit rules' : 'Back to following'}
            </button>
          )}
        </div>
      ) : (
        <div className="pagination">
          {fmt(start + 1)}–{fmt(start + accounts.length)} of {fmt(rows.length)} accounts
          <div className="right">
            <button
              className="icon"
              aria-label="Previous page"
              disabled={!current}
              onClick={() => move(current - 1)}
            >
              <ChevronLeft />
            </button>
            {current + 1} / {last + 1}
            <button
              className="icon"
              aria-label="Next page"
              disabled={current === last}
              onClick={() => move(current + 1)}
            >
              <ChevronRight />
            </button>
          </div>
        </div>
      )}
      {picked.length > 0 && (
        <div className="selection">
          <button className="icon" aria-label="Clear selection" onClick={clear}>
            <X />
          </button>
          <b>{fmt(picked.length)} selected</b>
          {selectPage && picked.length < rows.filter((a) => !a.safe).length && (
            <button
              onClick={() =>
                toggle(
                  rows.filter((a) => !a.safe),
                  true,
                )
              }
            >
              Select all {fmt(rows.filter((a) => !a.safe).length)}
            </button>
          )}
          <button
            className="keep"
            onClick={() => {
              protect(picked, true)
              clear()
            }}
          >
            <ShieldCheck />
            Protect
          </button>
          <button
            className="button primary"
            onClick={() => {
              review(picked)
              clear()
            }}
          >
            Review selected
            <ArrowRight />
          </button>
        </div>
      )}
    </div>
  )
}
