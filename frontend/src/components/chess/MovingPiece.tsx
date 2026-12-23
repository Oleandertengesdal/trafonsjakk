// A piece on a react-chessboard board that slides onto its square when it has just moved there (see
// pieceMotion.tsx, which knows the moves).
import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { defaultPieces } from 'react-chessboard'
import { DURATION } from '../../lib/motion'
import type { PieceMotion } from './pieceMotion'

const EASE = 'cubic-bezier(0.2, 0, 0, 1)' // --ease-standard
const PIECE: CSSProperties = { position: 'relative', width: '100%', height: '100%' }

export function MovingPiece({ motion, type, square, svgStyle }: { motion: PieceMotion; type: string; square?: string; svgStyle?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null)
  // Every time the board draws this piece (no deps): the first time it's on a square it moved to, it slides
  // in from where it was, before the browser paints it there
  useLayoutEffect(() => {
    const el = ref.current
    const from = square ? motion.take(square, type) : null
    if (!el || !from || typeof el.animate !== 'function') return
    for (const running of el.getAnimations()) running.cancel()
    // Above the other pieces and squares while it moves (the piece is position: relative). Not part of the
    // animation: with only transform in it, it runs on the compositor, smooth while the page is busy.
    el.style.zIndex = '10'
    const slide = el.animate([{ transform: `translate(${from.x * 100}%, ${from.y * 100}%)` }, { transform: 'translate(0, 0)' }], {
      duration: DURATION.base,
      easing: EASE,
    })
    const done = () => {
      if (el.getAnimations().length === 0) el.style.zIndex = ''
    }
    slide.onfinish = done
    slide.oncancel = done
  })
  // The board makes every piece a nameless button and a Tab stop of its own. The keyboard and screen readers have
  // BoardGrid instead, so here it's only for the mouse and touch.
  useLayoutEffect(() => {
    ref.current?.closest('[aria-roledescription]')?.setAttribute('tabindex', '-1')
  })
  const Svg = defaultPieces[type]
  return (
    <div ref={ref} data-moving-piece={type} style={PIECE}>
      <Svg square={square} svgStyle={svgStyle} />
    </div>
  )
}
