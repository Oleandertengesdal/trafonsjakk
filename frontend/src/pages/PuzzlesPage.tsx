// Puzzles: the rated trainer, the daily puzzle, Puzzle Rush and the group's puzzle leaderboard.
import { Route, Routes } from 'react-router'
import { Puzzle } from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { DailyPuzzle } from '../components/puzzle/DailyPuzzle'
import { PuzzleLeaderboard } from '../components/puzzle/PuzzleLeaderboard'
import { PuzzleRush } from '../components/puzzle/PuzzleRush'
import { PuzzleTabs } from '../components/puzzle/PuzzleTabs'
import { PuzzleTrainer } from '../components/puzzle/PuzzleTrainer'
import { useI18n } from '../i18n/I18nProvider'
import { NotFoundPage } from './NotFoundPage'

export function PuzzlesPage() {
  const t = useI18n().t.puzzles
  return (
    <>
      <div className="-mb-2 sm:-mb-3">
        <PageHeader icon={<Puzzle />} title={t.title} description={t.description} action={<PuzzleTabs />} />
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
