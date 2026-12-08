// "Årets sjakk" logic without React: which cards a year gets, the chess personality and small number helpers.
// The card components (playerSlides, groupSlides) follow these plans, so thin years never get empty cards.
import type { GroupYear, PlayerYear } from '../../api/types'

/** Card colours, from the Trafon building: brick, slate roof, window-trim cream, lamplight and the green door. */
export type Tone = 'brick' | 'night' | 'cream' | 'lamp' | 'green'

/** The background colour of each tone, for the stage around the card. */
export const toneColor: Record<Tone, string> = {
  brick: '#c23a2e',
  night: '#2e333a',
  cream: '#fbf6ec',
  lamp: '#f3cf86',
  green: '#2b6a4b',
}

/** Whether to animate: not with reduced motion (and not without a window, in tests). */
export function animates() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

// ---------- personality ----------

export type PersonalityId =
  | 'giantSlayer'
  | 'comebackKid'
  | 'attacker'
  | 'wall'
  | 'marathoner'
  | 'onlineWarrior'
  | 'dominator'
  | 'regular'
  | 'allRounder'

/**
 * The personality and the two numbers that earned it (what they are depends on the personality). The wall and
 * the regular each have two ways in: `why` says which.
 */
export interface Personality {
  id: PersonalityId
  a: number
  b: number
  why?: 'draws' | 'losses' | 'months' | 'most'
}

/** Fewer games than this and it's too early to say what kind of player someone is. */
export const PERSONALITY_MIN_GAMES = 5

/**
 * "Your chess personality", from how the year went. The first rule that fits wins, so the rarer, sharper
 * types come first and "the all-rounder" catches everyone else:
 *
 * 1. Giant slayer: at least 3 wins as the underdog (45 % or less), and at least 40 % of all wins.
 * 2. Comeback kid: at least 3 losses, and won straight after at least half of them (2 or more times).
 * 3. Attacker: at least 2 wins in 25 moves or fewer, 30 % or more of the wins, and 15 % draws or fewer.
 * 4. Wall: a quarter of the games drawn, or (with 8+ games) losing 15 % of them or fewer.
 * 5. Marathoner: 45 moves or more per game on average, over at least 3 games with moves.
 * 6. Online warrior: at least 5 online games, and 60 % or more of the games.
 * 7. Dominator: won 65 % or more.
 * 8. Regular: played in 8 or more months, or played the most games in a group of 3+.
 * 9. All-rounder: everyone else.
 */
export function personality(y: PlayerYear): Personality | null {
  const { games, wins, draws, losses } = y
  if (games < PERSONALITY_MIN_GAMES) return null
  if (y.underdogWins >= 3 && y.underdogWins >= 0.4 * wins) return { id: 'giantSlayer', a: y.underdogWins, b: wins }
  if (losses >= 3 && y.bounceBacks >= 2 && y.bounceBacks >= 0.5 * losses) return { id: 'comebackKid', a: y.bounceBacks, b: losses }
  if (y.quickWins >= 2 && y.quickWins >= 0.3 * wins && draws <= 0.15 * games) return { id: 'attacker', a: y.quickWins, b: wins }
  if (draws >= 0.25 * games) return { id: 'wall', a: draws, b: games, why: 'draws' }
  if (games >= 8 && losses <= 0.15 * games) return { id: 'wall', a: losses, b: games, why: 'losses' }
  if (y.averageGameLength !== null && y.averageGameLength >= 45 && y.gamesWithMoves >= 3) {
    return { id: 'marathoner', a: Math.round(y.averageGameLength), b: y.gamesWithMoves }
  }
  if (y.onlineGames >= 5 && y.onlineGames >= 0.6 * games) return { id: 'onlineWarrior', a: y.onlineGames, b: games }
  if (wins >= 0.65 * games) return { id: 'dominator', a: wins, b: games }
  if (y.monthsActive >= 8) return { id: 'regular', a: y.monthsActive, b: games, why: 'months' }
  if (y.rankByGames === 1 && y.players >= 3) return { id: 'regular', a: games, b: y.players, why: 'most' }
  return { id: 'allRounder', a: wins, b: games }
}

// ---------- card plans ----------

export type PlayerCard =
  | 'empty'
  | 'intro'
  | 'games'
  | 'rating'
  | 'month'
  | 'upset'
  | 'rival'
  | 'streak'
  | 'opening'
  | 'accuracy'
  | 'puzzles'
  | 'awards'
  | 'buzz'
  | 'personality'
  | 'summary'

/**
 * The cards for one player's year, in story order: a teaser, the build-up (games, rating), the highlights,
 * the personality and a summary to share. A card is only there when it has something to say.
 */
