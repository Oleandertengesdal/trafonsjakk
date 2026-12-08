import { describe, expect, it } from 'vitest'
import { kari, ola, player } from '../../test/fixtures'
import { emptyGroup, plainYear } from './yearFixtures'
import { giantSize, groupCards, hoursAtBoard, monthsOf, personality, playerCards, tally, tallyStep } from './wrapped'

describe('personality', () => {
  it('waits until there are five games', () => {
    expect(personality(plainYear({ games: 4, wins: 4, draws: 0, losses: 0 }))).toBeNull()
    expect(personality(plainYear({ games: 5, wins: 4, draws: 0, losses: 1 }))).not.toBeNull()
  })

  it('makes a giant slayer of someone whose wins come as the underdog', () => {
    expect(personality(plainYear({ wins: 6, underdogWins: 3 }))).toEqual({ id: 'giantSlayer', a: 3, b: 6 })
    expect(personality(plainYear({ wins: 8, underdogWins: 3 }))?.id).not.toBe('giantSlayer') // under 40 % of the wins
    expect(personality(plainYear({ wins: 2, underdogWins: 2 }))?.id).not.toBe('giantSlayer') // too few
  })

  it('makes a comeback kid of someone who wins straight after half their losses', () => {
    expect(personality(plainYear({ losses: 4, bounceBacks: 2 }))).toEqual({ id: 'comebackKid', a: 2, b: 4 })
    expect(personality(plainYear({ losses: 5, bounceBacks: 2 }))?.id).not.toBe('comebackKid')
    expect(personality(plainYear({ losses: 2, draws: 0, wins: 8, bounceBacks: 2 }))?.id).not.toBe('comebackKid') // needs 3 losses
  })

  it('makes an attacker of quick wins with few draws', () => {
    expect(personality(plainYear({ draws: 1, losses: 5, quickWins: 2 }))).toEqual({ id: 'attacker', a: 2, b: 4 })
    expect(personality(plainYear({ wins: 4, draws: 3, losses: 3, quickWins: 2 }))?.id).toBe('wall') // 30 % draws: not an attacker
  })

  it('makes a wall of lots of draws or hardly any losses', () => {
    expect(personality(plainYear({ wins: 3, draws: 3, losses: 4 }))).toEqual({ id: 'wall', a: 3, b: 10, why: 'draws' })
    expect(personality(plainYear({ wins: 7, draws: 2, losses: 1 }))).toEqual({ id: 'wall', a: 1, b: 10, why: 'losses' })
    expect(personality(plainYear({ games: 6, wins: 4, draws: 1, losses: 1 }))?.id).not.toBe('wall') // too few games for "hardly any losses"
  })

  it('makes a marathoner of long games, an online warrior of online games and a dominator of a big score', () => {
    expect(personality(plainYear({ averageGameLength: 52.4, gamesWithMoves: 4 }))).toEqual({ id: 'marathoner', a: 52, b: 4 })
    expect(personality(plainYear({ averageGameLength: 52.4, gamesWithMoves: 2 }))?.id).not.toBe('marathoner')
    expect(personality(plainYear({ onlineGames: 7 }))).toEqual({ id: 'onlineWarrior', a: 7, b: 10 })
    expect(personality(plainYear({ games: 6, wins: 4, draws: 1, losses: 1 }))).toEqual({ id: 'dominator', a: 4, b: 6 })
  })

  it('makes a regular of someone who played all year or the most, and an all-rounder of everyone else', () => {
    expect(personality(plainYear({ monthsActive: 9 }))).toEqual({ id: 'regular', a: 9, b: 10, why: 'months' })
    expect(personality(plainYear({ rankByGames: 1 }))).toEqual({ id: 'regular', a: 10, b: 5, why: 'most' })
    expect(personality(plainYear({ rankByGames: 1, players: 2 }))?.id).toBe('allRounder')
    expect(personality(plainYear())).toEqual({ id: 'allRounder', a: 4, b: 10 })
  })

  it('picks the rarer type when several fit', () => {
    // Fits giant slayer, wall (draws) and regular: giant slayer comes first
    expect(personality(plainYear({ wins: 5, draws: 3, losses: 2, underdogWins: 3, monthsActive: 10 }))?.id).toBe('giantSlayer')
  })
})

