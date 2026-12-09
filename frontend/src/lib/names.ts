/**
 * Club members often put a nickname in quotes in their name: `Oskar "P står for Passant" Rasmussen`.
 * These helpers split it out, so tight spots can show the name without it (or on its own line).
 */
export interface NameParts {
  /** The name as written. */
  full: string
  /** The name without the nickname ("Oskar Rasmussen"); the full name when there is no nickname. */
  plain: string
  /** The nickname without its quotes, or null. */
  nickname: string | null
  /** What comes before and after the nickname, and the nickname with its quotes as typed, for rendering it in place. */
  before: string
  quoted: string
  after: string
}

// A nickname is a quoted run that starts at the beginning or after a space and ends at the end or before a space,
// so apostrophes inside names (O'Neil, Ma'ruf) are left alone.
const NICKNAME = /(^|\s)["“”„«»'‘’]([^"“”„«»]+?)["“”«»'’](?=\s|$)/

export function nameParts(realName: string): NameParts {
  const full = realName.trim()
  const m = NICKNAME.exec(full)
  if (!m || !m[2].trim()) return { full, plain: full, nickname: null, before: full, quoted: '', after: '' }
  const start = m.index + m[1].length
  const before = full.slice(0, start).trim()
  const after = full.slice(m.index + m[0].length).trim()
  const plain = [before, after].filter(Boolean).join(' ')
  return { full, plain: plain || full, nickname: m[2].trim(), before, quoted: m[0].trim(), after }
}

/** The name without a quoted nickname. */
export const plainName = (realName: string) => nameParts(realName).plain

/** What to call someone in a sentence: the first word of their name, skipping a nickname. */
export function firstName(realName: string) {
  const { plain } = nameParts(realName)
  return plain.split(/\s+/)[0] || plain
}