export function playerCards(y: PlayerYear): PlayerCard[] {
  const puzzles = !!y.puzzles && (y.puzzles.attempted > 0 || !!y.puzzles.rushBest)
  if (y.games === 0) return puzzles ? ['empty', 'puzzles'] : ['empty']
  const cards: PlayerCard[] = ['intro', 'games']
  if (y.ratingStart !== null && y.ratingEnd !== null) cards.push('rating')
  if (y.bestMonth && y.bestMonth.games >= 2 && y.games >= 3) cards.push('month')
  if (y.biggestUpset && y.biggestUpset.expected < 0.5) cards.push('upset')
  if (y.rival && y.rival.games >= 2) cards.push('rival')
  if (y.longestWinStreak && y.longestWinStreak.length >= 2) cards.push('streak')
  if (y.favoriteOpening && y.favoriteOpening.games >= 2) cards.push('opening')
  if (y.accuracy?.best) cards.push('accuracy')
  if (puzzles) cards.push('puzzles')
  if (y.awards.length > 0) cards.push('awards')
  if (y.mostKudos) cards.push('buzz')
  if (personality(y)) cards.push('personality')
  cards.push('summary')
  return cards
}

export type GroupCard =
  | 'empty'
  | 'intro'
  | 'totals'
  | 'mostGames'
  | 'climbers'
  | 'giant'
  | 'gameOfYear'
  | 'rivalry'
  | 'opening'
  | 'sharpest'
  | 'puzzles'
  | 'awards'
  | 'streak'
  | 'summary'

/** The group's year: totals, the people, the games, and a summary to share. */
export function groupCards(y: GroupYear): GroupCard[] {
  if (y.games === 0) return ['empty']
  const cards: GroupCard[] = ['intro', 'totals']
  if (y.mostGames.length > 0) cards.push('mostGames')
  if (y.climbers.length > 0) cards.push('climbers')
  if (y.giantKiller) cards.push('giant')
  if (y.gameOfTheYear) cards.push('gameOfYear')
  if (y.topRivalry) cards.push('rivalry')
  if (y.topOpening && y.topOpening.games >= 2) cards.push('opening')
  if (y.bestAccuracy) cards.push('sharpest')
  if (y.puzzlesSolved > 0) cards.push('puzzles')
  if (y.awardLeaders.length > 0 && y.awardLeaders[0].playerOfMonth > 0) cards.push('awards')
  if (y.longestWinStreak && y.longestWinStreak.length >= 2) cards.push('streak')
  cards.push('summary')
  return cards
}

// ---------- numbers ----------

/** A rough game length for "hours at the board": the club plays rapid, so about half an hour. */
export const MINUTES_PER_GAME = 30

/** Hours at the board for `games` games, rounded to whole hours (at least 1 for any games). */
export function hoursAtBoard(games: number): number {
  if (games <= 0) return 0
  return Math.max(1, Math.round((games * MINUTES_PER_GAME) / 60))
}

/** How many games one pawn stands for in a tally, so it never has more than `max` pawns. */
export function tallyStep(games: number, max = 60): number {
  return games <= max ? 1 : Math.ceil(games / max)
}

export type Outcome = 'win' | 'draw' | 'loss'

/** A tally of pawns: wins first, then draws, then losses, each pawn standing for `step` games (rounded up). */
export function tally(wins: number, draws: number, losses: number, max = 60): { step: number; pawns: Outcome[] } {
  const step = tallyStep(wins + draws + losses, max)
  const n = (x: number) => Math.ceil(x / step)
  return {
    step,
    pawns: [...Array<Outcome>(n(wins)).fill('win'), ...Array<Outcome>(n(draws)).fill('draw'), ...Array<Outcome>(n(losses)).fill('loss')],
  }
}

/** The months of a year ("2026-01" … "2026-12"). */
export const monthsOf = (year: number) => Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`)

/** Rough widths of the condensed display face, in em: capitals and digits are wide, lower case narrow. */
function wordWidth(word: string): number {
  let w = 0
  for (const ch of word) {
    if (/[A-ZÆØÅ0-9%×+−–]/.test(ch)) w += /[MWÆ%]/.test(ch) ? 0.72 : 0.54
    else if (/[mwæ]/.test(ch)) w += 0.62
    else if (/[iljft.,'\u00a0\u202f]/.test(ch)) w += 0.24
    else w += 0.43
  }
  return w
}

/**
 * Font size (in % of the card's width) for the giant word on a card: the widest word decides, so "september"
 * or "Kjempedreperen" never breaks inside a word or runs off the card. Never bigger than 44.
 */
export function giantSize(text: string): number {
  // Split only where a line can break: "22 %" is written with a no-break space and stays together
  const widest = Math.max(0.01, ...text.split(/[ \t\n]+/).map(wordWidth))
  return Math.min(44, Math.floor((84 / widest) * 10) / 10)
}

/** The first name, for talking about someone on a card. */
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name
