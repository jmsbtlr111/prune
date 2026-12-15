// Only the last account displayed in this browser. This read-only copy never
// authenticates a request or supplies data to a sync or an unfollow.
function snapshot(mode, value) {
  return new Promise((resolve, reject) => {
    const db = indexedDB.open('prune', 1)
    db.onupgradeneeded = () => db.result.createObjectStore('following')
    db.onerror = () => reject(db.error)
    db.onsuccess = () => {
      const tx = db.result.transaction('following', mode)
      const store = tx.objectStore('following')
      const req =
        mode === 'readonly' ? store.get('last') : value ? store.put(value, 'last') : store.delete('last')
      tx.oncomplete = () => resolve(req.result)
      tx.onabort = () => reject(tx.error)
      db.result.close()
    }
  })
}

export async function remember(me, list, progress) {
  try {
    await snapshot('readwrite', me && (list || progress) ? { me, list, progress } : null)
  } catch {
    // If browser storage is disabled/full, the authenticated disk cache still works.
    await snapshot('readwrite', null).catch(() => {})
  }
}
export async function restore(session) {
  if (session.me) {
    await remember(session.me, session.list, session.progress)
    return session
  }
  const saved = await snapshot('readonly').catch(() => null)
  return saved ? { ...session, ...saved, readOnly: true } : session
}
