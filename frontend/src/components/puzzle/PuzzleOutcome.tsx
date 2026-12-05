import { ExternalLink } from 'lucide-react'
import type { Puzzle, PuzzleAttemptResult } from '../../api/types'
import { useI18n } from '../../i18n/I18nProvider'
import { RatingDelta } from '../chess/ResultMark'
import { themeName } from './puzzleText'

/** After a puzzle: what it did to your rating, and what the puzzle was (its rating, themes and game). */
export function PuzzleOutcome({ puzzle, result }: { puzzle: Puzzle; result: PuzzleAttemptResult | null }) {
  const { t } = useI18n()
  const p = t.puzzles
  return (
    <div className="flex flex-col gap-3 border-t border-line pt-4">
      {result &&
        (result.rated ? (
          <p className="flex flex-wrap items-baseline gap-x-2 text-[0.9375rem]">
            <span className="font-medium tabular-nums">{p.ratingNow(result.after)}</span>
            <RatingDelta before={result.before} after={result.after} className="text-base" />
          </p>
        ) : (
          <p className="text-[0.9375rem] text-muted">{p.notRated}</p>
        ))}
      <p className="text-sm text-muted tabular-nums">{p.puzzleRating(puzzle.rating)}</p>
      {puzzle.themes.length > 0 && (
        <ul aria-label={p.themes} className="flex flex-wrap gap-1.5">
          {puzzle.themes.map((id) => (
            <li key={id} className="rounded-full bg-raised px-2.5 py-0.5 text-[0.8125rem] text-muted">
              {themeName(t, id)}
            </li>
          ))}
        </ul>
      )}
      {puzzle.gameUrl && (
        <a
          href={puzzle.gameUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-accent underline-offset-4 hover:underline"
        >
          {p.lichessGame}
          <ExternalLink aria-hidden className="size-3.5" />
        </a>
      )}
    </div>
  )
}
