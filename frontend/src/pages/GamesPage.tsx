import { useRef } from 'react'
import { useSearchParams } from 'react-router'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ListOrdered, Swords } from 'lucide-react'
import { gamesApi, usersApi } from '../api/endpoints'
import type { GameStatus } from '../api/types'
import { GameRow } from '../components/chess/GameRow'
import { PageHeader } from '../components/layout/PageHeader'
import { Button, ButtonLink } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { Select } from '../components/ui/Field'
import { Panel } from '../components/ui/Panel'
import { SkeletonRows } from '../components/ui/Skeleton'
import { useI18n } from '../i18n/I18nProvider'
import { cn } from '../lib/cn'
import { usePageTitle } from '../lib/usePageTitle'
import { QueryState } from '../components/feedback/PageState'

const PAGE_SIZE = 25
const STATUSES: GameStatus[] = ['CONFIRMED', 'PENDING', 'DISPUTED', 'VOIDED']

export function GamesPage() {
  const { t } = useI18n()
  usePageTitle(t.games.title)
  const [params, setParams] = useSearchParams()
  const player = params.get('player') ?? ''
  const rawStatus = params.get('status') ?? ''
  const status = (STATUSES as string[]).includes(rawStatus) ? (rawStatus as GameStatus) : ''
  const rawPage = Number(params.get('page') ?? 0)
  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 0

  const users = useQuery({ queryKey: ['users'], queryFn: usersApi.list })
  const games = useQuery({
    queryKey: ['games', { player, status, page }],
    queryFn: () => gamesApi.list({ player: player || undefined, status: status || undefined, page, size: PAGE_SIZE }),
    placeholderData: keepPreviousData,
  })

  const update = (k: string, v: string) => {
    const next = new URLSearchParams(params)
    if (v) next.set(k, v)
    else next.delete(k)
    if (k !== 'page') next.delete('page')
    setParams(next, { replace: true })
  }
  const filtered = !!(player || status)
  const playerSelect = useRef<HTMLSelectElement>(null)

  return (
    <>
      <PageHeader icon={<ListOrdered />} title={t.games.title} description={t.games.description} />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-[16rem_minmax(0,20rem)]">
        <Select ref={playerSelect} aria-label={t.games.filterPlayer} value={player} onChange={(e) => update('player', e.target.value)}>
          <option value="">{t.games.allPlayers}</option>
          {users.data?.map((u) => (
            <option key={u.id} value={u.username}>
              {u.realName}
            </option>
          ))}
        </Select>
        <Select aria-label={t.games.filterStatus} value={status} onChange={(e) => update('status', e.target.value)}>
          <option value="">{t.games.defaultStatuses}</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {t.gameStatus[s]}
            </option>
          ))}
        </Select>
      </div>

      <Panel>
        <QueryState
          query={games}
          skeleton={<SkeletonRows rows={8} />}
          isEmpty={(data) => data.content.length === 0}
          empty={
            <EmptyState
              icon={<Swords />}
              title={filtered ? t.games.noMatchTitle : t.games.emptyTitle}
              action={
                filtered ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setParams(new URLSearchParams(), { replace: true })
                      // This button goes with the empty state; the filters stay, so focus goes there
                      playerSelect.current?.focus()
                    }}
                  >
                    {t.games.clearFilters}
                  </Button>
                ) : (
                  <ButtonLink to="/log">{t.games.logFirst}</ButtonLink>
                )
              }
            >
              {filtered ? t.games.noMatchBody : t.games.emptyBody}
            </EmptyState>
          }
        >
          {(data) => (
            <>
              <ul className={cn('divide-y divide-line py-1 transition-opacity', games.isPlaceholderData && 'opacity-60')}>
                {data.content.map((g) => (
                  <GameRow key={g.id} game={g} perspective={player || undefined} />
                ))}
              </ul>
              {data.totalPages > 1 && (
                <div className="flex items-center justify-between border-t border-line px-5 py-3 text-sm text-muted">
                  <span>{t.games.page(data.page + 1, data.totalPages)}</span>
                  <div className="flex gap-2">
                    <Button variant="secondary" size="sm" disabled={page === 0} onClick={() => update('page', String(page - 1))}>
                      {t.games.newer}
                    </Button>
                    <Button variant="secondary" size="sm" disabled={page + 1 >= data.totalPages} onClick={() => update('page', String(page + 1))}>
                      {t.games.older}
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </QueryState>
      </Panel>
    </>
  )
}
