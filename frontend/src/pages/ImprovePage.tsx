// Improve your game: the mistakes and blunders from your own analysed games, as exercises. From the
// position before the bad move, find a better one; the engine in the browser judges moves that aren't its
// own. Games without an analysis can be analysed right here, so their mistakes turn up too.
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Cpu, GraduationCap, Sparkles, Swords } from 'lucide-react'
import { improveApi } from '../api/endpoints'
import type { ImproveOverview, Mistake } from '../api/types'
import { AnalysePanel } from '../components/improve/AnalysePanel'
import { ExerciseTrainer } from '../components/improve/ExerciseTrainer'
import { ImproveSummary } from '../components/improve/ImproveSummary'
import { MistakeList } from '../components/improve/MistakeList'
import { IMPROVE_KEY, useAnalyseGames } from '../components/improve/useAnalyseGames'
import { useLazyEngine } from '../components/improve/useLazyEngine'
import { PageHeader } from '../components/layout/PageHeader'
import { Button, ButtonLink } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorNotice } from '../components/ui/ErrorNotice'
import { Panel } from '../components/ui/Panel'
import { Segmented } from '../components/ui/Segmented'
import { SkeletonRows } from '../components/ui/Skeleton'
import { useI18n } from '../i18n/I18nProvider'
import { usePageTitle } from '../lib/usePageTitle'

type Filter = 'all' | 'blunders' | 'unsolved'

const matches: Record<Filter, (m: Mistake) => boolean> = {
  all: () => true,
  blunders: (m) => m.judgement === 'BLUNDER',
  unsolved: (m) => !m.solved,
}

/** A training session: the exercises as they were when it started, so the order doesn't jump as you solve them. */
type Session = { queue: Mistake[]; index: number; view: number }

export function ImprovePage() {
  const { t } = useI18n()
  const i = t.improve
  usePageTitle(i.title)
  const overview = useQuery({ queryKey: IMPROVE_KEY, queryFn: improveApi.overview })
  const engine = useLazyEngine()
  const analyser = useAnalyseGames(engine.get)
  const [batch, setBatch] = useState<ImproveOverview['unanalysed']>([])
  const [filter, setFilter] = useState<Filter>('all')
  const [session, setSession] = useState<Session | null>(null)

  const shown = useMemo(() => {
    const list = overview.data?.mistakes.filter(matches[filter]) ?? []
    // Unsolved first (the server sends them that way; keep it so whatever the filter)
    return [...list.filter((m) => !m.solved), ...list.filter((m) => m.solved)]
  }, [overview.data, filter])

  const train = (from: Mistake) => {
    const start = Math.max(0, shown.indexOf(from))
    setSession((s) => ({ queue: shown, index: start, view: (s?.view ?? 0) + 1 }))
  }
  const analyse = () => {
    const games = overview.data?.unanalysed ?? []
    setBatch(games)
    void analyser.start(games.map((g) => g.gameId))
  }

  const header = <PageHeader icon={<GraduationCap />} title={i.title} description={i.description} />

  if (session) {
    const mistake = session.queue[session.index]
    const last = session.index + 1 >= session.queue.length
    return (
      <>
        {header}
        <ExerciseTrainer
          key={`${mistake.gameId}-${mistake.ply}-${session.view}`}
          mistake={mistake}
          index={session.index}
          total={session.queue.length}
          engine={engine}
          onNext={last ? null : () => setSession((s) => s && { ...s, index: s.index + 1, view: s.view + 1 })}
          onBack={() => setSession(null)}
        />
      </>
    )
  }

  if (overview.isPending)
    return (
      <>
        {header}
        <Panel>
          <SkeletonRows rows={5} />
        </Panel>
      </>
    )
  if (overview.isError)
    return (
      <>
        {header}
        <Panel>
          <ErrorNotice error={overview.error} onRetry={() => overview.refetch()} />
        </Panel>
      </>
    )

  const data = overview.data
  const showAnalyse = data.unanalysed.length > 0 || analyser.run.status !== 'idle'
  const analysePanel = showAnalyse && (
    <Panel>
      <AnalysePanel unanalysed={data.unanalysed} batch={batch} run={analyser.run} onStart={analyse} onStop={analyser.stop} />
    </Panel>
  )

  if (data.mistakes.length === 0) {
    const noGames = data.analysedGames === 0 && data.unanalysed.length === 0 && analyser.run.status === 'idle'
    return (
      <>
        {header}
        <div className="flex flex-col gap-4">
          <Panel>
            {noGames ? (
              <EmptyState icon={<Swords />} title={i.noGamesTitle} action={<ButtonLink to="/log">{t.games.logFirst}</ButtonLink>}>
                {i.noGamesBody}
              </EmptyState>
            ) : data.analysedGames === 0 ? (
              <EmptyState icon={<Cpu />} title={i.noAnalysisTitle}>
                {i.noAnalysisBody}
              </EmptyState>
            ) : (
              <EmptyState icon={<Sparkles />} title={i.cleanTitle}>
                {i.cleanBody}
              </EmptyState>
            )}
          </Panel>
          {analysePanel}
        </div>
      </>
    )
  }

  return (
    <>
      {header}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Panel className="lg:col-start-2 lg:row-start-1">
          <ImproveSummary overview={data} />
          {shown.length > 0 && (
            <div className="px-4 pb-4 sm:px-5">
              <Button className="w-full" onClick={() => train(shown[0])}>
                {i.start}
              </Button>
            </div>
          )}
        </Panel>

        <Panel className="lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <div className="px-4 pt-4 pb-2 sm:px-5">
            <Segmented
              label={i.filter}
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: i.filterAll },
                { value: 'blunders', label: i.filterBlunders },
                { value: 'unsolved', label: i.filterUnsolved },
              ]}
            />
          </div>
          {shown.length > 0 ? (
            <MistakeList mistakes={shown} onTrain={train} />
          ) : (
            <p className="px-5 py-8 text-center text-[0.9375rem] text-muted">{filter === 'unsolved' ? i.allSolved : i.noMatch}</p>
          )}
        </Panel>

        {analysePanel && <div className="lg:col-start-2">{analysePanel}</div>}
      </div>
    </>
  )
}
