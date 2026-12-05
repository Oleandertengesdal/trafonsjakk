import { NavLink } from 'react-router'
import { useI18n } from '../../i18n/I18nProvider'
import { cn } from '../../lib/cn'

/** Train, the daily puzzle, Puzzle Rush and the leaderboard. Full width on a phone. */
export function PuzzleTabs() {
  const p = useI18n().t.puzzles
  const tabs = [
    { to: '/puzzles', label: p.tabs.train, end: true },
    { to: '/puzzles/daily', label: p.tabs.daily },
    { to: '/puzzles/rush', label: p.tabs.rush },
    { to: '/puzzles/leaderboard', label: p.tabs.leaderboard },
  ]
  return (
    <nav aria-label={p.tabs.label} className="grid grid-cols-4 rounded-full border border-line bg-surface p-1 text-sm sm:inline-grid">
      {tabs.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end={tab.end}
          className={({ isActive }) =>
            cn(
              'truncate rounded-full px-2 py-1.5 text-center font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent sm:px-3.5',
              isActive ? 'bg-ink text-page' : 'text-muted hover:text-ink',
            )
          }
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  )
}
