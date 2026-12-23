import { cn } from '../../lib/cn'

/** Where the picked-up piece can go: a dot on an empty square, a ring around a piece it would take. */
export function TargetMark({ taken }: { taken: boolean }) {
  return (
    <span
      aria-hidden
      data-target-mark={taken ? 'ring' : 'dot'}
      className={cn(
        'pointer-events-none absolute rounded-full',
        taken ? 'inset-[4%] border-[0.3em] border-[rgb(31_41_51/0.4)]' : 'top-1/2 left-1/2 size-[28%] -translate-1/2 bg-[rgb(31_41_51/0.35)]',
      )}
    />
  )
}
