import { useId, useState, type FormEvent } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { Button } from '../ui/Button'
import { Input } from '../ui/Field'
import { parseTypedMove } from './judge'

/** Typing the move instead of playing it on the board: for the keyboard, and for screen readers. */
export function MoveInput({ fen, disabled, onMove }: { fen: string; disabled: boolean; onMove: (uci: string, fenAfter: string) => void }) {
  const i = useI18n().t.improve
  const id = useId()
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)

  function submit(e: FormEvent) {
    e.preventDefault()
    const move = parseTypedMove(fen, text)
    if (!move) {
      setError(i.illegal(text.trim()))
      return
    }
    setError(null)
    setText('')
    onMove(move.uci, move.fen)
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-1">
      <label htmlFor={id} className="text-[0.8125rem] text-muted">
        {i.typeMove}
      </label>
      <div className="flex gap-2">
        <Input
          id={id}
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={disabled}
          placeholder={i.typeMoveHint}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className="h-10 min-w-0 flex-1 font-mono text-sm disabled:opacity-50"
        />
        <Button type="submit" variant="secondary" size="sm" className="h-10" disabled={disabled || !text.trim()}>
          {i.play}
        </Button>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-[0.8125rem] text-accent">
          {error}
        </p>
      )}
    </form>
  )
}
