import type { CSSProperties } from 'react'

// The squares of every react-chessboard board. The transition makes a last-move highlight fade in and out
// (--dur-base) instead of blinking; reduced motion makes it instant (index.css).
const fade = 'background-color var(--dur-base) var(--ease-standard)'
export const BOARD_LIGHT: CSSProperties = { backgroundColor: '#f3e6d0', transition: fade }
export const BOARD_DARK: CSSProperties = { backgroundColor: '#b86a58', transition: fade }
/** The last move's two squares. */
export const LAST_MOVE: CSSProperties = { backgroundColor: 'rgb(226 177 74 / 0.5)' }
/** The picked-up piece. */
export const PICKED: CSSProperties = { boxShadow: 'inset 0 0 0 3px rgb(31 41 51 / 0.55)' }
/** A king in check: a red glow behind it, on top of whatever else the square is marked with. */
export const IN_CHECK: CSSProperties = {
  backgroundImage: 'radial-gradient(circle, rgb(222 30 30 / 0.95) 0%, rgb(222 30 30 / 0.75) 38%, rgb(222 30 30 / 0) 72%)',
}

/** A square's styles with the mark for a king in check added. */
export function withCheck(styles: Record<string, CSSProperties>, king: string | null): Record<string, CSSProperties> {
  return king ? { ...styles, [king]: { ...styles[king], ...IN_CHECK } } : styles
}
