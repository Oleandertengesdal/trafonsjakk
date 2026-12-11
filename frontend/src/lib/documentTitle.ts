// The tab title, from parts several places set: the number of things waiting online (the app shell), a
// page's own prefix ("Your move" on a game) and the page's name (usePageTitle). Set through here, they don't
// undo each other: "(2) Your move · Alice v Bob · Trafonsjakk".
let base: string | null = null
let count = 0
let prefix: string | null = null
let page: string | null = null
let pageToken = 0

function render() {
  base ??= document.title
  document.title = `${count > 0 ? `(${count}) ` : ''}${prefix ? `${prefix} · ` : ''}${page ? `${page} · ` : ''}${base}`
}

/** How many things wait for you (your move, challenges): "(2) Trafonsjakk". */
export function setWaitingCount(n: number) {
  count = n
  render()
}

/** A page's own word first ("Your move · …"); null to take it away. */
export function setTitlePrefix(p: string | null) {
  prefix = p
  render()
}

/**
 * The page's name ("Games", a player's name), between the prefix and the site name. Returns a function that
 * takes it away again, unless another page has set its own name since.
 */
export function setPageTitle(title: string | null): () => void {
  const token = ++pageToken
  page = title?.trim() || null
  render()
  return () => {
    if (token !== pageToken) return
    page = null
    render()
  }
}

/** Back to the plain title (tests). */
export function resetTitle() {
  if (base !== null) document.title = base
  base = null
  count = 0
  prefix = null
  page = null
}
