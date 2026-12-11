import { describe, expect, it } from 'vitest'
import { reviewGame, type PositionEval } from '../../chess/analysis'
import { en } from '../../i18n/en'
import { nb } from '../../i18n/nb'
import { coachText, numbered } from './coachText'

const ev = (cp: number, best: string | null = null): PositionEval => ({ score: { cp }, best })
const dec = (n: number) => n.toFixed(1).replace('.', ',')

describe('the coach’s words', () => {
  // 2...Qh4?? leaves the queen to 3.Nxh4; 3.d3 lets it go
  const review = reviewGame(['e4', 'e5', 'Nf3', 'Qh4', 'd3'], [ev(30, 'e2e4'), ev(30, 'e7e5'), ev(30, 'g1f3'), ev(30, 'b8c6'), ev(900, 'f3h4'), ev(40)])
  const say = (ply: number, t = nb) => coachText(review.moves[ply - 1], review.moves[ply - 2], t, dec)

  it('names the piece a blunder gives away, and the better move', () => {
    expect(say(4)).toEqual({ headline: '2... Qh4 er en tabbe', detail: 'Den gir bort dronningen. Beste var 2... Nc6.' })
    expect(say(4, en).detail).toBe('It gives away the queen. Best was 2... Nc6.')
  })

  it('says what a miss let go', () => {
    expect(say(5)).toEqual({ headline: '3. d3 er en bom', detail: 'Sjansen gikk tapt: motstanderen hadde nettopp latt dronningen stå i slag. Beste var 3. Nxh4.' })
  })

  it('says nothing about a move the engine is off for', () => {
    const locked = reviewGame(['e4'], [null, ev(30)])
    expect(coachText(locked.moves[0], undefined, nb, dec)).toEqual({ headline: '1. e4', detail: nb.review.notAnalysed })
  })

  it('numbers moves the usual way', () => {
    expect(numbered(1, 'e4')).toBe('1. e4')
    expect(numbered(4, 'Nf6')).toBe('2... Nf6')
  })
})
