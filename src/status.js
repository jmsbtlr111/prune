// Local review clues, never an account state or instruction to unfollow.
export const kinds = {
  acquired: 'Acquisition',
  closed: 'Shutdown',
  inactive: 'Deactivation',
  moved: 'Moved account',
  merged: 'Merger / transition',
}
export const sources = {
  bio: 'Bio',
  own: 'Own latest post',
  quote: 'Quote',
  repost: 'Repost',
  reply: 'Reply',
  unknown: 'Unverified post',
}
export const levels = ['Context only', 'Possible', 'Direct wording']
const career =
  /\b(?:co[- ]?founder|founder|founded|built|ceo|cto|coo|cmo|investor|advisor|alumni?|previously|formerly|former|prev|past life|ex[- ]\w+|my (?:last|first|previous) (?:startup|company))\b/i
const reported =
  /\b(?:congrats|congratulations|congratulate|rumou?rs?|reportedly|breaking|hearing|they|their|if|might|could|possibly)\b/i
const negated =
  /\b(?:not|never|isn't|aren't|wasn't|weren't|hasn't|haven't|won't|don't|didn't|no plans to|no longer planning to)\b[^.!?;]{0,36}$/i
// Group rules by event, not by source: the same phrase can come from a
// profile, a first-hand announcement or an unrelated quoted organization.
function phrases(...patterns) {
  return new RegExp(`\\b(?:${patterns.map((p) => p.source).join('|')})\\b`, 'i')
}
const patterns = {
  acquired: phrases(
    /(?:acquired|acq(?:\.|'d)?|acqui[- ]?hired) by/,
    /(?:got|were|was|been|being|is) acquired/,
    /acquired(?=\s*(?:$|[)\]]))|acquired us|sold to/,
    /(?:we|our (?:company|team)) (?:have |has )?agreed to (?:be acquired|sell)/,
  ),
  closed: phrases(
    /defunct|permanent shutdown|shut(?:ting)?[- ]down|shutdown of (?:our|this)|our shutdown/,
    /(?:we(?:'re| are)|our (?:company|service) is) (?:closing|sunsetting)/,
    /clos(?:ed|ing) (?:down|our doors|for good)|closed permanently|permanently closed|(?:^|now )closed(?=[.!]?$)/,
    /(?:has been|is being|will be) sunset|(?:wind(?:ing)?|wound) down|ceas(?:ed|ing) (?:operations|trading)/,
    /(?:has been |is |was )?(?:discontinued|sunsetted)|no longer (?:operating|in business|available|open)/,
    /permanently offline|end of service|out of business/,
  ),
  inactive: phrases(
    /deactivated|decommissioned|deactivating (?:this|my|our) account/,
    /no longer (?:active|monitored|maintained|in use|used|posting|tweeting|updating|on (?:twitter|x))/,
    /not (?:active|monitored|in use|posting|tweeting)/,
    /(?:account|profile|page|handle) (?:is |has been )?(?:inactive|archived|retired|abandoned|closed|disabled|dormant)/,
    /(?:inactive|archived|retired|abandoned|disabled|dormant) (?:account|profile|page|handle)/,
    /(?:this is (?:my|our)|our) (?:last|final) (?:tweet|post)|last (?:tweet|post) (?:here|on this account)/,
    /^(?:inactive|archived|dormant)/,
  ),
  moved: phrases(
    /moved (?:over )?to|migrated to|(?:we've|we have|this account has) moved/,
    /(?:follow|find) (?:us|me) (?:now |instead )?(?:at |on )?@\w+|new (?:handle|account)\s*[:\-]?\s*@\w+/,
  ),
  merged: phrases(
    /merged (?:with|into)|now (?:a )?part of|joined forces with|(?:we're|we are|our team is) joining/,
  ),
}
function normalize(value) {
  return typeof value === 'string'
    ? value.normalize('NFKC').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim()
    : ''
}

// Require a self-reference or the account's own name for an announcement.
// A first-person quote or forwarded message is never treated as first-hand.
function selfSubject(a, before, phrase) {
  const prefix = before.toLowerCase().trim()
  const subject = prefix
    .replace(
      /\b(?:(?:has|have|is|are|will|be|being|recently|officially|permanently|been|now|finally) ?)+$/,
      '',
    )
    .trim()
  return (
    /\b(?:we|we've|we're|we'll|our team|our company|this (?:account|profile|page)|our account|my account)$/.test(
      subject,
    ) ||
    [a.name, a.username && '@' + a.username].some((name) => {
      const n = normalize(name).toLowerCase()
      return n && (subject === n || subject.endsWith(' ' + n))
    }) ||
    /^(?:we\b|our\b|this account|acquired us|(?:closing|closed) our doors|deactivating (?:this|my|our) account)/i.test(
      phrase,
    )
  )
}

function scan(a, value, source, context, description) {
  const text = normalize(value)
  if (!text) return []
  // Preserve offsets for the evidence excerpt, but don't classify text in URLs.
  const searchable = text.replace(/https?:\/\/\S+/gi, (value) => ' '.repeat(value.length))
  const result = []
  for (const [kind, pattern] of Object.entries(patterns)) {
    let match = pattern.exec(searchable)
    // Active voice is only relevant if this account is the acquisition target.
    if (!match && kind === 'acquired') {
      const verb = /\bacquired (?:(?:the )?company )?/i.exec(searchable)
      if (verb) {
        const target = searchable.slice(verb.index + verb[0].length).toLowerCase()
        const name = [a.name, a.username && '@' + a.username]
          .map(normalize)
          .find(
            (n) =>
              n.length > 2 && target.startsWith(n.toLowerCase()) && !/\w/.test(target[n.length] ?? ''),
          )
        if (name)
          match = {
            index: verb.index,
            0: searchable.slice(verb.index, verb.index + verb[0].length + name.length),
          }
      }
    }
    if (!match) continue
    const phrase = match[0],
      before = searchable.slice(0, match.index),
      after = searchable.slice(match.index + phrase.length)
    if (
      negated.test(before) ||
      /^(?:\s+)(?:temporarily|for maintenance|for the weekend|for today|for the holidays)\b/i.test(after)
    )
      continue
    const history = career.test(text) && !['inactive', 'moved'].includes(kind)
    const unclear =
      (kind === 'acquired' && /^\s+by us\b/i.test(after)) ||
      reported.test(text) ||
      /^\s*\?/.test(after) ||
      /\b(?:temp(?:orarily)?|hiatus|for now|on a break|(?:previous|old|other) account|government shutdown)\b/i.test(
        text,
      )
    const relatedClosure =
      kind === 'closed' &&
      /\band(?: (?:are|will be))?\s*$/i.test(before) &&
      result.some((e) => e.kind === 'acquired' && e.level === 2)
    const self =
      relatedClosure ||
      selfSubject(a, before, phrase) ||
      (kind === 'acquired' && /^acquired (?!by\b)/i.test(phrase))
    const passiveAccount =
      source === 'bio' &&
      (kind === 'inactive' || kind === 'closed') &&
      (!before.trim() ||
        /\b(?:account|company|profile|page|we|we're|we are|this account is|we have|we've)$/i.test(
          before.trim(),
        ))
    let level = 1,
      reason = 'Check which company or account the statement describes.'
    if (context) {
      level = 0
      reason = description + (history ? ' Also mentions career history.' : '')
    } else if (history) {
      level = 0
      reason = 'Possible career history, not the status of this account.'
    } else if (unclear) {
      level = 0
      reason = 'May be news, speculation or a temporary change.'
    } else if (source === 'own' && !self) {
      level = 0
      reason = 'Written by this account, but the subject may be someone else.'
    } else if (kind === 'moved' || kind === 'merged') {
      reason = 'A transition does not necessarily mean this account closed.'
    } else if (self || passiveAccount) {
      level = 2
      reason = 'Appears to describe this account or its organization. Verify the context.'
    }
    result.push({
      kind,
      source,
      level,
      history,
      reason,
      phrase,
      before: (before.length > 65 ? '…' : '') + text.slice(Math.max(0, match.index - 65), match.index),
      after:
        text.slice(match.index + phrase.length, match.index + phrase.length + 80) +
        (after.length > 80 ? '…' : ''),
    })
  }
  return result
}

const referenceTypes = { retweeted: 'repost', reposted: 'repost', quoted: 'quote', replied_to: 'reply' }
export function assessStatus(a) {
  const evidence = scan(a, a.bio, 'bio', false)
  const post = a.latestPost
  const refs = Array.isArray(post?.references)
    ? post.references.map((r) => r || { type: 'unknown' })
    : null
  const hasText = !!normalize(post?.text)
  const missing = []
  if (!normalize(a.bio)) missing.push('bio')
  if (!hasText) missing.push('latest post text')
  if (!post?.authorId) missing.push('author')
  if (!refs || refs.some((ref) => !Object.hasOwn(referenceTypes, ref.type))) missing.push('post type')
  if (post) {
    const repost =
      refs?.some((ref) => referenceTypes[ref.type] === 'repost') || /^RT\s+@/i.test(normalize(post.text))
    const relation = repost ? 'repost' : refs?.length ? referenceTypes[refs[0].type] || 'unknown' : null
    const source = relation || (a.id && post.authorId === a.id && refs ? 'own' : 'unknown')
    const context = source !== 'own'
    const description =
      source === 'unknown'
        ? 'Authorship or post type is missing or does not match.'
        : context
          ? `${sources[source]} context, not a standalone announcement.`
          : undefined
    evidence.push(...scan(a, post.text, source, context, description))
    for (const ref of refs ?? []) {
      const type = referenceTypes[ref.type] || 'unknown'
      if (!normalize(ref.text)) {
        if (type !== 'reply') missing.push('referenced text')
        continue
      }
      if (type === 'reply' || (repost && normalize(post.text) === normalize(ref.text))) continue
      evidence.push(
        ...scan(
          a,
          ref.text,
          type,
          true,
          'Text from a referenced post, not this account’s own statement.',
        ),
      )
    }
  }
  evidence.sort((x, y) => y.level - x.level)
  return {
    evidence,
    missing: [...new Set(missing)],
    hasText,
    attributed: hasText && !!post?.authorId && !missing.includes('post type'),
  }
}

export const statusKinds = { '': 'All changes', ...kinds, both: 'Acquisition + shutdown' }
export const statusSources = {
  '': 'All evidence',
  likely: 'Exclude context only',
  strong: 'Direct wording',
  bio: 'Bio',
  own: 'Own latest post',
  reference: 'Quote / repost',
  history: 'Possible career history',
  uncertain: 'Context only',
}
export function statusCandidates(accounts, kind = '', source = '') {
  const rows = []
  for (const a of accounts) {
    if (a.safe) continue
    const evidence = a.status.evidence.filter((e) => {
      if (source === 'likely') return e.level > 0
      if (source === 'strong') return e.level === 2
      if (source === 'history') return e.history
      if (source === 'reference') return ['quote', 'repost'].includes(e.source)
      if (source === 'uncertain') return e.level === 0
      return !source || e.source === source
    })
    const both = kind === 'both'
    if (both && !['acquired', 'closed'].every((k) => evidence.some((e) => e.kind === k && e.level > 0)))
      continue
    const lead = evidence.find(
      (e) => !kind || (both ? ['acquired', 'closed'].includes(e.kind) && e.level > 0 : e.kind === kind),
    )
    if (lead) rows.push({ ...a, lead })
  }
  // Sort by evidence strength only. Inactivity alone cannot qualify someone.
  return rows.sort((a, b) => b.lead.level - a.lead.level)
}
