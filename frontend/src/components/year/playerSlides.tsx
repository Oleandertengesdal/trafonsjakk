import type { PlayerYear } from '../../api/types'
import { signed } from '../../i18n/format'
import { useI18n } from '../../i18n/I18nProvider'
import { Bubbles, Dial, FaceOff, Journey, MonthRank, OpeningMove, PawnTally, PuzzleGrid, Rosettes, StreakRow } from './art'
import { Emblem, IntroArt, UpsetArt } from './bigArt'
import { A, CardAvatar, CardLink, CountUp, Giant, Lede, Note, Poster } from './Poster'
import type { Slide } from './StoryViewer'
import { SummaryCard } from './SummaryCard'
import { firstName, hoursAtBoard, monthsOf, personality, playerCards, tally, type PlayerCard } from './wrapped'

/** The cards for one player's year, following `playerCards`: only the ones with something to say. */
export function usePlayerSlides(y: PlayerYear, isMe: boolean): Slide[] {
  const { t, f } = useI18n()
  const c = t.year
  const name = firstName(y.player.realName)
  const footer = c.footer(y.year)
  const persona = personality(y)

  const build: Record<PlayerCard, () => Slide> = {
    empty: () => {
      const title = isMe ? c.emptyYou(y.year) : c.emptyPlayer(name, y.year)
      return {
        key: 'empty',
        tone: 'cream',
        label: title,
        card: (
          <Poster tone="cream" kicker={c.title(y.year)} footer={footer} art={<IntroArt lit={false} />}>
            <A as="h2" delay={150} className="wr-lede text-[9cqw]">
              {title}
            </A>
            <Note>{c.emptyBody}</Note>
          </Poster>
        ),
      }
    },

    intro: () => ({
      key: 'intro',
      tone: 'night',
      label: `${isMe ? c.introKicker(y.year) : c.introKickerPlayer(name, y.year)}. ${isMe ? c.introLede : c.introLedePlayer(name)}`,
      card: (
        <Poster tone="night" kicker={isMe ? c.introKicker(y.year) : c.introKickerPlayer(name, y.year)} footer={footer} art={<IntroArt lit />} floor={false}>
          <Giant text={c.hello(name)} />
          <Lede>{isMe ? c.introLede : c.introLedePlayer(name)}</Lede>
          {!y.complete && <Note>{c.introSoFar}</Note>}
        </Poster>
      ),
    }),

    games: () => {
      const hours = hoursAtBoard(y.games)
      const { pawns } = tally(y.wins, y.draws, y.losses)
      const rank =
        // Only the top three: nobody needs to be told they came last
        y.rankByGames && y.rankByGames <= 3 && y.players > 2 ? (y.rankByGames === 1 ? (isMe ? c.mostGamesYou : c.mostGamesPlayer(name)) : c.rankByGames(y.rankByGames, y.players)) : null
      return {
        key: 'games',
        tone: 'brick',
        label: `${y.games} ${c.gamesLede(y.games, hours)}`,
        card: (
          <Poster tone="brick" kicker={c.gamesKicker} footer={footer} art={<PawnTally pawns={pawns} />}>
            <Giant text={String(y.games)}>
              <CountUp value={y.games} />
            </Giant>
            <Lede>{c.gamesLede(y.games, hours)}</Lede>
            <Note>
              {c.record(y.wins, y.draws, y.losses)}. {y.onlineGames > 0 && c.online(y.onlineGames)} {rank}
            </Note>
          </Poster>
        ),
      }
    },

    rating: () => {
      const change = y.ratingEnd! - y.ratingStart!
      const months = y.ratingByMonth
      return {
        key: 'rating',
        tone: 'night',
        label: `${c.ratingKicker}: ${signed(change)}. ${c.ratingFromTo(y.ratingStart!, y.ratingEnd!)}`,
        card: (
          <Poster
            tone="night"
            kicker={c.ratingKicker}
            footer={footer}
            floor={false}
            art={
              <Journey
                start={y.ratingStart!}
                points={months.map((m) => m.rating)}
                labels={months.length > 0 ? [f.month(`${y.year}-01`), f.month(months[months.length - 1].month)] : undefined}
              />
            }
          >
            <Giant text={signed(change)} className={change >= 0 ? 'wr-hi' : undefined} />
            <Lede>{c.ratingFromTo(y.ratingStart!, y.ratingEnd!)}</Lede>
            {y.ratingPeak !== null && y.ratingPeak > Math.max(y.ratingStart!, y.ratingEnd!) && <Note>{c.ratingPeak(y.ratingPeak)}</Note>}
          </Poster>
        ),
      }
    },

    month: () => {
      const m = y.bestMonth!
      const active = new Set(y.ratingByMonth.map((r) => r.month))
      active.add(m.month)
      const day = y.busiestWeekday && y.busiestWeekday.games >= 2 ? f.weekday(y.busiestWeekday.day) : null
      return {
        key: 'month',
        tone: 'lamp',
        label: `${c.bestMonth}: ${f.month(m.month)}. ${c.monthLede(m.wins, m.draws, m.losses, m.games)}`,
        card: (
          <Poster tone="lamp" kicker={c.bestMonth} footer={footer} art={<MonthRank months={monthsOf(y.year)} active={active} best={m.month} initial={f.monthInitial} />}>
            <Giant text={f.month(m.month)} />
            <Lede>{c.monthLede(m.wins, m.draws, m.losses, m.games)}</Lede>
            <Note>
              {c.monthRating(signed(m.ratingChange))} {day && (isMe ? c.chessDay(day) : c.chessDayPlayer(name, day))}
            </Note>
          </Poster>
        ),
      }
    },

    upset: () => {
      const u = y.biggestUpset!
      return {
        key: 'upset',
        tone: 'green',
        label: `${c.biggestUpset}: ${f.pct(u.expected)}. ${isMe ? c.upsetYou(u.loser.realName, u.loserRating) : c.upsetPlayer(name, u.loser.realName, u.loserRating)}`,
        card: (
          <Poster tone="green" kicker={c.biggestUpset} footer={footer} art={<UpsetArt upset={u} label={c.finalPosition(u.winnerWhite ? u.winner.realName : u.loser.realName, u.winnerWhite ? u.loser.realName : u.winner.realName)} />}>
            <Giant text={f.pct(u.expected)} className="wr-hi" />
            <Lede>{isMe ? c.upsetYou(u.loser.realName, u.loserRating) : c.upsetPlayer(name, u.loser.realName, u.loserRating)}</Lede>
            <Note>{f.date(u.playedAt)}</Note>
            <CardLink to={`/games/${u.gameId}`}>{c.seeGame}</CardLink>
          </Poster>
        ),
      }
    },

    rival: () => {
      const r = y.rival!
      return {
        key: 'rival',
        tone: 'brick',
        label: `${c.rival}: ${r.opponent.realName}. ${c.rivalLede(r.games)} ${c.rivalNote(r.wins, r.draws, r.losses)}`,
        card: (
          <Poster
            tone="brick"
            kicker={c.rival}
            footer={footer}
            art={<FaceOff left={<CardAvatar player={y.player} size="md" />} right={<CardAvatar player={r.opponent} size="md" />} />}
          >
            <Giant text={r.opponent.realName} />
            <Lede>
              {c.rivalLede(r.games)} <span className="wr-hi">{c.rivalScore(r.wins, r.losses)}</span>
            </Lede>
            <Note>{c.rivalNote(r.wins, r.draws, r.losses)}</Note>
          </Poster>
        ),
      }
    },

    streak: () => {
      const s = y.longestWinStreak!
      return {
        key: 'streak',
        tone: 'night',
        label: `${c.streak}: ${s.length}. ${c.fromTo(f.date(s.from), f.date(s.to))}`,
        card: (
          <Poster tone="night" kicker={c.streak} footer={footer} art={<StreakRow n={s.length} />}>
            <Giant text={String(s.length)} className="wr-hi">
              <CountUp value={s.length} duration={700} />
            </Giant>
            <Lede>{c.streakLede(s.length)}</Lede>
            <Note>{c.fromTo(f.date(s.from), f.date(s.to))}</Note>
          </Poster>
        ),
      }
    },

    opening: () => {
      const o = y.favoriteOpening!
      return {
        key: 'opening',
        tone: 'cream',
        label: `${c.opening}: ${o.name}. ${c.openingBody(o.games, f.pct(o.scorePct))}`,
        card: (
          <Poster tone="cream" kicker={c.opening} footer={footer} art={<OpeningMove />}>
            <Giant text={o.name} />
            <Lede>{c.openingBody(o.games, f.pct(o.scorePct))}</Lede>
          </Poster>
        ),
      }
    },

    accuracy: () => {
      const a = y.accuracy!
      const best = a.best!
      return {
        key: 'accuracy',
        tone: 'green',
        label: `${c.accuracyKicker}: ${f.decimal1(best.accuracy)} ${c.accuracyLede(best.opponent.realName, f.date(best.playedAt))}`,
        card: (
          <Poster tone="green" kicker={c.accuracyKicker} footer={footer} art={<Dial value={best.accuracy} />} floor={false}>
            <Giant text={f.decimal1(best.accuracy)} className="wr-hi">
              <CountUp value={Math.round(best.accuracy * 10) / 10} format={f.decimal1} />
            </Giant>
            <Lede>{c.accuracyLede(best.opponent.realName, f.date(best.playedAt))}</Lede>
            {a.games > 1 && <Note>{c.accuracyAverage(f.decimal1(a.average), a.games)}</Note>}
            <CardLink to={`/games/${best.gameId}`}>{c.seeGame}</CardLink>
          </Poster>
        ),
      }
    },

    puzzles: () => {
      const p = y.puzzles!
      const notes = [p.rating !== null ? c.puzzleRating(p.rating) : null, p.rushBest ? c.rushBest(p.rushBest.score, c.rushModes[p.rushBest.mode]) : null].filter(Boolean).join(' ')
      return {
        key: 'puzzles',
        tone: 'lamp',
        label: p.attempted > 0 ? `${c.puzzlesKicker}: ${p.solved} ${c.puzzlesLede(p.attempted)} ${notes}` : `${c.puzzlesKicker}: ${c.puzzlesRushOnly} ${notes}`,
        card: (
          <Poster tone="lamp" kicker={c.puzzlesKicker} footer={footer} art={p.attempted > 0 ? <PuzzleGrid attempted={p.attempted} solved={p.solved} /> : undefined}>
            {p.attempted > 0 ? (
              <>
                <Giant text={String(p.solved)}>
                  <CountUp value={p.solved} />
                </Giant>
                <Lede>{c.puzzlesLede(p.attempted)}</Lede>
              </>
            ) : (
              <Lede delay={150}>{c.puzzlesRushOnly}</Lede>
            )}
            {notes && <Note>{notes}</Note>}
          </Poster>
        ),
      }
    },

    awards: () => {
      const sorted = [...y.awards].sort((a, b) => a.month.localeCompare(b.month))
      const months = (kind: string) => sorted.filter((a) => a.kind === kind).map((a) => f.month(a.month))
      const pom = months('PLAYER_OF_MONTH')
      const active = months('MOST_ACTIVE')
      const accurate = months('MOST_ACCURATE')
      const lines = [
        pom.length > 0 && c.awardMonths(t.awards.kind.PLAYER_OF_MONTH, pom.join(', ')),
        active.length > 0 && c.awardMonths(t.awards.kind.MOST_ACTIVE, active.join(', ')),
        accurate.length > 0 && c.awardMonths(t.awards.kind.MOST_ACCURATE, accurate.join(', ')),
      ].filter(Boolean) as string[]
      return {
        key: 'awards',
        tone: 'night',
        label: `${c.awards}: ${y.awards.length}. ${lines.join(' ')}`,
        card: (
          <Poster
            tone="night"
            kicker={c.awards}
            footer={footer}
            art={<Rosettes items={sorted.map((a) => ({ key: `${a.month}-${a.kind}`, label: f.monthInitial(a.month), gold: a.kind === 'PLAYER_OF_MONTH' }))} />}
          >
            <Giant text={c.awardTimes(y.awards.length)} className="wr-hi" />
            <Lede>{c.awardsLede(y.awards.length)}</Lede>
            {lines.map((l, i) => (
              <Note key={l} delay={550 + i * 120}>
                {l}
              </Note>
            ))}
          </Poster>
        ),
      }
    },

    buzz: () => {
      const k = y.mostKudos!
      const opponent = k.game.white.id === y.player.id ? k.game.black : k.game.white
      return {
        key: 'buzz',
        tone: 'cream',
        label: `${c.buzz}: ${c.against(opponent.realName)}. ${c.buzzBody(k.kudos, k.comments)}`,
        card: (
          <Poster tone="cream" kicker={c.buzz} footer={footer} art={<Bubbles kudos={k.kudos} comments={k.comments} />}>
            <A as="p" delay={150} className="wr-lede text-[10cqw]">
              {c.against(opponent.realName)}
            </A>
            <Lede>{c.buzzBody(k.kudos, k.comments)}</Lede>
            <Note>{f.date(k.game.playedAt)}</Note>
            <CardLink to={`/games/${k.game.id}`}>{c.seeGame}</CardLink>
          </Poster>
        ),
      }
    },

    personality: () => {
      const p = persona!
      const info = c.personalities[p.id]
      const why = personalityWhy(c.why, p)
      return {
        key: 'personality',
        tone: 'brick',
        label: `${isMe ? c.personalityKicker : c.personalityKickerPlayer(name)}: ${info.name}. ${info.tagline} ${why}`,
        card: (
          <Poster tone="brick" kicker={isMe ? c.personalityKicker : c.personalityKickerPlayer(name)} footer={footer} art={<Emblem id={p.id} />}>
            <A as="p" delay={100} className="wr-lede opacity-95">
              {isMe ? c.youAre : c.isA(name)}
            </A>
            <Giant text={info.name} delay={400} className="wr-hi" />
            <Lede delay={800}>{info.tagline}</Lede>
            <Note delay={1100}>{why}</Note>
          </Poster>
        ),
      }
    },

    summary: () => {
      const stats: [string, string][] = [
        [c.sGames, String(y.games)],
        [c.sRecord, `${y.wins}–${y.draws}–${y.losses}`],
      ]
      if (y.ratingStart !== null && y.ratingEnd !== null) stats.push([c.sRating, signed(y.ratingEnd - y.ratingStart)])
      if (y.bestMonth && y.bestMonth.games >= 2) stats.push([c.sBestMonth, f.month(y.bestMonth.month)])
      if (y.rival && y.rival.games >= 2) stats.push([c.sRival, firstName(y.rival.opponent.realName)])
      if (y.longestWinStreak && y.longestWinStreak.length >= 2) stats.push([c.sStreak, String(y.longestWinStreak.length)])
      if (y.favoriteOpening && y.favoriteOpening.games >= 2 && stats.length < 6) stats.push([c.sOpening, y.favoriteOpening.name])
      if (y.puzzles && y.puzzles.solved > 0 && stats.length < 6) stats.push([c.sPuzzles, String(y.puzzles.solved)])
      const title = c.personalities[persona?.id ?? 'allRounder'].name
      return {
        key: 'summary',
        tone: 'night',
        label: `${c.summary}: ${y.player.realName}, ${y.year}. ${persona ? `${title}. ` : ''}${stats.map(([k, v]) => `${k}: ${v}`).join(', ')}`,
        card: (
          <SummaryCard
            kicker={c.summary}
            footer={footer}
            player={y.player}
            title={y.player.realName}
            year={y.year}
            badge={persona ? { id: persona.id, name: title } : null}
            stats={stats.slice(0, 6)}
          />
        ),
      }
    },
  }

  return playerCards(y).map((key) => build[key]())
}

type WhyTexts = ReturnType<typeof useI18n>['t']['year']['why']

/** The sentence that backs up the personality. */
export function personalityWhy(w: WhyTexts, p: NonNullable<ReturnType<typeof personality>>): string {
  switch (p.id) {
    case 'giantSlayer':
      return w.giantSlayer(p.a, p.b)
    case 'comebackKid':
      return w.comebackKid(p.a, p.b)
    case 'attacker':
      return w.attacker(p.a, p.b)
    case 'wall':
      return p.why === 'losses' ? w.wallLosses(p.a, p.b) : w.wallDraws(p.a, p.b)
    case 'marathoner':
      return w.marathoner(p.a)
    case 'onlineWarrior':
      return w.onlineWarrior(p.a, p.b)
    case 'dominator':
      return w.dominator(p.a, p.b)
    case 'regular':
      return p.why === 'most' ? w.regularMost(p.a, p.b) : w.regularMonths(p.a)
    case 'allRounder':
      return w.allRounder(p.a, p.b)
  }
}
