import React, { useLayoutEffect, useRef, useState } from 'react'
import { ExternalLink, LoaderCircle, RefreshCw, MessageSquareOff } from 'lucide-react'
import { Avatar, XLogo } from './parts'
import { lastPost } from './model'
import './review.css'

const widgetOrigin = `http://localhost:${location.port}`

// Each target and attempt gets its own browsing context. Destroying the frame
// also cancels pending renders when the reviewer skips ahead or closes review.
function Widget({ target, username }) {
  const frame = useRef(null)
  const [status, setStatus] = useState('loading')
  const [attempt, setAttempt] = useState(0)
  useLayoutEffect(() => {
    const el = frame.current
    const timeout = setTimeout(() => finish('unavailable'), 12000)
    function finish(state) {
      clearTimeout(timeout)
      window.removeEventListener('message', onMessage)
      setStatus(state)
    }
    function onMessage(e) {
      if (e.origin !== widgetOrigin || e.source !== el.contentWindow || e.data?.type !== 'prune:widget')
        return
      if (['inserted', 'unavailable'].includes(e.data.status)) finish(e.data.status)
    }
    window.addEventListener('message', onMessage)
    return () => {
      clearTimeout(timeout)
      window.removeEventListener('message', onMessage)
    }
  }, [target, attempt])
  return (
    <div className="widgetSlot">
      {status !== 'unavailable' && (
        <iframe
          ref={frame}
          src={`${widgetOrigin}/review-widget#${target}`}
          title={`Posts from @${username} on X`}
          sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
          referrerPolicy="no-referrer"
          className={status}
        />
      )}
      {status === 'loading' && (
        <div role="status" className="previewState">
          <LoaderCircle className="spinner" />
          Loading X preview…
        </div>
      )}
      {status === 'unavailable' && (
        <div role="status" className="previewState">
          <MessageSquareOff />
          <b>Preview unavailable</b>
          <span>
            The widget may be blocked, or this content may not be public. Open the profile on X to check.
          </span>
          <button
            className="button small"
            onClick={() => {
              setStatus('loading')
              setAttempt((n) => n + 1)
            }}
          >
            <RefreshCw />
            Retry preview
          </button>
        </div>
      )}
    </div>
  )
}

const samples = [
  'A few frames from the coast this weekend. I’m trying to pay more attention to light and less to the gear.',
  'This week’s roundup: three tools for turning early customer interviews into a product roadmap.',
  'The best question I’ve asked a founder lately: what did you stop building after talking to customers?',
  'Our weekly market recap is out, with a closer look at volatility and trading volume.',
  'Spent the afternoon making my little web app work offline. It’s surprising how much faster it feels.',
  'Finishing a long run with an audiobook is becoming my favorite weekend ritual.',
  'In this issue: the small details that make a new interface feel familiar.',
]
function SamplePost({ a }) {
  return (
    <div className="samplePreview">
      <div className="previewHeader">
        <XLogo />
        Sample post
      </div>
      <article>
        <div className="sampleAuthor">
          <Avatar a={a} />
          <div>
            <b>{a.name}</b>
            <small>@{a.username}</small>
          </div>
        </div>
        <p>
          {a.posts === 0
            ? 'No posts in this sample profile.'
            : (samples[a.id] ??
              `A quick update from ${a.name}. I’m taking some time away from posting to work on a new project.`)}
        </p>
        <small>{lastPost(a)}</small>
      </article>
      <small>Illustrative demo only · No connection to X</small>
    </div>
  )
}

export function ReviewPreview({ a, demo, preferPost, setPost }) {
  const hasPost = /^\d{1,20}$/.test(a.recentId ?? '')
  const showPost = hasPost && preferPost
  if (demo)
    return (
      <aside className="reviewPreview">
        <SamplePost a={a} />
      </aside>
    )
  const profile = `https://x.com/${encodeURIComponent(a.username)}`
  const target = showPost ? `post=${a.recentId}` : `profile=${encodeURIComponent(a.username)}`
  return (
    <aside className="reviewPreview" aria-label={`X preview for @${a.username}`}>
      <div className="previewHeader">
        <XLogo />
        {hasPost ? (
          <div className="previewTabs">
            <button aria-pressed={showPost} onClick={() => setPost(true)}>
              Post at sync
            </button>
            <button aria-pressed={!showPost} onClick={() => setPost(false)}>
              Timeline
            </button>
          </div>
        ) : (
          <b>Timeline</b>
        )}
        <a href={profile} className="right" target="_blank" rel="noopener noreferrer">
          Open on X<ExternalLink />
        </a>
      </div>
      <Widget key={target} target={target} username={a.username} />
      <small>Public X widget · If blank or restricted, open the profile on X.</small>
    </aside>
  )
}
