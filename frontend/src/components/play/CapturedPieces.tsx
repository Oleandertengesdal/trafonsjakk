// What a player has taken, small and in a row, with their lead in points. Loaded lazily: it draws the pieces
// of the board's own set.
import { defaultPieces } from 'react-chessboard'
import type { Colour } from '../../api/types'
import { TAKEN_ORDER, type Material } from '../../chess/material'
import { useI18n } from '../../i18n/I18nProvider'

export default function CapturedPieces({ material: m, colour }: { material: Material; colour: Colour }) {
  const p = useI18n().t.play
  const taken = m.takenBy[colour]
  const lead = colour === 'WHITE' ? m.lead : -m.lead
  const side = colour === 'WHITE' ? 'b' : 'w'
  const total = TAKEN_ORDER.reduce((n, k) => n + (taken[k] ?? 0), 0)
  if (total === 0 && lead <= 0) return null
  return (
    <span data-testid="captured" className="flex min-w-0 items-center">
      <span className="sr-only">{p.captured(total, Math.max(0, lead))}</span>
      {TAKEN_ORDER.map((k) => {
        const n = taken[k] ?? 0
        if (n === 0) return null
        return (
          <span key={k} aria-hidden className="mr-1 flex shrink-0">
            {Array.from({ length: n }, (_, i) => (
              // Overlapping, so eight pawns still fit beside the clock on a phone
              <span key={i} className="-mr-[0.4rem] size-4 animate-fade-in [filter:drop-shadow(0_0_0.5px_currentColor)_drop-shadow(0_0_0.5px_currentColor)]">
                {defaultPieces[`${side}${k}`]({ svgStyle: { width: '100%', height: '100%' } })}
              </span>
            ))}
          </span>
        )
      })}
      {lead > 0 && (
        <span aria-hidden className="ml-1.5 text-[0.75rem] font-medium tabular-nums">
          +{lead}
        </span>
      )}
    </span>
  )
}
