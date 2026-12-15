export const day = 86400000
export const defaults = { inactive: 180, rare: 2, muted: true, none: true, oneWay: false, keywords: '' }
export const reasons = {
  inactive: 'Inactive',
  rare: 'Low activity',
  muted: 'Muted',
  none: 'No posts',
  oneWay: 'Not mutual',
  keywords: 'Bio match',
}
export const fmt = (n) => (n == null ? '—' : n.toLocaleString('en-US'))
export function lastPost(a, now = Date.now()) {
  if (!a.last) return a.posts === 0 ? 'Never' : 'Unknown'
  const days = Math.max(0, Math.floor((now - Date.parse(a.last)) / day))
  if (days === 0) return 'Today'
  const [n, unit] =
    days >= 365
      ? [Math.floor(days / 365), 'year']
      : days >= 30
        ? [Math.floor(days / 30), 'month']
        : [days, 'day']
  return `${n} ${unit}${n > 1 ? 's' : ''} ago`
}
export function matches(a, rules, now = Date.now()) {
  const result = []
  const age = (now - Date.parse(a.joined)) / day
  if (rules.inactive && a.last && now - Date.parse(a.last) >= rules.inactive * day)
    result.push('inactive')
  if (rules.rare && age >= 90 && a.posts > 0 && (a.posts * 30) / age < rules.rare) result.push('rare')
  if (rules.muted && a.muted) result.push('muted')
  if (rules.none && a.posts === 0) result.push('none')
  if (rules.oneWay && a.mutual === false) result.push('oneWay')
  if (
    rules.keywords
      .split(',')
      .some((k) => k.trim() && a.bio?.toLowerCase().includes(k.trim().toLowerCase()))
  )
    result.push('keywords')
  return result
}
export function sortBy(key, order) {
  return (a, b) => {
    const x = a[key],
      y = b[key]
    if (x == null || y == null) return Number(x == null) - Number(y == null)
    return order * (typeof x === 'string' ? x.localeCompare(y) : x - y)
  }
}
