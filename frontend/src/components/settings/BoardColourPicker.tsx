import { useId, useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { cn } from '../../lib/cn'
import { BOARD_COLOURS, getBoardColour, setBoardColour, type BoardColour } from '../../lib/boardColour'

/** The colours of the boards: a little corner of each to choose from. Applies at once, to every board. */
export function BoardColourPicker() {
  const b = useI18n().t.boardColour
  const [colour, setColour] = useState<BoardColour>(getBoardColour)
  const name = useId()
  return (
    <fieldset>
      <legend className="sr-only">{b.label}</legend>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {BOARD_COLOURS.map((c) => (
          <label
            key={c}
            className={cn(
              'tap flex cursor-pointer flex-col gap-2 rounded-control border p-2 text-center text-[0.9375rem] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent',
              c === colour ? 'border-accent font-medium text-accent ring-1 ring-accent' : 'border-line hover:border-faint',
            )}
          >
            <input
              type="radio"
              name={name}
              value={c}
              checked={c === colour}
              onChange={() => {
                setBoardColour(c)
                setColour(c)
              }}
              className="sr-only"
            />
            {/* data-board gives this corner its own colours, whatever the page's are */}
            <span aria-hidden data-board={c} className="grid aspect-[2/1] grid-cols-4 overflow-hidden rounded-[4px]">
              {Array.from({ length: 8 }, (_, i) => (
                <span key={i} className={(i + Math.floor(i / 4)) % 2 === 0 ? 'bg-(--board-light)' : 'bg-(--board-dark)'} />
              ))}
            </span>
            {b.names[c]}
          </label>
        ))}
      </div>
      <p className="mt-3 text-[0.8125rem] text-muted">{b.hint}</p>
    </fieldset>
  )
}