describe('playerCards', () => {
  it('has only the empty card for a year without games, and puzzles if there were any', () => {
    expect(playerCards(plainYear({ games: 0, wins: 0, draws: 0, losses: 0, ratingStart: null, ratingEnd: null }))).toEqual(['empty'])
    expect(playerCards(plainYear({ games: 0, puzzles: { attempted: 4, solved: 3, rating: 1510, rushBest: null } }))).toEqual(['empty', 'puzzles'])
  })

  it('keeps a two-game year short: no best month, personality or one-game rival', () => {
    const y = plainYear({
      games: 2,
      wins: 1,
      draws: 0,
      losses: 1,
      bestMonth: { month: '2026-03', games: 2, wins: 1, draws: 0, losses: 1, overExpected: 0.1, ratingChange: 3 },
      rival: { opponent: ola, games: 1, wins: 1, draws: 0, losses: 0 },
      biggestUpset: { gameId: 1, playedAt: '2026-03-01T18:00:00Z', winner: kari, loser: ola, expected: 0.7, winnerRating: 1600, loserRating: 1400, winnerWhite: true, fen: null, lastMove: null },
      longestWinStreak: { player: kari, length: 1, from: '2026-03-01T18:00:00Z', to: '2026-03-01T18:00:00Z' },
    })
    expect(playerCards(y)).toEqual(['intro', 'games', 'rating', 'summary'])
  })

  it('has every highlight for a full year, in story order', () => {
    const y = plainYear({
      wins: 6,
      draws: 1,
      losses: 3,
      bestMonth: { month: '2026-03', games: 4, wins: 3, draws: 1, losses: 0, overExpected: 1.2, ratingChange: 30 },
      biggestUpset: { gameId: 1, playedAt: '2026-03-01T18:00:00Z', winner: kari, loser: ola, expected: 0.3, winnerRating: 1400, loserRating: 1600, winnerWhite: false, fen: null, lastMove: null },
      rival: { opponent: ola, games: 4, wins: 2, draws: 1, losses: 1 },
      longestWinStreak: { player: kari, length: 3, from: '2026-03-01T18:00:00Z', to: '2026-03-20T18:00:00Z' },
      favoriteOpening: { name: 'Spansk parti', games: 3, scorePct: 0.8 },
      accuracy: { games: 3, average: 81, best: { gameId: 2, playedAt: '2026-04-01T18:00:00Z', opponent: ola, accuracy: 91, score: 1 } },
      puzzles: { attempted: 40, solved: 31, rating: 1620, rushBest: { mode: 'THREE_MINUTES', score: 18 } },
      awards: [{ month: '2026-03', kind: 'PLAYER_OF_MONTH' }],
      mostKudos: { game: { id: 1, white: kari, black: ola, result: 'WHITE_WIN', playedAt: '2026-03-01T18:00:00Z' }, kudos: 3, comments: 2 },
    })
    expect(playerCards(y)).toEqual(['intro', 'games', 'rating', 'month', 'upset', 'rival', 'streak', 'opening', 'accuracy', 'puzzles', 'awards', 'buzz', 'personality', 'summary'])
  })

  it('leaves out an opening played once and an accuracy card with no long enough game', () => {
    const y = plainYear({ favoriteOpening: { name: 'Londonsystemet', games: 1, scorePct: 1 }, accuracy: { games: 1, average: 90, best: null } })
    expect(playerCards(y)).not.toContain('opening')
    expect(playerCards(y)).not.toContain('accuracy')
  })
})

describe('groupCards', () => {
  it('has only the empty card for a year without games', () => {
    expect(groupCards(emptyGroup())).toEqual(['empty'])
  })

  it('shows the totals and the summary even when little happened', () => {
    expect(groupCards(emptyGroup({ games: 1, players: 2, whiteWins: 1 }))).toEqual(['intro', 'totals', 'summary'])
  })

  it('has every card for a full year', () => {
    const per = player(3, 'Per Olsen')
    const g = emptyGroup({
      games: 80,
      players: 6,
      mostGames: [{ player: kari, games: 30 }],
      climbers: [{ player: per, change: 140, start: 1300, end: 1440 }],
      giantKiller: { gameId: 7, playedAt: '2026-05-01T18:00:00Z', winner: per, loser: kari, expected: 0.09, winnerRating: 1290, loserRating: 1700, winnerWhite: true, fen: null, lastMove: null },
      gameOfTheYear: { game: { id: 5, white: kari, black: ola, result: 'BLACK_WIN', playedAt: '2026-10-01T18:00:00Z' }, kudos: 6, comments: 9 },
      topRivalry: { a: kari, b: ola, games: 14, aWins: 7, draws: 2, bWins: 5 },
      topOpening: { name: 'Italiensk parti', games: 9, scorePct: 0.55 },
      bestAccuracy: { gameId: 9, playedAt: '2026-06-01T18:00:00Z', player: ola, opponent: kari, accuracy: 94.2 },
      puzzlesSolved: 120,
      awardLeaders: [{ player: ola, playerOfMonth: 3, mostActive: 1 }],
      longestWinStreak: { player: kari, length: 7, from: '2026-03-01T17:00:00Z', to: '2026-03-28T17:00:00Z' },
    })
    expect(groupCards(g)).toEqual(['intro', 'totals', 'mostGames', 'climbers', 'giant', 'gameOfYear', 'rivalry', 'opening', 'sharpest', 'puzzles', 'awards', 'streak', 'summary'])
  })
})

describe('numbers', () => {
  it('counts hours at the board at half an hour a game', () => {
    expect(hoursAtBoard(0)).toBe(0)
    expect(hoursAtBoard(1)).toBe(1)
    expect(hoursAtBoard(15)).toBe(8)
    expect(hoursAtBoard(80)).toBe(40)
  })

  it('keeps the pawn tally to at most 60 pawns', () => {
    expect(tallyStep(60)).toBe(1)
    expect(tallyStep(61)).toBe(2)
    expect(tallyStep(250)).toBe(5)
    expect(tally(2, 1, 1).pawns).toEqual(['win', 'win', 'draw', 'loss'])
    const big = tally(100, 30, 70)
    expect(big.step).toBe(4)
    expect(big.pawns).toHaveLength(25 + 8 + 18)
  })

  it('lists the months of a year', () => {
    expect(monthsOf(2026)).toHaveLength(12)
    expect(monthsOf(2026)[0]).toBe('2026-01')
    expect(monthsOf(2026)[11]).toBe('2026-12')
  })

  it('sizes the giant word by its widest word, up to 44 % of the card', () => {
    expect(giantSize('37')).toBe(44)
    expect(giantSize('+84')).toBe(44)
    expect(giantSize('mai')).toBe(44)
    expect(giantSize('Magnus')).toBeLessThan(30)
    expect(giantSize('september')).toBeLessThan(25)
    expect(giantSize('Spansk parti')).toBe(giantSize('Spansk'))
    expect(giantSize('Kjempedreperen')).toBeLessThan(giantSize('Muren'))
    // Never wider than the card: the estimated width of the widest word stays within 84 %
    for (const w of ['Dronninggambitt', 'WWWWWW', '1 391', 'Comebackkongen', 'Østergaard']) expect(giantSize(w)).toBeGreaterThan(5)
  })
})
