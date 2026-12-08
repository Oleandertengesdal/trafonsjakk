// The tab title, from parts several places set: the number of things waiting online (the app shell) and a
// page's own prefix ("Your move" on a game). Set through here, they don't undo each other.
let base: string | null = null
let count = 0
let prefix: string | null = null

function render() {
  base ??= document.title
  document.title = `${count > 0 ? `(${count}) ` : ''}${prefix ? `${prefix} · ` : ''}${base}`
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

/** Back to the plain title (tests). */
export function resetTitle() {
  if (base !== null) document.title = base
  base = null
  count = 0
  prefix = null
}
