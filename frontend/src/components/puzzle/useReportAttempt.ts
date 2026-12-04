// Sends your try at a puzzle and keeps your puzzle stats on the page up to date with the answer.
import { useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { puzzlesApi } from '../../api/endpoints'
import type { PuzzleAttemptResult, PuzzleStats } from '../../api/types'
import { useErrorText } from '../../i18n/useErrorText'
import { useToast } from '../ui/Toast'

export const puzzleKeys = {
  me: ['puzzles', 'me'] as const,
  themes: ['puzzles', 'themes'] as const,
  daily: ['puzzles', 'daily'] as const,
  leaderboard: ['puzzles', 'leaderboard'] as const,
  next: (theme: string, round: number) => ['puzzles', 'next', theme, round] as const,
}

/** Reports a try; null (and a toast) when it couldn't be saved. */
export function useReportAttempt() {
  const qc = useQueryClient()
  const toast = useToast()
  const errorText = useErrorText()
  return useCallback(
    async (id: string, solved: boolean, seconds: number): Promise<PuzzleAttemptResult | null> => {
      try {
        const res = await puzzlesApi.attempt(id, solved, seconds)
        qc.setQueryData<PuzzleStats>(puzzleKeys.me, (old) =>
          old && {
            ...old,
            rating: res.rating,
            history: res.rated ? [...old.history, { at: new Date().toISOString(), rating: res.after }] : old.history,
          },
        )
        void qc.invalidateQueries({ queryKey: puzzleKeys.leaderboard })
        return res
      } catch (e) {
        toast(errorText(e), 'error')
        return null
      }
    },
    [qc, toast, errorText],
  )
}
