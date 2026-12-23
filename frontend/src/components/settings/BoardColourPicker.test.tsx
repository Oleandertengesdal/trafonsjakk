import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { en } from '../../i18n/en'
import { I18nProvider } from '../../i18n/I18nProvider'
import { applyBoardColour, getBoardColour } from '../../lib/boardColour'
import { BoardColourPicker } from './BoardColourPicker'

const b = en.boardColour

describe('choosing the board colours', () => {
  beforeEach(() => {
    localStorage.setItem('tf-lang', 'en')
    applyBoardColour('red')
  })

  it('is red until something else is chosen, which applies at once and is remembered', async () => {
    render(<BoardColourPicker />, { wrapper: I18nProvider })
    expect(screen.getByRole('radio', { name: b.names.red })).toBeChecked()
    await userEvent.click(screen.getByRole('radio', { name: b.names.slate }))
    expect(document.documentElement).toHaveAttribute('data-board', 'slate')
    expect(getBoardColour()).toBe('slate')
    await userEvent.click(screen.getByRole('radio', { name: b.names.red }))
    expect(document.documentElement).not.toHaveAttribute('data-board')
  })

  it('falls back to red for something it does not know', () => {
    localStorage.setItem('tf-board', 'plaid')
    expect(getBoardColour()).toBe('red')
  })
})
