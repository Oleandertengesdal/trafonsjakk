import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../i18n/I18nProvider'
import { nb } from '../../i18n/nb'
import { AnalysisBoard } from './AnalysisBoard'
import MoveRecorder from './MoveRecorder'
import PlayBoard, { type PlayBoardProps } from './PlayBoard'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const b = nb.board

const cell = (square: string) => screen.getByRole('gridcell', { name: new RegExp(`^${square},`) })
const show = (ui: React.ReactElement) => render(ui, { wrapper: I18nProvider })

/** A board that keeps the position, like the pages do. */
function Game({ fen: from = START, onMove, ...props }: Partial<PlayBoardProps>) {
  const [at, setAt] = useState({ fen: from, last: null as string | null })
  return (
    <PlayBoard
      fen={at.fen}
      orientation="WHITE"
      movable={at.fen.split(' ')[1] === 'w' ? 'WHITE' : 'BLACK'}
      lastMove={at.last}
      onMove={(uci, fen) => {
        onMove?.(uci, fen)
        setAt({ fen, last: uci })
      }}
      {...props}
    />
  )
}

describe('the board with the keyboard and a screen reader', () => {
  beforeEach(() => localStorage.setItem('tf-lang', 'nb'))

  it('names every square and what stands on it', async () => {
    show(<Game />)
    expect(await screen.findByRole('grid', { name: b.title })).toHaveAccessibleDescription(b.help)
    expect(screen.getAllByRole('row')).toHaveLength(8)
    expect(screen.getAllByRole('gridcell')).toHaveLength(64)
    expect(cell('e1')).toHaveAccessibleName('e1, hvit konge')
    expect(cell('a8')).toHaveAccessibleName('a8, svart tårn')
    expect(cell('e4')).toHaveAccessibleName('e4, tomt')
  })

  it('is one Tab stop: the drawn pieces are not', async () => {
    const { container } = show(<Game />)
    await waitFor(() => expect(container.querySelectorAll('[data-square] [aria-roledescription]')).toHaveLength(32))
    const tabbable = [...container.querySelectorAll<HTMLElement>('*')].filter((el) => el.tabIndex >= 0)
    expect(tabbable).toEqual([cell('e2')])
    // Nor are they there for a screen reader, as 32 nameless buttons
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('goes around with the arrow keys as the squares are on the screen, and stops at the edge', async () => {
    const user = userEvent.setup()
    show(<Game orientation="BLACK" />)
    await user.tab()
    expect(cell('e7')).toHaveFocus()
    // Black at the bottom: up is towards White, right towards the a-file
    await user.keyboard('{ArrowUp}{ArrowRight}')
    expect(cell('d6')).toHaveFocus()
    await user.keyboard('{End}{ArrowRight}')
    expect(cell('a6')).toHaveFocus()
    await user.keyboard('{Home}{ArrowDown}{ArrowDown}{ArrowDown}')
    expect(cell('h8')).toHaveFocus()
  })

  it('plays a move with Enter on the piece and on the square, and reads it out', async () => {
    const user = userEvent.setup()
    const onMove = vi.fn()
    const { container } = show(<Game onMove={onMove} />)
    await user.tab()
    await user.keyboard('{Enter}')
    expect(cell('e2')).toHaveAttribute('aria-selected', 'true')
    expect(cell('e4')).toHaveAccessibleName('e4, tomt, kan flyttes hit')
    expect(cell('e5')).toHaveAccessibleName('e5, tomt')
    await user.keyboard('{ArrowUp}{ArrowUp} ')
    expect(onMove).toHaveBeenCalledWith('e2e4', expect.any(String))
    expect(cell('e4')).toHaveFocus()
    expect(cell('e4')).toHaveAccessibleName('e4, hvit bonde, siste trekk')
    expect(container.querySelector('[data-move-announcer]')).toHaveTextContent('hvit bonde fra e2 til e4')
  })

  it('takes the choice back with Esc, and leaves Esc alone when there is none (it closes dialogs)', async () => {
    const user = userEvent.setup()
    const outside = vi.fn()
    window.addEventListener('keydown', outside)
    show(<Game />)
    await user.tab()
    await user.keyboard('{Enter}{Escape}')
    expect(cell('e2')).toHaveAttribute('aria-selected', 'false')
    expect(outside.mock.calls.filter(([e]) => (e as KeyboardEvent).key === 'Escape')).toHaveLength(0)
    await user.keyboard('{Escape}')
    expect(outside.mock.calls.filter(([e]) => (e as KeyboardEvent).key === 'Escape')).toHaveLength(1)
    window.removeEventListener('keydown', outside)
  })

  it('asks for the piece on promotion, and goes back to the board afterwards', async () => {
    const user = userEvent.setup()
    const onMove = vi.fn()
    show(<Game fen="8/4P2k/8/8/8/8/8/4K3 w - - 0 1" onMove={onMove} />)
    await user.tab()
    await user.keyboard('{ArrowUp}{ArrowUp}{ArrowUp}{ArrowUp}{ArrowUp}{Enter}{ArrowUp}{Enter}')
    expect(screen.getByRole('button', { name: nb.moves.queen })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(cell('e8')).toHaveFocus()
    expect(onMove).not.toHaveBeenCalled()
    await user.keyboard('{ArrowDown}{Enter}{ArrowUp}{Enter}')
    await user.click(screen.getByRole('button', { name: nb.moves.knight }))
    expect(onMove).toHaveBeenCalledWith('e7e8n', expect.any(String))
    expect(cell('e8')).toHaveFocus()
  })

  it('lines up a premove, and Esc drops it', async () => {
    const user = userEvent.setup()
    const onPremove = vi.fn(() => true)
    const onCancelPremove = vi.fn()
    show(
      <Game movable={null} premovable="BLACK" orientation="BLACK" premoves={[{ from: 'a7', to: 'a6' }]} onPremove={onPremove} onCancelPremove={onCancelPremove} />,
    )
    await user.tab()
    await user.keyboard('{Enter}{ArrowUp}{ArrowUp}{Enter}')
    expect(onPremove).toHaveBeenCalledWith('e7', 'e5')
    await user.keyboard('{Escape}')
    expect(onCancelPremove).toHaveBeenCalled()
  })

  it('can only be read when it is not your move, and leaves Enter to the page', async () => {
    const user = userEvent.setup()
    const outside = vi.fn()
    window.addEventListener('keydown', outside)
    show(<Game movable={null} />)
    expect(screen.getByRole('grid')).toHaveAttribute('aria-readonly', 'true')
    await user.tab()
    await user.keyboard('{Enter}')
    expect(cell('e2')).not.toHaveAttribute('aria-selected')
    expect(outside.mock.calls.some(([e]) => (e as KeyboardEvent).key === 'Enter')).toBe(true)
    window.removeEventListener('keydown', outside)
  })

  it('records moves', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    show(<MoveRecorder value={null} onChange={onChange} orientation="white" />)
    cell('g1').focus()
    await user.keyboard('{Enter}{ArrowUp}{ArrowUp}{ArrowLeft}{Enter}')
    expect(onChange).toHaveBeenLastCalledWith('1. Nf3')
    expect(cell('f3')).toHaveAccessibleName('f3, hvit springer, siste trekk')
  })

  it('works on the analysis board, also where the page keeps no selection, without stepping through the game', async () => {
    const user = userEvent.setup()
    const onMove = vi.fn(() => true)
    const step = vi.fn()
    show(
      <div onKeyDown={step}>
        <AnalysisBoard id="t" fen={START} orientation="white" lastMove={null} best={null} score={null} interactive onMove={onMove} />
      </div>,
    )
    await user.tab()
    await user.keyboard('{Enter}')
    expect(within(screen.getByRole('grid')).getByRole('gridcell', { selected: true })).toBe(cell('e2'))
    await user.keyboard('{ArrowUp}{ArrowUp}{Enter}')
    expect(onMove).toHaveBeenCalledWith('e2', 'e4')
    expect(step).not.toHaveBeenCalled()
  })

  it('marks where a piece can go: a dot, or a ring around one it would take, also on the analysis board', async () => {
    const user = userEvent.setup()
    // 1. e4 d5
    const fen = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2'
    const marks = (c: HTMLElement) => [...c.querySelectorAll('[data-target-mark]')].map((m) => m.getAttribute('data-target-mark')).sort()
    const play = show(<Game fen={fen} />)
    cell('e4').focus()
    await user.keyboard('{Enter}')
    expect(marks(play.container)).toEqual(['dot', 'ring'])
    play.unmount()
    const analysis = show(<AnalysisBoard id="a" fen={fen} orientation="white" lastMove={null} best={null} score={null} interactive onMove={() => true} />)
    cell('e4').focus()
    await user.keyboard('{Enter}')
    expect(marks(analysis.container)).toEqual(['dot', 'ring'])
    expect(cell('d5')).toHaveAccessibleName(new RegExp(b.canGoHere))
  })

  it('shows a king in check', async () => {
    // 1. f3 e5 2. g4 Qh4#
    const { container } = show(<Game fen="rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3" />)
    await waitFor(() => expect(container.querySelector<HTMLElement>('[data-square="e1"] .board-square')?.style.backgroundImage).toMatch(/radial-gradient/))
    expect(container.querySelector<HTMLElement>('[data-square="e8"] .board-square')?.style.backgroundImage).toBe('')
  })
})
