import type { CSSProperties } from 'react'

// The squares of every react-chessboard board. The transition makes a last-move highlight fade in and out
// (--dur-base) instead of blinking; reduced motion makes it instant (index.css).
const fade = 'background-color var(--dur-base) var(--ease-standard)'
export const BOARD_LIGHT: CSSProperties = { backgroundColor: '#f3e6d0', transition: fade }
export const BOARD_DARK: CSSProperties = { backgroundColor: '#b86a58', transition: fade }
