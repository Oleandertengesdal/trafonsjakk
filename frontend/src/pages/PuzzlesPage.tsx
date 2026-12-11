// Puzzles: the rated trainer, the daily puzzle, Puzzle Rush and the group's puzzle leaderboard.
import { Route, Routes, useParams } from 'react-router'
import { Puzzle } from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { DailyPuzzle } from '../components/puzzle/DailyPuzzle'
import { PuzzleLeaderboard } from '../components/puzzle/PuzzleLeaderboard'
import { PuzzleRush } from '../components/puzzle/PuzzleRush'
import { PuzzleTabs } from '../components/puzzle/PuzzleTabs'
import { PuzzleTrainer } from '../components/puzzle/PuzzleTrainer'
import { useI18n } from '../i18n/I18nProvider'
import { NotFoundPage } from './NotFoundPage'
import { usePageTitle } from '../lib/usePageTitle'

export function PuzzlesPage() {
  const t = useI18n().t.puzzles
  // Each tab names itself in the browser tab; an unknown sub-path leaves the title to the 404 page
  const sub = useParams()['*'] ?? ''
  const tab = ({ '': null, daily: t.tabs.daily, rush: t.tabs.rush, leaderboard: t.tabs.leaderboard } as Record<string, string | null>)[sub.replace(/\/$/, '')]
  usePageTitle(tab === undefined ? null : tab ? `${tab} · ${t.title}` : t.title)
  return (
    <>
      {/* On a phone the board comes first: no description, so the board and its buttons fit on the screen */}
      <div className="-mb-2 sm:-mb-3">
        <PageHeader icon={<Puzzle />} title={t.title} description={<span className="hidden sm:inline">{t.description}</span>} action={<PuzzleTabs />} />
      </div>
      <Routes>
        <Route index element={<PuzzleTrainer />} />
        <Route path="daily" element={<DailyPuzzle />} />
        <Route path="rush" element={<PuzzleRush />} />
        <Route path="leaderboard" element={<PuzzleLeaderboard />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  )
}
