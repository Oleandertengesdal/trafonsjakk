import { useI18n } from '../../i18n/I18nProvider'

/**
 * A slim red bar along the top of the screen while a page's code is loading. It only appears if that takes
 * longer than 150 ms, so quick changes don't flicker (index.css: .route-progress). With reduced motion it
 * stands still.
 */
export function RouteProgress() {
  const { t } = useI18n()
  return (
    <div
      role="progressbar"
      aria-label={t.common.loading}
      className="route-progress pointer-events-none fixed inset-x-0 top-0 z-[60] h-[3px] overflow-hidden"
    >
      <span className="block h-full w-full rounded-r-full bg-brand" />
    </div>
  )
}
