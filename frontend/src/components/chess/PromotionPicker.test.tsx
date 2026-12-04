import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { en } from '../../i18n/en'
import { I18nProvider } from '../../i18n/I18nProvider'
import { PromotionPicker, type PromotionPickerProps } from './PromotionPicker'

const m = en.moves

function setup(over: Partial<PromotionPickerProps> = {}) {
  localStorage.setItem('tf-lang', 'en')
  const props: PromotionPickerProps = { square: 'b8', colour: 'w', orientation: 'white', onPick: vi.fn(), onCancel: vi.fn(), ...over }
  render(
    <I18nProvider>
      <div style={{ position: 'relative' }}>
        <PromotionPicker {...props} />
      </div>
    </I18nProvider>,
  )
  const picker = screen.getByRole('group', { name: m.promoteTo })
  const column = picker.querySelector<HTMLElement>('[data-promotion-column]')!
  return { props, picker, column, pieces: () => within(picker).getAllByRole('button').filter((b) => b.dataset.piece) }
}

describe('PromotionPicker', () => {
  beforeEach(() => localStorage.clear())

  it('offers the four pieces as pictures, queen first, and reports the choice', async () => {
    const r = setup()
    expect(r.pieces().map((b) => b.getAttribute('aria-label'))).toEqual([m.queen, m.knight, m.rook, m.bishop])
    expect(r.pieces().map((b) => b.dataset.piece)).toEqual(['wQ', 'wN', 'wR', 'wB'])
    expect(r.pieces()[0].querySelector('svg')).not.toBeNull()
    await userEvent.click(within(r.picker).getByRole('button', { name: m.knight }))
    expect(r.props.onPick).toHaveBeenCalledWith('n')
  })

  it('sits on the promotion square: the file’s column, from the edge of the board', () => {
    const white = setup({ square: 'b8' })
    expect(white.column.style.left).toBe('12.5%')
    expect(white.column.dataset.edge).toBe('top')
  })

  it('turns with the board', () => {
    // Black promotes on b1; with Black at the bottom, b1 is at the top, seventh column from the left
    const r = setup({ square: 'b1', colour: 'b', orientation: 'black' })
    expect(r.column.style.left).toBe('75%')
    expect(r.column.dataset.edge).toBe('top')
    expect(r.pieces().map((b) => b.dataset.piece)).toEqual(['bQ', 'bN', 'bR', 'bB'])
  })

  it('comes up from the bottom when the square is down there', () => {
    const r = setup({ square: 'h1', colour: 'b', orientation: 'white' })
    expect(r.column.style.left).toBe('87.5%')
    expect(r.column.dataset.edge).toBe('bottom')
  })

  it('is cancelled by the close button, Escape, or a tap beside it', async () => {
    const r = setup()
    await userEvent.click(within(r.picker).getByRole('button', { name: m.cancelPromotion }))
    expect(r.props.onCancel).toHaveBeenCalledTimes(1)
    await userEvent.keyboard('{Escape}')
    expect(r.props.onCancel).toHaveBeenCalledTimes(2)
    await userEvent.click(r.picker.querySelector<HTMLElement>('[data-promotion-backdrop]')!)
    expect(r.props.onCancel).toHaveBeenCalledTimes(3)
    expect(r.props.onPick).not.toHaveBeenCalled()
  })

  it('puts the focus on the queen, so Enter promotes to one', async () => {
    const r = setup()
    expect(document.activeElement).toBe(r.pieces()[0])
    await userEvent.keyboard('{Enter}')
    expect(r.props.onPick).toHaveBeenCalledWith('q')
  })
})
