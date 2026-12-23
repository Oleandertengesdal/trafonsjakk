import { useEffect, useId, useRef, type ReactNode } from 'react'

/**
 * Native <dialog> with focus trapping and Esc handled by the browser. It fades and rises in and back out
 * (`.dialog` in index.css: --dur-enter in, --dur-exit out); on phones it is a sheet along the bottom edge,
 * where a thumb can reach its buttons.
 */
export function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="dialog m-auto w-[min(92vw,30rem)] rounded-panel border border-line bg-surface p-0 text-ink shadow-lift max-sm:mb-0 max-sm:w-full max-sm:max-w-full max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0"
    >
      <div className="p-6 max-sm:pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <h2 id={titleId} className="font-display text-xl font-semibold tracking-[-0.01em]">{title}</h2>
        <div className="mt-4">{children}</div>
      </div>
    </dialog>
  )
}
