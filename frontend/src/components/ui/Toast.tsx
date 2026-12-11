import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Info, XCircle } from 'lucide-react'
import { DURATION } from '../../lib/motion'
import { SuccessCheck } from './SuccessCheck'

type Tone = 'success' | 'error' | 'info'

/** One thing to do about what just happened, like undoing it. A real button in the toast. */
export interface ToastAction {
  label: string
  onClick: () => void
}

export interface ToastOptions {
  tone?: Tone
  action?: ToastAction
}

/**
 * `toast(message)`, `toast(message, 'error')`, or `toast(message, { tone, action })`. A toast with an action
 * stays longer, so there is time to reach the button.
 */
export type ShowToast = (message: string, options?: Tone | ToastOptions) => void

interface ToastItem {
  id: number
  tone: Tone
  message: string
  action?: ToastAction
  leaving?: boolean
}

/** How long a toast stays before it leaves; longer when it offers an action. */
export const TOAST_MS = 4200
export const TOAST_WITH_ACTION_MS = 7000

const ToastContext = createContext<ShowToast>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])

  const remove = useCallback((id: number) => {
    // Leaving: slides down and fades (--dur-exit), then it's gone. Timers rather than animation events,
    // so it also goes where nothing animates (reduced motion, tests).
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, leaving: true } : x)))
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), DURATION.exit)
  }, [])

  const push = useCallback<ShowToast>((message, options) => {
    const { tone = 'success', action } = typeof options === 'string' ? { tone: options } : (options ?? {})
    const id = Date.now() + Math.random()
    setItems((xs) => [...xs, { id, tone, message, action }])
  }, [])

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex flex-col items-center gap-2 px-4 md:bottom-6"
      >
        {items.map((t) => (
          <ToastView key={t.id} item={t} onDone={remove} />
        ))}
      </div>
    </ToastContext.Provider>
  )
}

/**
 * One toast. Errors are alerts (assertive), everything else a status (polite) (WCAG 4.1.3). Its time runs
 * out on its own, but stands still while the pointer is over it or focus is in it (WCAG 2.2.1).
 */
function ToastView({ item: t, onDone }: { item: ToastItem; onDone: (id: number) => void }) {
  const [paused, setPaused] = useState(false)
  const left = useRef(t.action ? TOAST_WITH_ACTION_MS : TOAST_MS)
  const hovered = useRef(false)
  const focused = useRef(false)

  useEffect(() => {
    if (paused || t.leaving) return
    const started = Date.now()
    const timer = setTimeout(() => onDone(t.id), left.current)
    return () => {
      clearTimeout(timer)
      left.current = Math.max(0, left.current - (Date.now() - started))
    }
  }, [paused, t.leaving, t.id, onDone])

  const hold = () => setPaused(hovered.current || focused.current)
  const action = t.action

  return (
    <div
      role={t.tone === 'error' ? 'alert' : 'status'}
      aria-atomic="true"
      data-leaving={t.leaving || undefined}
      data-paused={paused || undefined}
      onMouseEnter={() => {
        hovered.current = true
        hold()
      }}
      onMouseLeave={() => {
        hovered.current = false
        hold()
      }}
      onFocus={() => {
        focused.current = true
        hold()
      }}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
        focused.current = false
        hold()
      }}
      className={
        (t.leaving ? 'animate-exit ' : 'animate-enter ') +
        'pointer-events-auto flex max-w-full items-center sm:max-w-md gap-2.5 rounded-control bg-roof px-4 py-3 text-[0.9375rem] text-trim shadow-[0_12px_32px_-12px_rgb(0_0_0/0.45)]'
      }
    >
      {t.tone === 'success' ? (
        <SuccessCheck className="size-4.5 text-[#7fd1a6]" />
      ) : t.tone === 'error' ? (
        <XCircle aria-hidden className="size-4.5 shrink-0 text-[#f19a8f]" />
      ) : (
        <Info aria-hidden className="size-4.5 shrink-0 text-[#f3cf86]" />
      )}
      <span className="min-w-0 [overflow-wrap:anywhere]">{t.message}</span>
      {action && (
        <button
          type="button"
          onClick={() => {
            action.onClick()
            onDone(t.id)
          }}
          className="tap hit-target relative -my-1 -mr-1.5 ml-1 shrink-0 rounded-[8px] px-2.5 py-1 font-semibold text-[#f3cf86] hover:bg-white/10 focus-visible:outline-[#f3cf86]"
        >
          {action.label}
        </button>
      )}
    </div>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useToast = () => useContext(ToastContext)
