import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Challenge, OnlineGame } from '../../api/types'
import { en } from '../../i18n/en'
import { I18nProvider } from '../../i18n/I18nProvider'
import { YourMoves } from './YourMoves'

const p = en.play
const kari = { id: 1, username: 'kari', realName: 'Kari Nordmann', rating: 1500, rd: 50, provisional: false }
const ola = { id: 2, username: 'ola', realName: 'Ola Hansen', rating: 1480, rd: 50, provisional: false }
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
const HOUR = 3_600_000

function game(id: number, over: Partial<OnlineGame> = {}): OnlineGame {
  return {
    id,
    white: ola,
    black: kari,
    rated: true,
    timeControl: { kind: 'DAILY', initialSeconds: 0, incrementSeconds: 0, daysPerMove: 3, label: '3d' },
    status: 'ACTIVE',
    result: null,
    endReason: null,
    moves: '1. e4',
    plies: 1,
    lastMove: 'e2e4',
    fen: AFTER_E4,
    turn: 'BLACK',
    clock: {
      whiteMs: 0,
      blackMs: 0,
      running: true,
      toMove: 'BLACK',
      serverTime: new Date().toISOString(),
      firstMoveBy: null,
      deadline: new Date(Date.now() + 50 * HOUR).toISOString(),
    },
    drawOfferBy: null,
    myColour: 'BLACK',
    canAbort: false,
    gameId: null,
    ratingChange: null,
    stakes: null,
    chat: [],
    startedAt: new Date().toISOString(),
    endedAt: null,
    version: 1,
    tournament: null,
    ...over,
  }
}

const challenge: Challenge = {
  id: 4,
  createdBy: ola,
  opponent: kari,
  colour: 'RANDOM',
  rated: true,
  timeControl: { kind: 'LIVE', initialSeconds: 300, incrementSeconds: 3, daysPerMove: 0, label: '5+3' },
  createdAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + HOUR).toISOString(),
}

function setup(games: OnlineGame[], challenges: Challenge[] = []) {
  localStorage.setItem('tf-lang', 'en')
  return render(
    <I18nProvider>
      <MemoryRouter>
        <YourMoves games={games} challenges={challenges} />
      </MemoryRouter>
    </I18nProvider>,
  )
}

describe('YourMoves', () => {
  beforeEach(() => localStorage.clear())

  it('shows nothing when nothing is waiting for you', () => {
    const { container } = setup([])
    expect(container).toBeEmptyDOMElement()
  })

  it('says how many games wait for your move, each with its position, opponent, deadline and a way in', () => {
    setup([game(7), game(8, { white: kari, black: ola, myColour: 'WHITE', turn: 'WHITE', fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', lastMove: 'e7e5' })])
    const card = screen.getByRole('region', { name: p.yourMovesTitle(2) })
    const rows = within(card).getAllByRole('listitem')
    expect(rows).toHaveLength(2)

    const first = rows[0]
    expect(within(first).getByText(ola.realName)).toBeInTheDocument()
    expect(within(first).getByRole('img', { name: p.positionOf(ola.realName) })).toBeInTheDocument()
    expect(within(first).getByText(/in 2 days/)).toBeInTheDocument()
    expect(within(first).getByRole('link', { name: `${p.playMove}: ${ola.realName}` })).toHaveAttribute('href', '/play/7')
    // The board is from your side, with their last move marked
    const board = within(first).getByRole('img', { name: p.positionOf(ola.realName) })
    expect(board.querySelector('[data-square]')?.getAttribute('data-square')).toBe('h1')
    expect(board.querySelectorAll('[data-last-move]')).toHaveLength(2)
    expect(board.querySelector('[data-square="e4"] [data-piece="wP"]')).not.toBeNull()
  })

  it('marks a daily game whose deadline is close', () => {
    setup([game(7, { clock: { ...game(7).clock, deadline: new Date(Date.now() + 3 * HOUR).toISOString() } })])
    const row = screen.getByRole('listitem')
    expect(within(row).getByText(/in 3 hours/)).toHaveAttribute('data-urgent', 'true')
  })

  it('says a clock game is waiting right now', () => {
    setup([game(9, { timeControl: { kind: 'LIVE', initialSeconds: 180, incrementSeconds: 2, daysPerMove: 0, label: '3+2' }, clock: { ...game(9).clock, deadline: null } })])
    expect(within(screen.getByRole('listitem')).getByText(p.clockRunning)).toHaveAttribute('data-urgent', 'true')
  })

  it('lists challenges to you as well', () => {
    setup([], [challenge])
    const card = screen.getByRole('region', { name: p.challengesTitle(1) })
    expect(within(card).getByText(p.challengedYou(ola.realName))).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: p.answerChallenge })).toHaveAttribute('href', '/play')
  })
})
