// The colours of every board, chosen in Settings and remembered on this device. The colours themselves are in
// index.css, by <html data-board>; red has no attribute, so it needs nothing stored.
export const BOARD_COLOURS = ['red', 'slate', 'wood', 'green'] as const
export type BoardColour = (typeof BOARD_COLOURS)[number]
const KEY = 'tf-board'

export function getBoardColour(): BoardColour {
  try {
    const stored = localStorage.getItem(KEY)
    return BOARD_COLOURS.find((c) => c === stored) ?? 'red'
  } catch {
    return 'red'
  }
}

export function applyBoardColour(colour: BoardColour = getBoardColour()) {
  if (colour === 'red') delete document.documentElement.dataset.board
  else document.documentElement.dataset.board = colour
}

export function setBoardColour(colour: BoardColour) {
  try {
    localStorage.setItem(KEY, colour)
  } catch {
    /* storage unavailable: it still applies for this visit */
  }
  applyBoardColour(colour)
}
