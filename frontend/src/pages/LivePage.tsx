import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Radio, Tv } from 'lucide-react'
import { liveApi, usersApi } from '../api/endpoints'
import { useAuth } from '../auth/AuthProvider'
import { LiveRow } from '../components/chess/Live'
import { PlayerSelect } from '../components/chess/PlayerSelect'
import { PageHeader } from '../components/layout/PageHeader'
import { Button, ButtonLink } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { Field } from '../components/ui/Field'
import { Panel } from '../components/ui/Panel'
import { SkeletonRows } from '../components/ui/Skeleton'
import { useToast } from '../components/ui/Toast'
import { useI18n } from '../i18n/I18nProvider'
import { useErrorText } from '../i18n/useErrorText'
import { usePageTitle } from '../lib/usePageTitle'
import { useFocusInvalid } from '../lib/useFocusInvalid'
import { QueryState } from '../components/feedback/PageState'
import { ErrorNotice } from '../components/ui/ErrorNotice'

/** Games being played right now, and starting a new one. */
export function LivePage() {
  const { t } = useI18n()
  const l = t.live
  usePageTitle(l.title)
  const { me } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const errorText = useErrorText()
  const running = useQuery({ queryKey: ['live'], queryFn: liveApi.running, refetchInterval: 10_000 })
  const players = useQuery({ queryKey: ['users'], queryFn: usersApi.list })
  const [white, setWhite] = useState<number | ''>(me!.id)
  const [black, setBlack] = useState<number | ''>('')
  const [playersError, setPlayersError] = useState<string>()
  const { ref: formRef, focusInvalid } = useFocusInvalid()

  const start = useMutation({
    mutationFn: () => liveApi.start(Number(white), Number(black)),
    onSuccess: (g) => navigate(`/live/${g.id}`),
    onError: (e) => toast(errorText(e), 'error'),
  })

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={<Radio />}
        title={l.title}
        description={l.description}
        action={
          <ButtonLink to="/tv" variant="secondary" title={l.tvHint}>
            <Tv aria-hidden className="size-4.5" />
            {l.tvMode}
          </ButtonLink>
        }
      />

      <Panel title={l.running}>
        <QueryState
          query={running}
          skeleton={<SkeletonRows rows={2} />}
          isEmpty={(games) => games.length === 0}
          empty={
            <EmptyState icon={<Radio />} title={l.noneTitle}>
              {l.noneBody}
            </EmptyState>
          }
        >
          {(games) => (
            <ul className="divide-y divide-line px-5 pb-2">
              {games.map((g) => (
                <LiveRow key={g.id} game={g} />
              ))}
            </ul>
          )}
        </QueryState>
      </Panel>

      <Panel title={l.startTitle}>
        <form
          ref={formRef}
          noValidate
          className="flex flex-col gap-4 px-5 pt-1 pb-5"
          onSubmit={(e: FormEvent) => {
            e.preventDefault()
            if (white && black) start.mutate()
            else {
              // Said at the pickers instead of a button that does nothing
              setPlayersError(t.logGame.errBothPlayers)
              focusInvalid()
            }
          }}
        >
          <p className="text-[0.9375rem] text-muted">{l.startHint}</p>
          {players.isError && <ErrorNotice error={players.error} onRetry={() => void players.refetch()} />}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={l.white} error={!white ? playersError : undefined}>
              {(p) => (
                <PlayerSelect
                  {...p}
                  players={players.data ?? []}
                  value={white}
                  onChange={(v) => {
                    setWhite(v)
                    if (v && black) setPlayersError(undefined)
                  }}
                  exclude={black}
                  placeholder={l.choosePlayer}
                />
              )}
            </Field>
            <Field label={l.black} error={!black ? playersError : undefined}>
              {(p) => (
                <PlayerSelect
                  {...p}
                  players={players.data ?? []}
                  value={black}
                  onChange={(v) => {
                    setBlack(v)
                    if (v && white) setPlayersError(undefined)
                  }}
                  exclude={white}
                  placeholder={l.choosePlayer}
                />
              )}
            </Field>
          </div>
          <div>
            <Button type="submit" size="lg" loading={start.isPending} disabled={players.isError}>
              {l.start}
            </Button>
          </div>
        </form>
      </Panel>
    </div>
  )
}
