import { day } from './model'

const examples = [
  [
    'Alex Morgan',
    'alexmorgan',
    11,
    481,
    12480,
    false,
    2541,
    false,
    'Product designer & occasional photographer. Previously building design tools.',
  ],
  [
    'Launchpad',
    'launchpadhq',
    'launch',
    23,
    8421,
    false,
    48,
    false,
    'A weekly roundup of the best new tools for founders.',
  ],
  [
    'Sophie Chen',
    'sophiechen',
    47,
    247,
    3245,
    true,
    918,
    false,
    'Writing about startups, psychology, and life in San Francisco.',
  ],
  [
    'Crypto Pulse',
    'cryptopulse',
    'pulse',
    2,
    86400,
    false,
    29184,
    true,
    'Crypto market insights, charts, and daily token updates.',
    true,
  ],
  [
    'Daniel Brooks',
    'danielbrooks',
    12,
    815,
    1562,
    false,
    61,
    false,
    'Indie developer building on the web.',
  ],
  ['Maya Patel', 'mayapatel', 5, 13, 982, true, 34, false, 'Reader, runner and climate writer.'],
  [
    'Design Weekly',
    'designweekly',
    'design',
    307,
    24820,
    false,
    2184,
    false,
    'Bringing you new perspectives in design every week.',
    true,
  ],
  ['Marcus Reed', 'marcusreed', 33, null, 607, false, 0, false, 'Engineering leader based in Brooklyn.'],
  [
    'Emily Park',
    'emilypark',
    20,
    615,
    7240,
    true,
    2108,
    false,
    'Product at North Studio. Thoughts are my own.',
  ],
  ['Noah Carter', 'cartern', 60, 2, 21300, false, 10548, true, 'Personal finance and daily news.'],
]
const first = [
  'Oliver',
  'Hannah',
  'Jack',
  'Ava',
  'Leo',
  'Emma',
  'Kai',
  'Lucy',
  'Adrian',
  'Aria',
  'Thomas',
  'Ella',
  'Liam',
  'Ruby',
  'Isaac',
  'Erin',
  'Caleb',
  'Isla',
  'Ryan',
  'Olivia',
  'Felix',
  'Amelia',
  'Aaron',
  'Sarah',
  'Jordan',
  'Julia',
]
const last =
  'Foster Kim Anders Rivera Bell Young Wright Perry Allen Williams Weber Jones Evans Haynes Lee Clark Cooper Grant Bowen Nguyen Bailey Ford Cole West Powell Wilson Green Park Scott Xu Taylor Shaw Lane King Jones Mills Woods Hughes Gray Harris Brown Myers Kim Silva Hall Ward Lopez Stone Price Hernandez Mason Brooks James Cohen Cook Roberts Hill Singh Davis Park Wu Lin Garcia Chen Singh Rodriguez Watson Lin Miller Black Roberts Morris Campbell Anderson Wang Ahmed Moore Khan Roy Nelson Turner'.split(
    ' ',
  )
const pictures = [
  11, 47, 12, 5, 33, 20, 60, 32, 52, 44, 15, 49, 53, 57, 13, 25, 68, 41, 59, 9, 65, 16, 7, 31, 3, 8,
]
const bios = [
  'Sharing what I learn about technology & startups.',
  'Illustration, design and art direction.',
  'Photography, music and a bit of everything else.',
  'Building open source projects.',
  'Product and growth. Based in NYC.',
  'Travel and lifestyle blogger.',
  'Climate, cities and culture.',
  'Startups and investing.',
]
const exampleChanges = {
  11: 'Our studio has been acquired by North. We have closed our doors.',
  12: 'This account is no longer monitored. Find us at @sample_team.',
  13: 'Founder of a studio acquired by Example. Now working on a new project.',
  14: 'Product updates. Now part of a larger team.',
}
const stamp = (n) => new Date(Date.now() - n * day).toISOString()
export function demoAccount(i) {
  const name = first[i % 26] + ' ' + last[Math.floor(i / 26) % last.length]
  const flagged = i < 342,
    type = i % 9
  const [display, username, picture, days, followers, mutual, posts, muted, bio, verified] = examples[
    i
  ] ?? [
    name,
    name.toLowerCase().replace(' ', '') + i,
    pictures[i % 26],
    flagged && type === 8 ? null : flagged && type < 5 ? 185 + ((i * 367) % 1030) : (i * 133) % 118,
    (i * 7013) % 27142,
    i % 3 === 0,
    flagged && type === 8
      ? 0
      : flagged && [1, 5, 6].includes(type)
        ? 2 + (i % 96)
        : 513 + ((i * 127) % 20236),
    flagged && type === 7,
    bios[i % 8],
    i % 11 === 0,
  ]
  return {
    id: String(i),
    name: display,
    username,
    bio: exampleChanges[i] ?? bio,
    verified,
    muted,
    followers,
    mutual,
    posts,
    joined: stamp(1500 + (i % 1600)),
    avatar: typeof picture === 'number' ? `/avatars/${picture}.jpg` : null,
    logo: typeof picture === 'string' ? picture : null,
    last: days == null ? null : stamp(days),
  }
}
export function demoState() {
  return {
    safe: Array.from({ length: 48 }, (_, i) => String(500 + i)),
    history: Array.from({ length: 24 }, (_, i) => ({ ...demoAccount(i + 2000), removed: stamp(i + 1) })),
  }
}
