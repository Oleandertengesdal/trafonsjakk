import { ExternalLink } from 'lucide-react'
import type { Puzzle } from '../../api/types'
import { useI18n } from '../../i18n/I18nProvider'
import { themeName } from './puzzleText'

/** After a puzzle: what the puzzle was (its rating, themes and game). */
export function PuzzleOutcome({ puzzle }: { puzzle: Puzzle }) {
  const { t } = useI18n()
  const p = t.puzzles
  return (
    <div className="flex motion-safe:animate-fade-in flex-col gap-3 border-t border-line pt-4">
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
