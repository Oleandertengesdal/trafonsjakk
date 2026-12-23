// The chat between the two players of an online game: during it, and after ("gg"). Messages are shown as
// plain text. A few ready-made replies make it a single tap in the middle of a blitz game.
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { SendHorizontal } from 'lucide-react'
import type { ChatMessage, PlayerRef } from '../../api/types'
import { useI18n } from '../../i18n/I18nProvider'
import { cn } from '../../lib/cn'
import { Input } from '../ui/Field'

const MAX = 300

export interface GameChatProps {
  messages: ChatMessage[]
  me: PlayerRef
  opponent: PlayerRef
  /** Sends a message; rejects if it couldn't be sent (the text then stays in the box). */
  onSend: (text: string) => Promise<void>
}

export function GameChat({ messages, me, opponent, onSend }: GameChatProps) {
  const p = useI18n().t.play
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const log = useRef<HTMLDivElement>(null)

  // Keep the newest message in view
  const last = messages.at(-1)?.id
  useEffect(() => {
    const el = log.current
    if (el) el.scrollTop = el.scrollHeight
  }, [last])

  async function send(message: string) {
    const clean = message.trim()
    if (!clean || sending) return
    setSending(true)
    try {
      await onSend(clean)
      if (message === text) setText('')
    } catch {
      // The page has said what went wrong; keep the text so it can be sent again
    } finally {
      setSending(false)
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    void send(text)
  }

  return (
    <div className="flex flex-col">
      {/* The scrolling box is the log, focusable so the keyboard can scroll it; the list in it stays a list */}
      <div
        ref={log}
        role="log"
        tabIndex={0}
        aria-label={p.chat}
        aria-live="polite"
        className="focus-inset max-h-64 min-h-24 overflow-y-auto px-5 pt-1 pb-3 text-[0.9375rem]"
      >
        {messages.length === 0 && <p className="text-sm text-muted">{p.chatEmpty}</p>}
        <ol className="flex flex-col gap-1.5">
          {messages.map((m) => {
            const mine = m.authorId === me.id
            return (
              <li key={m.id} className={cn('flex max-w-[85%] flex-col', mine ? 'items-end self-end' : 'items-start self-start')}>
                <span className="sr-only">{mine ? p.chatYou : opponent.realName}: </span>
                <span
                  className={cn(
                    'max-w-full rounded-[14px] px-3 py-1.5 whitespace-pre-wrap [overflow-wrap:anywhere]',
                    mine ? 'rounded-br-[4px] bg-ink text-page' : 'rounded-bl-[4px] bg-raised',
                  )}
                >
                  {m.text}
                </span>
              </li>
            )
          })}
        </ol>
      </div>
      <div className="flex flex-wrap gap-1.5 px-5 pb-2">
        {p.quickReplies.map((reply) => (
          <button
            key={reply}
            type="button"
            onClick={() => void send(reply)}
            disabled={sending}
            className="tap hit-target relative rounded-full border border-line px-2.5 py-1 text-[0.8125rem] text-muted hover:border-accent/50 hover:text-ink disabled:opacity-50"
          >
            {reply}
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="flex items-center gap-2 border-t border-line px-3 py-2.5">
        <Input
          aria-label={p.chatLabel}
          placeholder={p.chatPlaceholder}
          value={text}
          maxLength={MAX}
          autoComplete="off"
          enterKeyHint="send"
          onChange={(e) => setText(e.target.value)}
          className="h-10 flex-1"
        />
        <button
          type="submit"
          aria-label={p.chatSend}
          title={p.chatSend}
          disabled={sending || text.trim() === ''}
          className="flex size-10 shrink-0 items-center justify-center rounded-control bg-ink text-page transition-opacity disabled:opacity-40"
        >
          <SendHorizontal aria-hidden className="size-4.5" />
        </button>
      </form>
    </div>
  )
}
