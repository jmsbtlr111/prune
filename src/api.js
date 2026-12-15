export async function api(path, method = 'GET', body, account = '') {
  const response = await fetch(path, {
    method,
    headers: { 'X-Prune': '1', 'X-Account': account, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await response.json()
  if (!response.ok) throw Error(data.error || 'Request failed. Please try again.')
  return data
}
