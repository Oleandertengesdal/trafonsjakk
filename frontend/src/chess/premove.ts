// Premoves: moves lined up during the opponent's turn and played one by one, each the moment they have
// moved, as long as it's still legal then. Used in clock games, where a second matters.
import { Chess, type Square } from 'chess.js'

/** The position with the other side to move (and no en passant), so we can ask where our pieces could go. */
function flipped(fen: string): string {
  const parts = fen.split(' ')
  parts[1] = parts[1] === 'w' ? 'b' : 'w'
  parts[3] = '-'
  return parts.join(' ')
}

/**
 * Squares the piece on {@code square} could go to on our next move, judged from the position now (the
 * opponent's reply is unknown). A pawn may also aim diagonally forward: something could be there to take.
 * A square with one of our own pieces counts too, when this piece guards it: if the opponent takes there,
 * we take back at once. (If they don't, the premove isn't legal and is dropped.)
 */
export function premoveTargets(fen: string, square: Square): Set<string> {
  const targets = new Set<string>()
  try {
    const chess = new Chess(flipped(fen), { skipValidation: true })
    const piece = chess.get(square)
    if (!piece) return targets
    for (const m of chess.moves({ square, verbose: true })) targets.add(m.to)
    if (piece.type === 'p') {
      const file = square.charCodeAt(0)
      const rank = Number(square[1]) + (piece.color === 'w' ? 1 : -1)
      if (rank >= 1 && rank <= 8) {
        for (const f of [file - 1, file + 1]) {
          if (f >= 97 && f <= 104) targets.add(`${String.fromCharCode(f)}${rank}`)
        }
      }
    }
    // Taking back: try an enemy pawn in the place of each of our own pieces
    for (const own of chess.board().flat()) {
      if (!own || own.color !== piece.color || own.type === 'k' || own.square === square || targets.has(own.square)) continue
      chess.remove(own.square)
      chess.put({ type: own.square[1] === '1' || own.square[1] === '8' ? 'n' : 'p', color: own.color === 'w' ? 'b' : 'w' }, own.square)
      if (chess.moves({ square, verbose: true }).some((m) => m.to === own.square)) targets.add(own.square)
      chess.remove(own.square)
      chess.put({ type: own.type, color: own.color }, own.square)
    }
  } catch {
    // An odd position chess.js won't read: no premove then
  }
  return targets
}

/**
 * The premove as a legal move in the position the opponent left us, or null if it no longer is one.
 * A pawn reaching the last rank becomes a queen.
 */
export function legalPremove(fen: string, from: string, to: string): { uci: string; fenAfter: string } | null {
  try {
    const chess = new Chess(fen)
    const move = chess.moves({ square: from as Square, verbose: true }).find((m) => m.to === to && (!m.promotion || m.promotion === 'q'))
    if (!move) return null
    chess.move({ from: move.from, to: move.to, promotion: move.promotion })
    return { uci: `${move.from}${move.to}${move.promotion ?? ''}`, fenAfter: chess.fen() }
  } catch {
    return null
  }
}

export type Premove = { from: string; to: string }

/** How many premoves can be lined up at once. */
export const MAX_PREMOVES = 10

const FILES = 'abcdefgh'

/**
 * The position as it would look with the premoves played, with the opponent still to move: what the
 * board shows while they are lined up, and where the next one is planned from. Only our own pieces
 * move (a pawn reaching the last rank becomes a queen, castling brings the rook along); the opponent's
 * replies are unknown.
 */
export function premovePosition(fen: string, queue: readonly Premove[]): string {
  if (queue.length === 0) return fen
  const [placement, turn, castling = '-', , half = '0', full = '1'] = fen.split(' ')
  const board: (string | null)[][] = placement.split('/').map((row) =>
    [...row].flatMap((c) => (/\d/.test(c) ? Array<null>(Number(c)).fill(null) : [c])),
  )
  const at = (sq: string): [number, number] => [8 - Number(sq[1]), FILES.indexOf(sq[0])]
  const get = (sq: string) => {
    const [r, f] = at(sq)
    return board[r]?.[f] ?? null
  }
  const set = (sq: string, piece: string | null) => {
    const [r, f] = at(sq)
    if (board[r] && f >= 0) board[r][f] = piece
  }
  let rights = castling
  const drop = (letters: string) => {
    for (const l of letters) rights = rights.replace(l, '')
  }

  for (const { from, to } of queue) {
    const piece = get(from)
    if (!piece) continue
    set(from, null)
    const white = piece === piece.toUpperCase()
    const lastRank = white ? '8' : '1'
    set(to, piece.toLowerCase() === 'p' && to[1] === lastRank ? (white ? 'Q' : 'q') : piece)
    if (piece.toLowerCase() === 'k') {
      const step = FILES.indexOf(to[0]) - FILES.indexOf(from[0])
      if (Math.abs(step) === 2) {
        const rank = from[1]
        const [rookFrom, rookTo] = step > 0 ? [`h${rank}`, `f${rank}`] : [`a${rank}`, `d${rank}`]
        set(rookTo, get(rookFrom))
        set(rookFrom, null)
      }
      drop(white ? 'KQ' : 'kq')
    }
    for (const [corner, right] of [['h1', 'K'], ['a1', 'Q'], ['h8', 'k'], ['a8', 'q']] as const) {
      if (from === corner || to === corner) drop(right)
    }
  }

  const rows = board.map((row) => {
    let out = ''
    let empty = 0
    for (const c of row) {
      if (c === null) {
        empty++
      } else {
        if (empty) out += String(empty)
        empty = 0
        out += c
      }
    }
    return empty ? out + String(empty) : out
  })
  return [rows.join('/'), turn, rights || '-', '-', half, full].join(' ')
}
