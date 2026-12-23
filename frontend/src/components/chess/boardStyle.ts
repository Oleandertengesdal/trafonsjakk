import type { CSSProperties } from 'react'

// The squares of every react-chessboard board. The transition makes a last-move highlight fade in and out
// (--dur-base) instead of blinking; reduced motion makes it instant (index.css).
const fade = 'background-color var(--dur-base) var(--ease-standard)'
// The colours themselves are CSS variables (index.css), so a choice in Settings reaches every board at once.
export const LIGHT = 'var(--board-light)'
export const DARK = 'var(--board-dark)'
export const BOARD_LIGHT: CSSProperties = { backgroundColor: LIGHT, transition: fade }
export const BOARD_DARK: CSSProperties = { backgroundColor: DARK, transition: fade }
/** The same two squares under the last move's gold, for a board drawn without layers (MiniBoard). */
export const LIGHT_MOVED = 'var(--board-light-moved)'
export const DARK_MOVED = 'var(--board-dark-moved)'

/** The look of every react-chessboard board: spread into its options. */
export const BOARD_LOOK = {
  lightSquareStyle: BOARD_LIGHT,
  darkSquareStyle: BOARD_DARK,
  lightSquareNotationStyle: { color: 'color-mix(in srgb, var(--board-dark) 70%, black)' },
  darkSquareNotationStyle: { color: LIGHT },
}
/** The last move's two squares. */
export const LAST_MOVE: CSSProperties = { backgroundColor: 'rgb(236 180 60 / 0.5)' }
/** The picked-up piece. */
export const PICKED: CSSProperties = { boxShadow: 'inset 0 0 0 3px rgb(31 41 51 / 0.55)' }
/** A king in check: the whole square burns red, darker towards its edge so it stands out on the red board too. */
export const IN_CHECK: CSSProperties = {
  backgroundImage: 'radial-gradient(circle, rgb(255 52 44) 0%, rgb(236 16 16 / 0.95) 42%, rgb(140 0 8 / 0.8) 100%)',
}

/** A square's styles with the mark for a king in check added. */
export function withCheck(styles: Record<string, CSSProperties>, king: string | null): Record<string, CSSProperties> {
  return king ? { ...styles, [king]: { ...styles[king], ...IN_CHECK } } : styles
}
