export type PartOfDay = 'morning' | 'day' | 'evening' | 'night'

/** Which greeting fits the local time: morning 5–10, day 10–17, evening 17–23, night 23–5. */
export function partOfDay(now: number): PartOfDay {
  const h = new Date(now).getHours()
  if (h >= 5 && h < 10) return 'morning'
  if (h >= 10 && h < 17) return 'day'
  if (h >= 17 && h < 23) return 'evening'
  return 'night'
}
