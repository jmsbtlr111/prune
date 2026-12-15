import React from 'react'
import { Info } from 'lucide-react'
import { fmt } from './model'
import { kinds, sources, levels, statusKinds, statusSources } from './status'
import './status.css'

export function StatusBar({ filter, update, count, coverage }) {
  const select = (label, key, options) => (
    <label>
      {label}
      <select
        aria-label={label}
        value={filter[key] || ''}
        onChange={(e) => update({ [key]: e.target.value })}
      >
        {Object.entries(options).map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  )
  return (
    <div className="statusBar">
      <div>
        {select('Change', 'kind', statusKinds)}
        {select('Evidence', 'evidence', statusSources)}
        <b>{fmt(count)} candidates</b>
        {(filter.kind || filter.evidence) && (
          <button className="text" onClick={() => update({ kind: '', evidence: '' })}>
            Reset status
          </button>
        )}
      </div>
      <small>
        <Info />
        Local scan: {fmt(coverage.bios)} bios · {fmt(coverage.posts)} latest posts with text ·{' '}
        {fmt(coverage.attributed)} with author and type.
      </small>
      <small>
        {coverage.posts === 0 ? 'No post text saved. Post IDs and embeds aren’t searchable. ' : ''}
        Protected accounts excluded. These are clues, not verified closures.
      </small>
    </div>
  )
}

export function StatusSummary({ a }) {
  const e = a.lead
  return (
    <div className="statusSummary" title={`${e.before}${e.phrase}${e.after}`}>
      <b>
        {kinds[e.kind]} · {sources[e.source]}
      </b>
      <small>
        {e.history ? 'Possible career history' : levels[e.level]}
        {a.status.evidence.length > 1 ? ` · +${a.status.evidence.length - 1} more` : ''}
      </small>
    </div>
  )
}

export function StatusDetails({ a }) {
  const { evidence, missing } = a.status ?? {}
  if (!evidence?.length) return null
  const ordered = a.lead ? [a.lead, ...evidence.filter((e) => e !== a.lead)] : evidence
  return (
    <div className="statusDetails">
      <b>Status evidence</b>
      {ordered.map((e, i) => (
        <div key={i}>
          <b>
            {kinds[e.kind]} · {sources[e.source]}
          </b>{' '}
          · {levels[e.level]}
          <blockquote>
            {e.before}
            <mark>{e.phrase}</mark>
            {e.after}
          </blockquote>
          <small>{e.reason}</small>
        </div>
      ))}
      {evidence.some((e) => e.kind === 'acquired') && (
        <small>Acquisition alone doesn’t mean the company shut down.</small>
      )}
      {missing.length > 0 && <small>Not saved: {missing.join(', ')}.</small>}
    </div>
  )
}
