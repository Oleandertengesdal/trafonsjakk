// The online games being played, for the Watch page (and the TV screen). One small request for all of
// them: the position and the clock of each, never the moves or the chat.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { onlineApi } from '../../api/endpoints'
import type { Watch, WatchGame } from '../../api/types'
import { useI18n } from '../../i18n/I18nProvider'
import { speedOf } from '../../lib/onlineClock'

export const WATCH_KEY = ['online', 'watch'] as const

/** As fetched, with when the answer arrived: the clocks count down from there (as on the game page). */
export type ReceivedWatch = Watch & { receivedAt: number }

/**
 * How often to ask: every 2 s while a clock game is on (an unchanged answer is an empty 204), every 15 s
 * otherwise. Never while the tab is hidden: the page catches up as soon as it's looked at again.
 */
export const watchPollMs = (w: Watch | undefined) => (w && w.live.length > 0 ? 2_000 : 15_000)

export function useWatch() {
  const qc = useQueryClient()
  return useQuery({
    queryKey: WATCH_KEY,
    queryFn: async (): Promise<ReceivedWatch> => {
      const had = qc.getQueryData<ReceivedWatch>(WATCH_KEY)
      const res = await onlineApi.watch(had?.version)
      // Nothing changed: keep what we have, clocks still counting from when it came
      if (!res) return had!
      return { ...res, receivedAt: Date.now() }
    },
    refetchInterval: (query) => watchPollMs(query.state.data),
    refetchIntervalInBackground: false,
  })
}

/** "Blitz 5+3", for a clock game. */
export function useClockLabel() {
  const w = useI18n().t.watch
  return (g: WatchGame) => `${w.speeds[speedOf(g.timeControl)]} ${g.timeControl.label}`
}
