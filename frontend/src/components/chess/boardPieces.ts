// The pieces of a position by square, read from its FEN: no chess rules, so small pages can use it too.
export type PieceCode = `${'w' | 'b'}${'K' | 'Q' | 'R' | 'B' | 'N' | 'P'}`

const FILES = 'abcdefgh'
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR'

/** The pieces of a FEN (or "start") by square ("e4" → "wP"). */
export function piecesOf(fen: string): Map<string, PieceCode> {
  const out = new Map<string, PieceCode>()
  ;(fen === 'start' ? START : fen)
    .split(' ')[0]
    .split('/')
    .forEach((row, r) => {
      let file = 0
      for (const c of row) {
        if (/\d/.test(c)) {
          file += Number(c)
        } else {
          out.set(`${FILES[file]}${8 - r}`, `${c === c.toUpperCase() ? 'w' : 'b'}${c.toUpperCase()}` as PieceCode)
          file++
        }
      }
    })
  return out
}
