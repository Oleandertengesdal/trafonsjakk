import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { gamesApi, onlineApi } from '../../api/endpoints'
import type { Lobby, OnlineGame } from '../../api/types'
import { en } from '../../i18n/en'
import { I18nProvider } from '../../i18n/I18nProvider'
import { ToastProvider } from '../ui/Toast'
import { AppShell } from './AppShell'

vi.mock('../../api/endpoints', () => ({
  gamesApi: { pending: vi.fn() },
  onlineApi: { lobby: vi.fn() },
}))
vi.mock('../../auth/AuthProvider', () => ({
  useAuth: () => ({ me: { id: 1, username: 'kari', realName: 'Kari Nordmann', role: 'MEMBER', rating: 1500, provisional: false }, logout: vi.fn() }),
}))

const p = en.play
const ola = { id: 2, username: 'ola', realName: 'Ola Hansen', rating: 1500, rd: 50, provisional: false }
const kari = { id: 1, username: 'kari', realName: 'Kari Nordmann', rating: 1500, rd: 50, provisional: false }

const daily = (id: number): OnlineGame =>
  ({
    id,
    white: kari,
    black: ola,
    rated: true,
    timeControl: { kind: 'DAILY', initialSeconds: 0, incrementSeconds: 0, daysPerMove: 3, label: '3d' },
    status: 'ACTIVE',
    turn: 'WHITE',
    myColour: 'WHITE',
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    lastMove: null,
    clock: { whiteMs: 0, blackMs: 0, running: true, toMove: 'WHITE', serverTime: '', firstMoveBy: null, deadline: new Date(Date.now() + 50 * 3_600_000).toISOString() },
    version: 1,
  }) as OnlineGame

function lobby(over: Partial<Lobby> = {}): Lobby {
  return { challengesToMe: [], myChallenges: [], openChallenges: [], myGames: [], myTurn: [], playing: [], recent: [], ...over }
}

function renderAt(path: string) {
  localStorage.setItem('tf-lang', 'en')
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <I18nProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route element={<AppShell />}>
                <Route path="*" element={<p>page</p>} />
              </Route>
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </I18nProvider>
    </QueryClientProvider>,
  )
}

describe('AppShell: what waits for you', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(gamesApi.pending).mockResolvedValue([])
    document.title = 'Trafonsjakk'
  })

  it('shows the bar on any page, with a way straight to the game', async () => {
    vi.mocked(onlineApi.lobby).mockResolvedValue(lobby({ myTurn: [daily(7)], myGames: [daily(7)] }))
    renderAt('/games')
    const bar = await screen.findByRole('status')
    expect(bar).toHaveTextContent(p.yourMoveAgainst('Ola Hansen'))
    expect(within(bar).getByRole('link', { name: p.playMove })).toHaveAttribute('href', '/play/7')
  })

  it('not on the home page, which has its own card', async () => {
    vi.mocked(onlineApi.lobby).mockResolvedValue(lobby({ myTurn: [daily(7)] }))
    renderAt('/')
    await waitFor(() => expect(onlineApi.lobby).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByText(p.yourMoveAgainst('Ola Hansen'))).not.toBeInTheDocument()
  })

  it('counts what waits on Play in the navigation, and in the tab title', async () => {
    vi.mocked(onlineApi.lobby).mockResolvedValue(lobby({ myTurn: [daily(7), daily(8)] }))
    const { unmount } = renderAt('/games')
    const badges = await screen.findAllByLabelText(en.nav.waitingForYou(2))
    expect(badges.length).toBeGreaterThan(0)
    expect(badges.some((b) => b.textContent === '2')).toBe(true)
    await waitFor(() => expect(document.title).toBe('(2) Trafonsjakk'))
    // Logged out, or on a page without the app around it: no stale count in the tab
    unmount()
    expect(document.title).toBe('Trafonsjakk')
  })
})
