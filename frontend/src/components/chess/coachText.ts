// What the coach says about a move, in words: pure, so it can be tested without the board.
import type { MoveReview } from '../../chess/analysis'
import type { Dict } from '../../i18n/en'

/** "12. Nf3" for White's move, "12... Nf6" for Black's. */
export function numbered(ply: number, san: string) {
  const n = Math.floor((ply - 1) / 2) + 1
  return ply % 2 === 1 ? `${n}. ${san}` : `${n}... ${san}`
}

/** The coach's sentences about one move: a headline and what lies behind it. */
export function coachText(m: MoveReview, prev: MoveReview | undefined, t: Dict, decimal: (n: number) => string): { headline: string; detail: string } {
  const r = t.review
  const move = numbered(m.ply, m.san)
  if (!m.analysed || !m.kind) return { headline: move, detail: r.notAnalysed }
  const best = m.bestSan ? numbered(m.ply, m.bestSan) : null
  const bestWas = best ? ` ${r.bestWas(best)}` : ''
  const headline = r.headline[m.kind](move)
  let detail: string
  switch (m.kind) {
    case 'brilliant':
      detail = m.sacrifice ? r.sacrifice(r.piece[m.sacrifice]) : r.best
      break
    case 'great':
      detail = m.winBefore >= 70 ? r.onlyWins : m.winBefore >= 35 ? r.onlyHolds : r.onlySaves
      break
    case 'best':
      detail = r.best
      break
    case 'excellent':
      detail = best ? r.excellent(best) : r.best
      break
    case 'good':
      detail = best ? r.good(best) : r.best
      break
    case 'book':
      detail = r.book(m.opening)
      break
    case 'forced':
      detail = r.forced
      break
    case 'miss': {
      const what = prev?.hangs ? r.missedPiece(r.piece[prev.hangs]) : prev?.kind === 'blunder' ? r.missedBlunder : r.missedMistake
      detail = r.missed(what) + bestWas
      break
    }
    default:
      detail = (cost(m, t, decimal) ?? '') + bestWas
  }
  return { headline, detail: detail.trim() }
}

/** Why a bad move is bad, most telling reason first. */
function cost(m: MoveReview, t: Dict, decimal: (n: number) => string): string | null {
  const r = t.review
  if (m.allowedMate !== null) return r.allowsMate(m.allowedMate)
  if (m.missedMate !== null) return r.missesMate(m.missedMate)
  if (m.hangs) return r.givesAway(r.piece[m.hangs])
  if (m.pawnsLost !== null && m.pawnsLost >= 0.1) return r.costs(decimal(m.pawnsLost), Math.round(m.pawnsLost * 10) === 10)
  return null
}
