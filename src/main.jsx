import React from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import './style.css'
import App from './App'

import { api } from './api'
import { restore } from './offline'
const root = createRoot(document.querySelector('#root'))
const authError = new URLSearchParams(location.search).get('auth')
if (authError) history.replaceState({}, '', '/')
api('/api/session')
  .then(restore)
  .then((session) => root.render(<App {...session} authError={authError} />))
  .catch((err) =>
    root.render(
      <div className="empty">
        <h2>Could not load Prune</h2>
        <p>{err.message}</p>
        <button className="button" onClick={() => location.reload()}>
          Retry
        </button>
      </div>,
    ),
  )
