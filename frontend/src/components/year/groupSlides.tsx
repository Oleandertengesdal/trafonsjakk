import type { GroupYear } from '../../api/types'
import { signed } from '../../i18n/format'
import { useI18n } from '../../i18n/I18nProvider'
import { Bubbles, Dial, FaceOff, Journey, OpeningMove, PawnTally, PodiumBlocks, PuzzleGrid, Rosettes, StreakRow } from './art'
import { IntroArt, UpsetArt } from './bigArt'
import { A, CardAvatar, CardLink, CountUp, Giant, Lede, Note, Poster } from './Poster'
import type { Slide } from './StoryViewer'
import { SummaryCard } from './SummaryCard'
import { firstName, groupCards, hoursAtBoard, tally, type GroupCard } from './wrapped'

/** The group's year, following `groupCards`: totals, the people, the games, and a summary to share. */
export function useGroupSlides(y: GroupYear): Slide[] {
  const { t, f } = useI18n()
  const c = t.year
  const footer = c.footer(y.year)
  const moves = Math.round(y.plies / 2)

  const build: Record<GroupCard, () => Slide> = {
    empty: () => ({
      key: 'empty',
      tone: 'cream',
      label: c.groupEmpty(y.year),
      card: (
        <Poster tone="cream" kicker={c.title(y.year)} footer={footer} art={<IntroArt lit={false} />}>
          <A as="h2" delay={150} className="wr-lede text-[9cqw]">
            {c.groupEmpty(y.year)}
          </A>
          <Note>{c.emptyBody}</Note>
        </Poster>
      ),
    }),

    intro: () => ({
      key: 'intro',
      tone: 'night',
      label: `${c.groupIntroKicker(y.year)}. ${c.groupIntroLede(y.games, y.players)}`,
      card: (
        <Poster tone="night" kicker={c.groupIntroKicker(y.year)} footer={footer} art={<IntroArt lit />} floor={false}>
          <Giant text={String(y.year)} className="wr-hi" />
          <Lede>{c.groupIntroLede(y.games, y.players)}</Lede>
          {!y.complete && <Note>{c.introSoFar}</Note>}
        </Poster>
      ),
    }),

    totals: () => {
      const hours = hoursAtBoard(y.games)
      const { pawns } = tally(y.whiteWins + y.blackWins, y.draws, 0)
      const facts = [
        moves > 0 && c.movesRecorded(f.decimal(moves)),
        y.onlineGames > 0 && c.onlineGames(y.onlineGames),
        c.whiteScore(f.pct((y.whiteWins + y.draws / 2) / y.games)),
        c.drawShare(f.pct(y.draws / y.games)),
        y.busiestMonth && c.busiestMonth(f.month(y.busiestMonth.month)),
        y.busiestWeekday && c.busiestDay(f.weekdays(y.busiestWeekday.day)),
        y.kudos + y.comments > 0 && c.social(y.kudos, y.comments),
      ].filter(Boolean) as string[]
      return {
        key: 'totals',
        tone: 'brick',
        label: `${c.totalsKicker}: ${y.games} ${c.totalsLede(hours)} ${facts.join('. ')}.`,
        card: (
          <Poster tone="brick" kicker={c.totalsKicker} footer={footer} art={<PawnTally pawns={pawns} />}>
            <Giant text={String(y.games)}>
              <CountUp value={y.games} />
            </Giant>
            <Lede>{c.totalsLede(hours)}</Lede>
            <A as="ul" delay={600} className="wr-note mt-[3cqw] grid grid-cols-2 gap-x-[4cqw] gap-y-[1.5cqw] opacity-90">
              {facts.slice(0, 6).map((x) => (
                <li key={x} className="border-t border-current/25 pt-[1cqw]">
                  {x}
                </li>
              ))}
            </A>
          </Poster>
        ),
      }
    },

    mostGames: () => {
      const top = y.mostGames[0]
      return {
        key: 'mostGames',
        tone: 'lamp',
        label: `${c.mostGames}: ${c.mostGamesLede(top.player.realName, top.games)} ${y.mostGames.slice(1).map((r) => `${r.player.realName} ${r.games}`).join(', ')}`,
        card: (
          <Poster
            tone="lamp"
            kicker={c.mostGames}
            footer={footer}
            art={
              <PodiumBlocks
                rows={y.mostGames.slice(0, 3).map((r) => ({ key: r.player.username, value: r.games, label: String(r.games), top: <CardAvatar player={r.player} size="md" /> }))}
              />
            }
          >
            <Giant text={firstName(top.player.realName)} />
            <Lede>{c.mostGamesLede(top.player.realName, top.games)}</Lede>
            {y.mostGames.length > 1 && <Note>{y.mostGames.slice(1).map((r) => `${r.player.realName} ${r.games}`).join(', ')}</Note>}
          </Poster>
        ),
      }
    },

    climbers: () => {
      const top = y.climbers[0]
      return {
        key: 'climbers',
        tone: 'night',
        label: `${c.climbers}: ${signed(top.change)}. ${c.climberLede(top.player.realName, top.start, top.end)}`,
        card: (
          <Poster tone="night" kicker={c.climbers} footer={footer} floor={false} art={<Journey start={top.start} points={[top.end]} labels={[String(top.start), String(top.end)]} />}>
            <Giant text={signed(top.change)} className="wr-hi" />
            <Lede>{c.climberLede(top.player.realName, top.start, top.end)}</Lede>
            {y.climbers.length > 1 && <Note>{y.climbers.slice(1).map((r) => `${r.player.realName} ${signed(r.change)}`).join(', ')}</Note>}
          </Poster>
        ),
      }
    },

    giant: () => {
      const u = y.giantKiller!
      const body = c.giantKillerBody(u.winner.realName, u.loser.realName, u.winnerRating, u.loserRating)
      return {
        key: 'giant',
        tone: 'green',
        label: `${c.giantKiller}: ${f.pct(u.expected)}. ${body}`,
        card: (
          <Poster tone="green" kicker={c.giantKiller} footer={footer} art={<UpsetArt upset={u} label={c.finalPosition(u.winnerWhite ? u.winner.realName : u.loser.realName, u.winnerWhite ? u.loser.realName : u.winner.realName)} />}>
            <Giant text={f.pct(u.expected)} className="wr-hi" />
            <Lede>{body}</Lede>
            <Note>{f.date(u.playedAt)}</Note>
            <CardLink to={`/games/${u.gameId}`}>{c.seeGame}</CardLink>
          </Poster>
        ),
      }
    },

    gameOfYear: () => {
      const g = y.gameOfTheYear!
      return {
        key: 'gameOfYear',
        tone: 'cream',
        label: `${c.gameOfYear}: ${c.gameOfYearLede(g.game.white.realName, g.game.black.realName)} ${c.buzzBody(g.kudos, g.comments)}`,
        card: (
          <Poster tone="cream" kicker={c.gameOfYear} footer={footer} art={<Bubbles kudos={g.kudos} comments={g.comments} />}>
            <A as="p" delay={150} className="wr-lede text-[9cqw]">
              {c.gameOfYearLede(g.game.white.realName, g.game.black.realName)}
            </A>
            <Lede>{c.buzzBody(g.kudos, g.comments)}</Lede>
            <Note>{f.date(g.game.playedAt)}</Note>
            <CardLink to={`/games/${g.game.id}`}>{c.seeGame}</CardLink>
          </Poster>
        ),
      }
    },

    rivalry: () => {
      const r = y.topRivalry!
      return {
        key: 'rivalry',
        tone: 'brick',
        label: `${c.rivalry}: ${r.a.realName} – ${r.b.realName}. ${c.rivalryLede(r.games)} ${c.rivalScore(r.aWins, r.bWins)}`,
        card: (
          <Poster tone="brick" kicker={c.rivalry} footer={footer} art={<FaceOff left={<CardAvatar player={r.a} size="md" />} right={<CardAvatar player={r.b} size="md" />} />}>
            <A as="p" delay={150} className="wr-lede text-[9cqw] leading-[1.05]">
              {r.a.realName}
              <br />
              <span className="wr-hi">{r.b.realName}</span>
            </A>
            <Lede>
              {c.rivalryLede(r.games)} <span className="wr-hi">{c.rivalScore(r.aWins, r.bWins)}</span>
            </Lede>
            {r.draws > 0 && <Note>{c.rivalNote(r.aWins, r.draws, r.bWins)}</Note>}
          </Poster>
        ),
      }
    },

    opening: () => {
      const o = y.topOpening!
      return {
        key: 'opening',
        tone: 'cream',
        label: `${c.groupOpening}: ${o.name}. ${c.groupOpeningBody(o.games, f.pct(o.scorePct))}`,
        card: (
          <Poster tone="cream" kicker={c.groupOpening} footer={footer} art={<OpeningMove />}>
            <Giant text={o.name} />
            <Lede>{c.groupOpeningBody(o.games, f.pct(o.scorePct))}</Lede>
          </Poster>
        ),
      }
    },

    sharpest: () => {
      const a = y.bestAccuracy!
      return {
        key: 'sharpest',
        tone: 'green',
        label: `${c.sharpest}: ${f.decimal1(a.accuracy)} ${c.sharpestLede(a.player.realName, a.opponent.realName, f.date(a.playedAt))}`,
        card: (
          <Poster tone="green" kicker={c.sharpest} footer={footer} floor={false} art={<Dial value={a.accuracy} />}>
            <Giant text={f.decimal1(a.accuracy)} className="wr-hi">
              <CountUp value={Math.round(a.accuracy * 10) / 10} format={f.decimal1} />
            </Giant>
            <Lede>{c.sharpestLede(a.player.realName, a.opponent.realName, f.date(a.playedAt))}</Lede>
            <CardLink to={`/games/${a.gameId}`}>{c.seeGame}</CardLink>
          </Poster>
        ),
      }
    },

    puzzles: () => ({
      key: 'puzzles',
      tone: 'lamp',
      label: `${c.groupPuzzles}: ${y.puzzlesSolved} ${c.groupPuzzlesLede} ${y.topSolver ? c.topSolver(y.topSolver.player.realName, y.topSolver.games) : ''}`,
      card: (
        <Poster tone="lamp" kicker={c.groupPuzzles} footer={footer} art={<PuzzleGrid attempted={y.puzzlesSolved} solved={y.puzzlesSolved} />}>
          <Giant text={String(y.puzzlesSolved)}>
            <CountUp value={y.puzzlesSolved} />
          </Giant>
          <Lede>{c.groupPuzzlesLede}</Lede>
          {y.topSolver && <Note>{c.topSolver(y.topSolver.player.realName, y.topSolver.games)}</Note>}
        </Poster>
      ),
    }),

    awards: () => {
      const leader = y.awardLeaders[0]
      const others = y.awardLeaders.slice(1, 4).filter((l) => l.playerOfMonth > 0)
      return {
        key: 'awards',
        tone: 'night',
        label: `${c.awardLeader}: ${c.awardLeaderBody(leader.player.realName, leader.playerOfMonth)}`,
        card: (
          <Poster
            tone="night"
            kicker={c.awardLeader}
            footer={footer}
            art={<Rosettes items={Array.from({ length: leader.playerOfMonth }, (_, i) => ({ key: String(i), label: String(i + 1), gold: true }))} />}
          >
            <Giant text={firstName(leader.player.realName)} className="wr-hi" />
            <Lede>{c.awardLeaderBody(leader.player.realName, leader.playerOfMonth)}</Lede>
            {leader.mostActive > 0 && <Note>{c.awardActive(leader.mostActive)}</Note>}
            {others.length > 0 && <Note delay={700}>{others.map((l) => `${l.player.realName} ${l.playerOfMonth}×`).join(', ')}</Note>}
          </Poster>
        ),
      }
    },

    streak: () => {
      const s = y.longestWinStreak!
      return {
        key: 'streak',
        tone: 'night',
        label: `${c.groupStreak}: ${c.groupStreakLede(s.player.realName, s.length)} ${c.fromTo(f.date(s.from), f.date(s.to))}`,
        card: (
          <Poster tone="night" kicker={c.groupStreak} footer={footer} art={<StreakRow n={s.length} />}>
            <Giant text={String(s.length)} className="wr-hi">
              <CountUp value={s.length} duration={700} />
            </Giant>
            <Lede>{c.groupStreakLede(s.player.realName, s.length)}</Lede>
            <Note>{c.fromTo(f.date(s.from), f.date(s.to))}</Note>
          </Poster>
        ),
      }
    },

    summary: () => {
      const stats: [string, string][] = [
        [c.sGames, String(y.games)],
        [c.sPlayers, String(y.players)],
      ]
      if (moves > 0) stats.push([c.sMoves, f.decimal(moves)])
      if (y.mostGames[0]) stats.push([c.sMostGames, firstName(y.mostGames[0].player.realName)])
      if (y.topRivalry) stats.push([c.sRivalry, `${firstName(y.topRivalry.a.realName)}–${firstName(y.topRivalry.b.realName)}`])
      if (y.giantKiller) stats.push([c.sGiantKiller, firstName(y.giantKiller.winner.realName)])
      if (y.climbers[0] && stats.length < 6) stats.push([c.sClimber, firstName(y.climbers[0].player.realName)])
      if (y.topOpening && y.topOpening.games >= 2 && stats.length < 6) stats.push([c.sOpening, y.topOpening.name])
      return {
        key: 'summary',
        tone: 'night',
        label: `${c.summary}: ${c.groupIntroKicker(y.year)}. ${stats.map(([k, v]) => `${k}: ${v}`).join(', ')}`,
        card: <SummaryCard kicker={c.summary} footer={footer} title={t.appName} year={y.year} badge={null} stats={stats.slice(0, 6)} />,
      }
    },
  }

  return groupCards(y).map((key) => build[key]())
}
