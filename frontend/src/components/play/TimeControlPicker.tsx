// The time control: with a clock (a preset like 10+5) or daily (days per move). Shared by the challenge form and
// the new online tournament, so both look and work the same.
import { useI18n } from '../../i18n/I18nProvider'
import { DAILY_PRESETS, LIVE_PRESETS, presetLabel, type TimeControlValue } from '../../lib/onlineClock'
import { Segmented } from '../ui/Segmented'

export function TimeControlPicker({ value, onChange }: { value: TimeControlValue; onChange: (v: TimeControlValue) => void }) {
  const p = useI18n().t.play
  return (
    <>
      <Segmented
        label={p.timeControl}
        value={value.kind}
        onChange={(kind) => onChange({ ...value, kind })}
        options={[
          { value: 'LIVE', label: p.kinds.LIVE },
          { value: 'DAILY', label: p.kinds.DAILY },
        ]}
      />
      {value.kind === 'LIVE' ? (
        <Segmented
          label={p.kindHints.LIVE}
          value={value.preset}
          onChange={(preset) => onChange({ ...value, preset })}
          options={LIVE_PRESETS.map((lp, i) => ({ value: String(i), label: <span className="tabular-nums">{presetLabel(lp)}</span> }))}
        />
      ) : (
        <Segmented
          label={p.kindHints.DAILY}
          value={value.days}
          onChange={(days) => onChange({ ...value, days })}
          options={DAILY_PRESETS.map((d) => ({ value: String(d), label: p.days(d) }))}
        />
      )}
    </>
  )
}
