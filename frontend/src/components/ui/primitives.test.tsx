import * as React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Button } from './Button'
import { SuccessCheck } from './SuccessCheck'
import { TOAST_MS, TOAST_WITH_ACTION_MS, ToastProvider, useToast, type ShowToast } from './Toast'
import { Segmented } from './Segmented'
import { DURATION } from '../../lib/motion'

describe('Button', () => {
  it('sinks in when pressed (the tap primitive) and keeps the app focus ring', async () => {
    render(<Button>Save</Button>)
    const button = screen.getByRole('button', { name: 'Save' })
    expect(button).toHaveClass('tap')
    // Nothing on it turns the global :focus-visible ring off
    expect(button.className).not.toMatch(/outline-none|outline-hidden|outline-0/)
    await userEvent.tab()
    expect(button).toHaveFocus()
  })

  it('keeps keyboard focus when it starts loading, and a busy submit button sends nothing', async () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault())
    function Form() {
      const [busy, setBusy] = React.useState(false)
      return (
        <form onSubmit={(e) => { onSubmit(e); setBusy(true) }}>
          <Button type="submit" loading={busy}>Send</Button>
        </form>
      )
    }
    render(<Form />)
    const button = screen.getByRole('button', { name: 'Send' })
    button.focus()
    await userEvent.keyboard('{Enter}')
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(button).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    await userEvent.click(button)
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('while loading: busy, not pressable again, label kept for its width and for screen readers', async () => {
    const onClick = vi.fn()
    const { rerender } = render(
      <Button loading onClick={onClick}>
        Save
      </Button>,
    )
    const button = screen.getByRole('button', { name: 'Save' })
    expect(button).toHaveAttribute('aria-busy', 'true')
    // aria-disabled, not disabled: a disabled button would throw keyboard focus out to <body>
    expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(button).toBeEnabled()
    // The spinner is drawn over the (transparent) label, so the button doesn't change size
    expect(button.querySelector('[data-spinner]')).toBeInTheDocument()
    expect(button).toHaveTextContent('Save')
    expect(button).toHaveClass('text-transparent!')
    await userEvent.click(button)
    expect(onClick).not.toHaveBeenCalled()

    rerender(<Button onClick={onClick}>Save</Button>)
    expect(button).not.toHaveAttribute('aria-busy')
    expect(button.querySelector('[data-spinner]')).toBeNull()
    expect(button).toBeEnabled()
    await userEvent.click(button)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('disabled is not busy', () => {
    render(<Button disabled>Save</Button>)
    const button = screen.getByRole('button', { name: 'Save' })
    expect(button).toBeDisabled()
    expect(button).not.toHaveAttribute('aria-busy')
  })
})

describe('SuccessCheck', () => {
  it('is decorative beside text, and says what happened when it stands alone', () => {
    const { container, rerender } = render(<SuccessCheck />)
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    rerender(<SuccessCheck label="Copied" />)
    expect(screen.getByRole('img', { name: 'Copied' })).toBeInTheDocument()
  })
})

function Pusher() {
  const toast = useToast()
  return <button onClick={() => toast('Saved')}>go</button>
}

describe('Toast', () => {
  it('arrives with a check, then leaves with an exit animation before it is removed', () => {
    vi.useFakeTimers()
    render(
      <ToastProvider>
        <Pusher />
      </ToastProvider>,
    )
    act(() => screen.getByRole('button', { name: 'go' }).click())
    const toast = screen.getByText('Saved').parentElement!
    expect(toast).toHaveClass('animate-enter')
    expect(toast.querySelector('[data-success-check]')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(4200))
    expect(toast).toHaveAttribute('data-leaving', 'true')
    expect(toast).toHaveClass('animate-exit')
    act(() => vi.advanceTimersByTime(DURATION.exit))
    expect(screen.queryByText('Saved')).toBeNull()
    vi.useRealTimers()
  })
})

function Show({ run }: { run: (toast: ShowToast) => void }) {
  const toast = useToast()
  return <button onClick={() => run(toast)}>show</button>
}

function showToast(run: (toast: ShowToast) => void) {
  render(
    <ToastProvider>
      <Show run={run} />
    </ToastProvider>,
  )
  act(() => screen.getByRole('button', { name: 'show' }).click())
}

describe('Toast roles and actions', () => {
  it('errors are alerts, everything else a status (WCAG 4.1.3); the old (message, tone) call still works', () => {
    showToast((toast) => {
      toast('Saved')
      toast('Could not save', 'error')
      toast('Heads up', { tone: 'info' })
    })
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save')
    const statuses = screen.getAllByRole('status').map((s) => s.textContent)
    expect(statuses).toEqual(['Saved', 'Heads up'])
  })

  it('offers an action as a real button, stays longer, and goes once it is used', async () => {
    vi.useFakeTimers()
    const undo = vi.fn()
    showToast((toast) => toast('You left the tournament.', { action: { label: 'Undo', onClick: undo } }))
    const toast = screen.getByRole('status')
    act(() => vi.advanceTimersByTime(TOAST_MS))
    expect(toast).not.toHaveAttribute('data-leaving')
    act(() => screen.getByRole('button', { name: 'Undo' }).click())
    expect(undo).toHaveBeenCalledTimes(1)
    expect(toast).toHaveAttribute('data-leaving', 'true')
    act(() => vi.advanceTimersByTime(DURATION.exit))
    expect(screen.queryByText('You left the tournament.')).toBeNull()
    vi.useRealTimers()
  })

  it('leaves after the longer time when its action is not used', () => {
    vi.useFakeTimers()
    showToast((toast) => toast('Kudos given.', { action: { label: 'Undo', onClick: () => {} } }))
    act(() => vi.advanceTimersByTime(TOAST_WITH_ACTION_MS))
    expect(screen.getByRole('status')).toHaveAttribute('data-leaving', 'true')
    vi.useRealTimers()
  })

  it('stands still while the pointer is over it or focus is in it (WCAG 2.2.1)', () => {
    vi.useFakeTimers()
    showToast((toast) => toast('Kudos given.', { action: { label: 'Undo', onClick: () => {} } }))
    const toast = screen.getByRole('status')
    act(() => vi.advanceTimersByTime(TOAST_WITH_ACTION_MS - 1000))
    fireEvent.mouseEnter(toast)
    act(() => vi.advanceTimersByTime(60_000))
    expect(toast).not.toHaveAttribute('data-leaving')
    // Focus on its button keeps it too, after the pointer has left
    act(() => screen.getByRole('button', { name: 'Undo' }).focus())
    fireEvent.mouseLeave(toast)
    act(() => vi.advanceTimersByTime(60_000))
    expect(toast).not.toHaveAttribute('data-leaving')
    // Both gone: the time that was left runs out
    act(() => screen.getByRole('button', { name: 'Undo' }).blur())
    act(() => vi.advanceTimersByTime(999))
    expect(toast).not.toHaveAttribute('data-leaving')
    act(() => vi.advanceTimersByTime(1))
    expect(toast).toHaveAttribute('data-leaving', 'true')
    vi.useRealTimers()
  })
})

describe('Segmented', () => {
  it('slides one thumb under the chosen option', async () => {
    const onChange = vi.fn()
    const { container, rerender } = render(
      <Segmented
        label="Colour"
        value="w"
        onChange={onChange}
        options={[
          { value: 'w', label: 'White' },
          { value: 'r', label: 'Random' },
          { value: 'b', label: 'Black' },
        ]}
      />,
    )
    const thumb = container.querySelector<HTMLElement>('[data-thumb]')!
    // one option width (plus the gap) per step
    expect(thumb.style.transform).toMatch(/translateX\(calc\(0% \+ 0rem\)\)|0 \* \(100%/)
    await userEvent.click(screen.getByRole('radio', { name: 'Black' }))
    expect(onChange).toHaveBeenCalledWith('b')
    rerender(
      <Segmented
        label="Colour"
        value="b"
        onChange={onChange}
        options={[
          { value: 'w', label: 'White' },
          { value: 'r', label: 'Random' },
          { value: 'b', label: 'Black' },
        ]}
      />,
    )
    expect(thumb.style.transform).toMatch(/200%|2 \* \(100%/)
    expect(screen.getByRole('radio', { name: 'Black' })).toBeChecked()
  })
})
