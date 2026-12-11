import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { tournamentsApi } from '../api/endpoints'
import type { TournamentDetail } from '../api/types'
import { ToastProvider } from '../components/ui/Toast'
import { en } from '../i18n/en'
import { I18nProvider } from '../i18n/I18nProvider'
import { kari, ola } from '../test/fixtures'
import { TournamentDetailPage } from './TournamentDetailPage'

vi.mock('../api/endpoints', () => ({ tournamentsApi: { get: vi.fn(), action: vi.fn() } }))
vi.mock('../api/queryClient', () => ({ invalidateResults: vi.fn(async () => {}) }))
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ me: { id: 1, username: 'kari', realName: 'Kari Nordmann', role: 'MEMBER' } }) }))

const td = en.tournamentDetail

const detail: TournamentDetail = {
  summary: {
    id: 4,
    name: 'Winter Swiss',
    format: 'SWISS',
    status: 'REGISTRATION',
    doubleRoundRobin: false,
    swissRounds: 3,
    participantCount: 2,
    createdBy: ola,
    winner: null,
    createdAt: '2026-11-01T18:00:00Z',
    startedAt: null,
    completedAt: null,
  },
  participants: [kari, ola].map((p, i) => ({ player: p, seed: i + 1 })),
  rounds: [],
  standings: [],
  currentRound: null,
  totalRounds: 3,
  completedMatches: 0,
  totalMatches: 0,
  canManage: false,
  canJoin: false,
  joined: true,
} as unknown as TournamentDetail

describe('TournamentDetailPage: leaving', () => {
  it('can be undone from the toast while sign-up is open, by joining again', async () => {
    vi.mocked(tournamentsApi.get).mockResolvedValue(detail)
    vi.mocked(tournamentsApi.action).mockResolvedValue(detail)
    localStorage.setItem('tf-lang', 'en')
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <I18nProvider>
          <ToastProvider>
            <MemoryRouter initialEntries={['/tournaments/4']}>
              <Routes>
                <Route path="/tournaments/:id" element={<TournamentDetailPage />} />
              </Routes>
            </MemoryRouter>
          </ToastProvider>
        </I18nProvider>
      </QueryClientProvider>,
    )
    await userEvent.click(await screen.findByRole('button', { name: td.leave }))
    expect(tournamentsApi.action).toHaveBeenCalledWith(4, 'leave')
    const toast = (await screen.findByText(td.left)).closest<HTMLElement>('[role="status"]')!
    expect(toast).toBeInTheDocument()
    await userEvent.click(within(toast).getByRole('button', { name: en.common.undo }))
    await waitFor(() => expect(tournamentsApi.action).toHaveBeenLastCalledWith(4, 'join'))
    expect(await screen.findByText(td.joined)).toBeInTheDocument()
  })
})
