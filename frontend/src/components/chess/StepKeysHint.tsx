import { useI18n } from '../../i18n/I18nProvider'
import { cn } from '../../lib/cn'

/** The keys that step through a game, as named for `aria-keyshortcuts` on the element that handles them. */
export const STEP_KEYS = 'ArrowLeft ArrowRight Home End'

/**
 * A quiet "← → to step" next to a viewer's buttons, so the arrow keys are discoverable. Only where there is
 * a keyboard and a mouse (hover: hover and pointer: fine); screen readers get `aria-keyshortcuts` instead.
 */
export function StepKeysHint({ className }: { className?: string }) {
  const { t } = useI18n()
  return (
    <span
      data-step-keys-hint
      className={cn('hidden self-center text-[0.75rem] whitespace-nowrap text-faint [@media(hover:hover)_and_(pointer:fine)]:inline', className)}
    >
      {t.viewer.stepKeys}
    </span>
  )
}
