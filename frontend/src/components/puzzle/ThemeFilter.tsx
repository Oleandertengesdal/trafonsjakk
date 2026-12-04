import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { puzzlesApi } from '../../api/endpoints'
import { useI18n } from '../../i18n/I18nProvider'
import { Field, Select } from '../ui/Field'
import { themeName } from './puzzleText'
import { puzzleKeys } from './useReportAttempt'

/** Pick a theme to train (or all of them). The themes come from the server, with how many puzzles each has. */
export function ThemeFilter({ value, onChange }: { value: string; onChange: (theme: string) => void }) {
  const { t, f } = useI18n()
  const p = t.puzzles
  const q = useQuery({ queryKey: puzzleKeys.themes, queryFn: puzzlesApi.themes, staleTime: 60 * 60_000 })
  const options = useMemo(
    () =>
      (q.data ?? [])
        .map((x) => ({ value: x.theme, name: themeName(t, x.theme), count: x.count }))
        .sort((a, b) => a.name.localeCompare(b.name, f.locale)),
    [q.data, t, f.locale],
  )
  return (
    <Field label={p.theme} hint={p.themeHint}>
      {(props) => (
        <Select {...props} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">{p.allThemes}</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {p.themeOption(o.name, o.count)}
            </option>
          ))}
          {/* A theme chosen before the list arrived (or no longer offered) stays selectable */}
          {value && !options.some((o) => o.value === value) && <option value={value}>{themeName(t, value)}</option>}
        </Select>
      )}
    </Field>
  )
}
