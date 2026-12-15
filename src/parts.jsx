import React, { useState, useEffect, useRef } from 'react'
import {
  X,
  Users,
  Flag,
  ShieldCheck,
  UserMinus,
  History,
  Clock3,
  TrendingDown,
  VolumeX,
  FileX2,
  UserRoundMinus,
  TextSearch,
  Check,
  Hexagon,
  Layers,
  Activity,
  BadgeCheck,
  ChevronDown,
} from 'lucide-react'
import { fmt, reasons } from './model'

export function XLogo() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M18.9 2H22l-7.2 8.25L23.3 22h-6.7l-5.25-7.2L5 22H1.8l8-9.1L1.5 2h6.9l4.8 6.45L18.9 2Zm-1.2 18H19L7.3 3.9H5.7z" />
    </svg>
  )
}

export function Header({ view, go, me, open }) {
  return (
    <header>
      <div className="wrap mast">
        <button className="brand" onClick={() => go('Following')}>
          <img src="/mark.svg" alt="" />
          Prune
        </button>
        <nav>
          {Object.entries({ Following: Users, Protected: ShieldCheck, History }).map(([tab, Icon]) => (
            <button key={tab} aria-current={view === tab ? 'page' : undefined} onClick={() => go(tab)}>
              <Icon />
              {tab}
            </button>
          ))}
        </nav>
        <div className="right accountControls">
          {me ? (
            <button className="button" onClick={() => open('account')}>
              <Avatar a={me} />@{me.username}
              <ChevronDown />
            </button>
          ) : (
            <>
              <button className="demo" onClick={() => open('demo')}>
                <i />
                Demo mode
              </button>
              <button className="button black" onClick={() => open('connect')}>
                <XLogo />
                Connect X
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  )
}

export function Stats({ counts, go }) {
  const stats = [
    [Users, 'Total following', 'All'],
    [Flag, 'Flagged for review', 'Following'],
    [ShieldCheck, 'Protected', 'Protected'],
    [UserMinus, 'Unfollowed', 'History'],
  ]
  return (
    <div className="card stats">
      <svg className="flock" viewBox="0 0 540 140" aria-hidden="true">
        <defs>
          <path id="bird" d="M-15 -5 Q-4 -5 0 1 Q4 -6 15 -7 Q4 -2 0 5 Q-4 -1 -15 -5" />
        </defs>
        {[
          [308, 30, 1, -10],
          [272, 49, 0.65, -9],
          [335, 50, 0.55, 14],
          [355, 25, 0.47, 12],
          [240, 28, 0.42, -9],
          [296, 63, 0.36, 4],
        ].map(([x, y, size, r]) => (
          <use key={x} href="#bird" transform={`translate(${x} ${y}) rotate(${r}) scale(${size})`} />
        ))}
      </svg>
      {stats.map(([Icon, label, tab], i) => (
        <button className={'metric metric' + i} key={label} onClick={() => go(tab)}>
          <span>
            <Icon />
            {label}
          </span>
          <strong>{fmt(counts[i])}</strong>
        </button>
      ))}
    </div>
  )
}

export function Avatar({ a }) {
  const [failed, setFailed] = useState('')
  if (a.avatar && a.avatar !== failed)
    return (
      <img
        className="avatar"
        onError={() => setFailed(a.avatar)}
        src={a.avatar}
        referrerPolicy="no-referrer"
        alt=""
      />
    )
  const Logo = { launch: Layers, pulse: Activity, design: Hexagon }[a.logo]
  return <span className={'avatar ' + (a.logo || '')}>{Logo ? <Logo /> : a.name.slice(0, 1)}</span>
}
export function Identity({ a }) {
  return (
    <>
      <Avatar a={a} />
      <span className="identity">
        <b>
          <span>{a.name}</span>
          {a.verified && <BadgeCheck className="verified" />}
        </b>
        <small>@{a.username}</small>
      </span>
    </>
  )
}
export function Mutual({ a }) {
  return a.mutual == null ? (
    '—'
  ) : a.mutual ? (
    <span className="yes">
      <Check />
      Yes
    </span>
  ) : (
    <span className="mutedText">No</span>
  )
}
export function Signals({ a, full = false }) {
  const icons = {
    inactive: Clock3,
    rare: TrendingDown,
    muted: VolumeX,
    none: FileX2,
    oneWay: UserRoundMinus,
    keywords: TextSearch,
  }
  if (a.safe)
    return (
      <span className="chip safe">
        <ShieldCheck />
        Protected
      </span>
    )
  if (!a.flags?.length) return <span className="mutedText">{full ? 'No matching rules' : '—'}</span>
  return (
    <span className={'signals' + (full ? ' full' : '')}>
      {a.flags.slice(0, full ? undefined : 2).map((k) => {
        const Icon = icons[k]
        return (
          <span key={k} className={'chip ' + k}>
            <Icon />
            {reasons[k]}
          </span>
        )
      })}
      {!full && a.flags.length > 2 && (
        <small
          title={a.flags
            .slice(2)
            .map((k) => reasons[k])
            .join(', ')}
        >
          +{a.flags.length - 2}
        </small>
      )}
    </span>
  )
}
export function Modal({ title, children, close, busy }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="title"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
      onClick={(e) => {
        if (!busy && e.target === ref.current) close()
      }}
    >
      <section>
        <div className="dialogTitle">
          <h2 id="title">{title}</h2>
          <button aria-label="Close" className="icon right" onClick={close} disabled={busy}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  )
}
