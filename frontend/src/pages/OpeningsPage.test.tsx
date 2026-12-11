import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Chess } from 'chess.js'
import type { ChessboardOptions } from 'react-chessboard'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { openingsApi, usersApi } from '../api/endpoints'
import type { PlayerRef } from '../api/types'
import type { ExplorerGame } from '../chess/explorer'
import { en } from '../i18n/en'
import { I18nProvider } from '../i18n/I18nProvider'
import { OpeningsPage } from './OpeningsPage'

vi.mock('../api/endpoints', () => ({ openingsApi: { games: vi.fn() }, usersApi: { list: vi.fn() } }))

// Every render of the board, with its options
const boards = vi.hoisted(() => ({ options: [] as ChessboardOptions[] }))
vi.mock('react-chessboard', async (importOriginal) => {
  const real = await importOriginal<typeof import('react-chessboard')>()
  return {
    ...real,
    Chessboard: (props: { options?: ChessboardOptions }) => {
      boards.options.push(props.options!)
      return <real.Chessboard {...props} />
    },
  }
})

// The router changes the address in a transition, a moment after the move: here when the test says so
const address = vi.hoisted(() => {
  const listeners = new Set<() => void>()
  const state = { current: '', pending: null as string | null }
  return {
    get: () => state.current,
    subscribe: (l: () => void) => (listeners.add(l), () => void listeners.delete(l)),
    set: vi.fn((next: URLSearchParams) => void (state.pending = next.toString())),
    arrive() {
      if (state.pending === null) return
      state.current = state.pending
      state.pending = null
      listeners.forEach((l) => l())
    },
    reset() {
      state.current = ''
      state.pending = null
    },
  }
})
vi.mock('react-router', async (importOriginal) => {
  const real = await importOriginal<typeof import('react-router')>()
  const { useMemo, useSyncExternalStore } = await import('react')
  return {
    ...real,
    useSearchParams: () => {
      const query = useSyncExternalStore(address.subscribe, address.get)
      return [useMemo(() => new URLSearchParams(query), [query]), address.set]
    },
  }
})

const kari: PlayerRef = { id: 1, username: 'kari', realName: 'Kari', rating: 1500, rd: 80, provisional: false }
const ola: PlayerRef = { id: 2, username: 'ola', realName: 'Ola', rating: 1500, rd: 80, provisional: false }
const game: ExplorerGame = { id: 1, white: kari, black: ola, result: 'WHITE_WIN', playedAt: '2026-11-10T18:00:00Z', opening: null, moves: 'e4 e5 Nf3' }

beforeEach(() => {
  localStorage.setItem('tf-lang', 'en')
  boards.options = []
  address.set.mockClear()
  address.reset()
  vi.mocked(usersApi.list).mockResolvedValue([])
  vi.mocked(openingsApi.games).mockResolvedValue([game])
  vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({}) })))
})

describe('the opening explorer board', () => {
  it('shows a move made on it at once, without waiting for the address (no dropped piece going back first)', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <I18nProvider>
          <MemoryRouter>
            <OpeningsPage />
          </MemoryRouter>
        </I18nProvider>
      </QueryClientProvider>,
    )
    await screen.findByText((_, el) => el?.id === 'opening-explorer-board')
    const start = new Chess().fen()
    expect(boards.options.at(-1)!.position).toBe(start)

    let taken = false
    act(() => {
      taken = boards.options.at(-1)!.onPieceDrop!({ piece: { pieceType: 'wP', isSparePiece: false, position: 'e2' }, sourceSquare: 'e2', targetSquare: 'e4' })
    })
    expect(taken).toBe(true)
    expect(address.set).toHaveBeenCalledWith(new URLSearchParams({ line: 'e4' }), { replace: true })
    const after = new Chess()
    after.move('e4')
    expect(boards.options.at(-1)!.position).toBe(after.fen())

    // The address catches up; then back to the start: the board follows the address again
    act(() => address.arrive())
    expect(boards.options.at(-1)!.position).toBe(after.fen())
    await userEvent.click(screen.getByRole('button', { name: en.openings.toStart }))
    act(() => address.arrive())
    expect(boards.options.at(-1)!.position).toBe(start)
  })
})
