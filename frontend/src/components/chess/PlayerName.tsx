import { cn } from '../../lib/cn'
import { nameParts } from '../../lib/names'

export type NameFit = 'wrap' | 'clamp' | 'line'
export type NicknameMode = 'inline' | 'below' | 'hide'

/**
 * A member's name, made to fit wherever it goes. Names can be long (up to 60 characters, sometimes one
 * unbroken word, often with a nickname in quotes), so every place that shows one picks how:
 *
 * - `fit="wrap"` (default): wraps over as many lines as it needs, breaking even inside a long word, so it
 *   never makes the page wider. For headings, cards and sentences.
 * - `fit="clamp"`: at most two lines, then an ellipsis. For list rows.
 * - `fit="line"`: one line with an ellipsis. Next to clocks, in table cells and brackets.
 *
 * `nickname` says where a quoted nickname goes: in place as typed, on a quieter line of its own, or left out
 * in the tightest spots. Whenever something may be cut or left out, the full name is in the tooltip.
 */
export function PlayerName({
  name,
  fit = 'wrap',
  nickname = 'inline',
  className,
}: {
  name: string
  fit?: NameFit
  nickname?: NicknameMode
  className?: string
}) {
  const parts = nameParts(name)
  const hasNick = parts.nickname !== null
  const title = fit !== 'wrap' || (hasNick && nickname === 'hide') ? parts.full : undefined
  // line-clamp sets its own display; `block` only where nothing else does
  const fitClass = fit === 'line' ? 'block truncate' : fit === 'clamp' ? 'line-clamp-2' : 'block'

  if (hasNick && nickname === 'below') {
    return (
      <span title={title} className={cn('block min-w-0 hyphens-auto [overflow-wrap:anywhere]', className)}>
        <span className={fitClass}>{parts.plain}</span>
        <span className={cn('block text-[0.8125em] font-normal text-muted', fit !== 'wrap' && 'truncate')}>{parts.quoted}</span>
      </span>
    )
  }

  const text = hasNick && nickname === 'hide' ? parts.plain : parts.full
  return (
    <span title={title} className={cn('min-w-0 hyphens-auto [overflow-wrap:anywhere]', fit !== 'wrap' && fitClass, className)}>
      {text}
    </span>
  )
}
