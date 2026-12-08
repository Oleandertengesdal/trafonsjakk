import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { en } from '../../i18n/en'
import { I18nProvider } from '../../i18n/I18nProvider'
import type { Waiting } from './waiting'
import { WaitingBar } from './WaitingBar'

const p = en.play
const HOUR = 3_600_000

function setup(waiting: Waiting | null) {
  localStorage.setItem('tf-lang', 'en')
  return render(
    <I18nProvider>
      <MemoryRouter>
        <WaitingBar waiting={waiting} />
      </MemoryRouter>
    </I18nProvider>,
  )
}

const base: Waiting = { games: 1, challenges: 0, opponent: 'Ola', deadline: null, clockRunning: false, urgent: false, challenger: null, to: '/play/7' }

describe('WaitingBar', () => {
  beforeEach(() => localStorage.clear())

  it('shows nothing when nothing waits', () => {
    const { container } = setup(null)
    expect(container).toBeEmptyDOMElement()
  })

  it('one daily game: against whom, by when, and a way straight to it', () => {
    setup({ ...base, deadline: new Date(Date.now() + 50 * HOUR).toISOString() })
    const bar = screen.getByRole('status')
    expect(bar).toHaveTextContent(p.yourMoveAgainst('Ola'))
    expect(bar).toHaveTextContent(/in 2 days/)
    expect(screen.getByRole('link', { name: p.playMove })).toHaveAttribute('href', '/play/7')
    expect(bar).not.toHaveAttribute('data-urgent')
  })

  it('a clock game: says the clock is running, and stands out', () => {
    setup({ ...base, clockRunning: true, urgent: true })
    const bar = screen.getByRole('status')
    expect(bar).toHaveTextContent(p.clockRunning.charAt(0).toUpperCase() + p.clockRunning.slice(1))
    expect(bar).toHaveAttribute('data-urgent', 'true')
  })

  it('several things: counts them, and goes to Play', () => {
    setup({ ...base, games: 2, challenges: 1, opponent: null, to: '/play' })
    expect(screen.getByRole('status')).toHaveTextContent(p.waitingSummary(2, 1))
    expect(screen.getByRole('link', { name: p.seeAll })).toHaveAttribute('href', '/play')
  })

  it('a challenge only: who, and a way to answer', () => {
    setup({ ...base, games: 0, challenges: 1, opponent: null, challenger: 'Per', to: '/play' })
    expect(screen.getByRole('status')).toHaveTextContent(p.challengedYou('Per'))
    expect(screen.getByRole('link', { name: p.answerChallenge })).toHaveAttribute('href', '/play')
  })
})
