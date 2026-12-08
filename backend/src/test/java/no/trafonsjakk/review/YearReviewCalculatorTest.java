package no.trafonsjakk.review;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import no.trafonsjakk.review.YearReviewCalculator.AwardKind;
import no.trafonsjakk.review.YearReviewCalculator.AwardRow;
import no.trafonsjakk.review.YearReviewCalculator.GameRow;
import no.trafonsjakk.review.YearReviewCalculator.GroupYear;
import no.trafonsjakk.review.YearReviewCalculator.PlayerYear;
import org.junit.jupiter.api.Test;

class YearReviewCalculatorTest {

    private final List<GameRow> games = new ArrayList<>();
    private long nextId = 1;
    /** Each player's current rating, so before/after values chain like the real history. */
    private final java.util.Map<Long, Double> rating = new java.util.HashMap<>();

    /** A game on {@code date}; white's expected score {@code exp}; each result moves ratings by 20 × (score − expected). */
    private GameRow play(String date, long white, long black, double whiteScore, double exp, String opening, int kudos, int comments, boolean moves) {
        LocalDate d = LocalDate.parse(date);
        double wb = rating.getOrDefault(white, 1500.0);
        double bb = rating.getOrDefault(black, 1500.0);
        double wa = wb + 20 * (whiteScore - exp);
        double ba = bb - 20 * (whiteScore - exp);
        rating.put(white, wa);
        rating.put(black, ba);
        GameRow g = new GameRow(nextId++, d.atTime(18, 0).toInstant(ZoneOffset.UTC), d, white, black, whiteScore, opening,
                wb, wa, bb, ba, exp, kudos, comments, moves ? 40 : 0, false);
        games.add(g);
        return g;
    }

    private GameRow play(String date, long white, long black, double whiteScore, double exp) {
        return play(date, white, black, whiteScore, exp, null, 0, 0, false);
    }

    @Test
    void aPlayerWithoutGamesHasNoYear() {
        play("2026-03-03", 1, 2, 1, 0.5);
        assertThat(YearReviewCalculator.player(3, games, List.of())).isNull();
    }

    @Test
    void countsTheRecordAndRatingFromFirstToLastGame() {
        play("2026-01-10", 1, 2, 1, 0.5);
        play("2026-02-10", 2, 1, 1, 0.5);   // 1 loses as black
        play("2026-02-12", 1, 3, 0.5, 0.5);
        PlayerYear p = YearReviewCalculator.player(1, games, List.of());
        assertThat(p.games()).isEqualTo(3);
        assertThat(p.wins()).isEqualTo(1);
        assertThat(p.losses()).isEqualTo(1);
        assertThat(p.draws()).isEqualTo(1);
        assertThat(p.points()).isEqualTo(1.5);
        assertThat(p.ratingStart()).isEqualTo(1500);
        assertThat(p.ratingEnd()).isCloseTo(1500 + 10 - 10, within(1e-9));
        assertThat(p.ratingPeak()).isCloseTo(1510, within(1e-9));
        assertThat(p.ratingByMonth()).extracting(YearReviewCalculator.MonthRating::month)
                .containsExactly(YearMonth.of(2026, 1), YearMonth.of(2026, 2));
        assertThat(p.monthsActive()).isEqualTo(2);
    }

    @Test
    void theBestMonthIsTheBestPerformanceWithAtLeastTwoGames() {
        play("2026-03-01", 1, 2, 1, 0.1);              // one huge upset in March, alone
        play("2026-05-01", 1, 2, 1, 0.5);
        play("2026-05-08", 1, 3, 1, 0.5);              // May: +1.0 over two games
        play("2026-06-01", 1, 3, 1, 0.6);
        play("2026-06-08", 1, 3, 0, 0.6);              // June: -0.2
        PlayerYear p = YearReviewCalculator.player(1, games, List.of());
        assertThat(p.bestMonth().month()).isEqualTo(YearMonth.of(2026, 5));
        assertThat(p.bestMonth().wins()).isEqualTo(2);
        assertThat(p.bestMonth().overExpected()).isCloseTo(1.0, within(1e-9));

        // With only single-game months, any month can be best
        games.clear();
        play("2026-03-01", 4, 2, 1, 0.1);
        play("2026-04-01", 4, 2, 1, 0.5);
        assertThat(YearReviewCalculator.player(4, games, List.of()).bestMonth().month()).isEqualTo(YearMonth.of(2026, 3));
    }

    @Test
    void theBiggestUpsetIsTheWinWithTheLowestOdds() {
        play("2026-01-01", 1, 2, 1, 0.4);
        GameRow big = play("2026-01-02", 3, 1, 0, 0.8);   // 1 wins as black with 0.2
        play("2026-01-03", 1, 4, 0, 0.05);               // a loss doesn't count, however unlikely a win was
        PlayerYear p = YearReviewCalculator.player(1, games, List.of());
        assertThat(p.biggestUpset().gameId()).isEqualTo(big.id());
        assertThat(p.biggestUpset().expected()).isCloseTo(0.2, within(1e-9));
        assertThat(p.biggestUpset().loserId()).isEqualTo(3);
        assertThat(p.biggestUpset().winnerWhite()).as("1 won with black").isFalse();
        assertThat(YearReviewCalculator.player(4, games, List.of()).biggestUpset()).as("a win as favourite still counts")
                .isNotNull();
    }

    @Test
    void theRivalIsWhoYouPlayedMostAndTheClosestRecordBreaksTies() {
        play("2026-01-01", 1, 2, 1, 0.5);
        play("2026-01-02", 1, 2, 1, 0.5);   // vs 2: 2-0
        play("2026-01-03", 1, 3, 1, 0.5);
        play("2026-01-04", 3, 1, 1, 0.5);   // vs 3: 1-1
        play("2026-01-05", 1, 4, 1, 0.5);
        PlayerYear p = YearReviewCalculator.player(1, games, List.of());
        assertThat(p.rival().opponentId()).isEqualTo(3);
        assertThat(p.rival().games()).isEqualTo(2);
        assertThat(p.rival().wins()).isEqualTo(1);
        assertThat(p.rival().losses()).isEqualTo(1);
    }

    @Test
    void winStreaksEndOnADrawOrLoss() {
        play("2026-01-01", 1, 2, 1, 0.5);   // W
        play("2026-01-02", 2, 1, 0, 0.5);   // W (as black)
        play("2026-01-03", 1, 2, 0.5, 0.5); // D
        play("2026-01-04", 1, 3, 1, 0.5);   // W
        play("2026-01-05", 3, 1, 0, 0.5);   // W
        play("2026-01-06", 1, 3, 1, 0.5);   // W
        play("2026-01-07", 1, 3, 0, 0.5);   // L
        play("2026-01-08", 1, 3, 1, 0.5);   // W
        PlayerYear p = YearReviewCalculator.player(1, games, List.of());
        assertThat(p.longestWinStreak().length()).isEqualTo(3);
        assertThat(p.longestWinStreak().from()).isEqualTo(games.get(3).playedAt());
        assertThat(p.longestWinStreak().to()).isEqualTo(games.get(5).playedAt());
        assertThat(YearReviewCalculator.player(2, games, List.of()).longestWinStreak()).as("never won").isNull();
    }

    @Test
    void theFavouriteOpeningIgnoresCaseAndBlankNames() {
        play("2026-01-01", 1, 2, 1, 0.5, "Italian Game", 0, 0, false);
        play("2026-01-02", 1, 2, 0, 0.5, "italian game ", 0, 0, false);
        play("2026-01-03", 1, 2, 1, 0.5, "Italian Game", 0, 0, false);
        play("2026-01-04", 1, 2, 1, 0.5, "Sicilian", 0, 0, false);
        play("2026-01-05", 1, 2, 1, 0.5, "  ", 0, 0, false);
        PlayerYear p = YearReviewCalculator.player(1, games, List.of());
        assertThat(p.favoriteOpening().name()).isEqualTo("Italian Game");
        assertThat(p.favoriteOpening().games()).isEqualTo(3);
        assertThat(p.favoriteOpening().scorePct()).isCloseTo(2.0 / 3, within(1e-9));

        games.clear();
        play("2026-01-01", 1, 2, 1, 0.5);
        assertThat(YearReviewCalculator.player(1, games, List.of()).favoriteOpening()).as("nobody has to record openings").isNull();
    }

    @Test
    void ranksByGamesAndCountsMovesAndKudos() {
        play("2026-01-01", 1, 2, 1, 0.5, null, 2, 1, true);
        play("2026-01-02", 1, 2, 1, 0.5, null, 3, 0, false);
        play("2026-01-03", 3, 2, 1, 0.5, null, 0, 0, false);
        PlayerYear two = YearReviewCalculator.player(2, games, List.of());
        PlayerYear one = YearReviewCalculator.player(1, games, List.of());
        PlayerYear three = YearReviewCalculator.player(3, games, List.of());
        assertThat(two.rankByGames()).isEqualTo(1);
        assertThat(one.rankByGames()).isEqualTo(2);
        assertThat(three.rankByGames()).isEqualTo(3);
        assertThat(one.players()).isEqualTo(3);
        assertThat(one.gamesWithMoves()).isEqualTo(1);
        assertThat(one.mostKudos().kudos()).isEqualTo(3);
        assertThat(three.mostKudos()).isNull();
        assertThat(one.busiestWeekday().games()).isEqualTo(1);
    }

    @Test
    void theGroupYear() {
        play("2026-01-05", 1, 2, 1, 0.5, null, 1, 4, true);       // Monday
        play("2026-01-12", 2, 1, 1, 0.5, null, 6, 0, false);      // Monday
        play("2026-01-14", 1, 2, 0.5, 0.5);                      // Wednesday
        GameRow upset = play("2026-02-03", 3, 1, 1, 0.15);       // the giant killer
        play("2026-02-04", 3, 2, 0, 0.45);                       // 2 wins with 0.55: not an upset
        play("2026-02-05", 3, 4, 1, 0.5);
        play("2026-02-06", 3, 4, 1, 0.5);
        List<AwardRow> awards = List.of(
                new AwardRow(YearMonth.of(2026, 1), AwardKind.PLAYER_OF_MONTH, 1),
                new AwardRow(YearMonth.of(2026, 1), AwardKind.MOST_ACTIVE, 2),
                new AwardRow(YearMonth.of(2026, 2), AwardKind.PLAYER_OF_MONTH, 3),
                new AwardRow(YearMonth.of(2026, 3), AwardKind.PLAYER_OF_MONTH, 3));

        GroupYear y = YearReviewCalculator.group(games, awards);
        assertThat(y.games()).isEqualTo(7);
        assertThat(y.players()).isEqualTo(4);
        assertThat(y.whiteWins() + y.draws() + y.blackWins()).isEqualTo(7);
        assertThat(y.draws()).isEqualTo(1);
        assertThat(y.gamesWithMoves()).isEqualTo(1);
        assertThat(y.kudos()).isEqualTo(7);
        assertThat(y.comments()).isEqualTo(4);
        assertThat(y.busiestMonth().month()).isEqualTo(YearMonth.of(2026, 2));
        assertThat(y.busiestWeekday().day()).isEqualTo(1);
        assertThat(y.gameOfTheYear().gameId()).as("kudos + comments: 6 vs 5").isEqualTo(2);
        assertThat(y.giantKiller().gameId()).isEqualTo(upset.id());
        assertThat(y.giantKiller().winnerId()).isEqualTo(3);
        assertThat(y.giantKiller().expected()).isCloseTo(0.15, within(1e-9));
        assertThat(y.awardLeaders().getFirst().userId()).isEqualTo(3);
        assertThat(y.awardLeaders().getFirst().playerOfMonth()).isEqualTo(2);
        assertThat(y.mostGames().getFirst().userId()).isIn(1L, 2L, 3L);
        assertThat(y.mostGames()).hasSizeLessThanOrEqualTo(3);
        assertThat(y.climbers()).allMatch(c -> c.change() > 0);
        assertThat(y.topRivalry().games()).isEqualTo(3);   // 1 and 2
        assertThat(y.topRivalry().aWins()).isGreaterThanOrEqualTo(y.topRivalry().bWins());
        assertThat(y.longestWinStreak().length()).isEqualTo(2); // 3: won, lost, won, won
    }

    /** An online game: its ratings are the online pool's (here a made-up 1800 line), not the over-the-board ones. */
    private void playOnline(String date, long white, long black, double whiteScore) {
        LocalDate d = LocalDate.parse(date);
        games.add(new GameRow(nextId++, d.atTime(20, 0).toInstant(ZoneOffset.UTC), d, white, black, whiteScore, null,
                1800, 1800 + 30 * whiteScore, 1800, 1800 - 30 * whiteScore, 0.5, 0, 0, 40, true));
    }

    @Test
    void theRatingLineIsOverTheBoardButOnlineGamesStillCount() {
        play("2026-03-01", 1, 2, 1, 0.5, null, 0, 0, false);  // 1: 1500 -> 1510
        playOnline("2026-12-20", 1, 2, 1);
        PlayerYear p = YearReviewCalculator.player(1, games, List.of());
        assertThat(p.games()).isEqualTo(2);
        assertThat(p.wins()).isEqualTo(2);
        assertThat(p.ratingStart()).isEqualTo(1500);
        assertThat(p.ratingEnd()).isEqualTo(1510);
        assertThat(p.ratingPeak()).isEqualTo(1510);
        assertThat(p.ratingByMonth()).extracting(m -> m.month().toString()).containsExactly("2026-03");
        GroupYear g = YearReviewCalculator.group(games, List.of());
        assertThat(g.climbers()).extracting(c -> c.change()).allMatch(c -> Math.abs(c) == 10);
    }

    @Test
    void someoneWhoOnlyPlayedOnlineGetsTheOnlineLine() {
        playOnline("2026-12-20", 3, 4, 1);
        PlayerYear p = YearReviewCalculator.player(3, games, List.of());
        assertThat(p.ratingStart()).isEqualTo(1800);
        assertThat(p.ratingEnd()).isEqualTo(1830);
    }

    @Test
    void anEmptyGroupYear() {
        GroupYear y = YearReviewCalculator.group(List.of(), List.of());
        assertThat(y.games()).isZero();
        assertThat(y.gameOfTheYear()).isNull();
        assertThat(y.giantKiller()).isNull();
        assertThat(y.topRivalry()).isNull();
        assertThat(y.busiestMonth()).isNull();
        assertThat(y.mostGames()).isEmpty();
    }

    /** A game with {@code plies} half-moves recorded. */
    private GameRow playMoves(String date, long white, long black, double whiteScore, double exp, int plies, String opening) {
        GameRow g = play(date, white, black, whiteScore, exp, opening, 0, 0, plies > 0);
        GameRow withPlies = new GameRow(g.id(), g.playedAt(), g.date(), g.whiteId(), g.blackId(), g.whiteScore(), g.opening(),
                g.whiteBefore(), g.whiteAfter(), g.blackBefore(), g.blackAfter(), g.whiteExpected(), g.kudos(), g.comments(),
                plies, g.online());
        games.set(games.size() - 1, withPlies);
        return withPlies;
    }

    @Test
    void howYouPlayedUnderdogWinsQuickWinsBounceBacksAndMoves() {
        playMoves("2026-01-01", 1, 2, 1, 0.5, 30, null);   // a quick win: 15 moves
        play("2026-01-02", 1, 3, 0, 0.5);                  // a loss…
        playMoves("2026-01-03", 2, 1, 0, 0.7, 80, null);   // …and straight back with a win as the underdog (0.3)
        play("2026-01-04", 2, 1, 1, 0.5);                  // a loss…
        play("2026-01-05", 1, 3, 0.5, 0.5);                // …followed by a draw: no bounce
        playMoves("2026-01-06", 1, 2, 1, 0.42, 120, null); // underdog again, but a long game
        playOnline("2026-01-07", 1, 4, 1);                 // 40 plies, as white
        PlayerYear p = YearReviewCalculator.player(1, games, List.of());
        assertThat(p.wins()).isEqualTo(4);
        assertThat(p.underdogWins()).as("won with under 45 %").isEqualTo(2);
        assertThat(p.quickWins()).as("won in 25 moves or fewer: the first game and the online one").isEqualTo(2);
        assertThat(p.bounceBacks()).isEqualTo(1);
        assertThat(p.onlineGames()).isEqualTo(1);
        assertThat(p.movesPlayed()).as("own moves: 15 + 40 + 60 + 20").isEqualTo(135);
        assertThat(p.averageGameLength()).as("full moves per game with moves: (15 + 40 + 60 + 20) / 4")
                .isCloseTo(33.75, within(1e-9));

        games.clear();
        play("2026-01-01", 1, 2, 1, 0.5);
        PlayerYear none = YearReviewCalculator.player(1, games, List.of());
        assertThat(none.averageGameLength()).as("no moves recorded").isNull();
        assertThat(none.movesPlayed()).isZero();
        assertThat(none.onlineGames()).isZero();
    }

    @Test
    void theGroupCountsOnlineGamesMovesAndTheMostPlayedOpening() {
        playMoves("2026-01-01", 1, 2, 1, 0.5, 30, "Italian Game");
        playMoves("2026-01-02", 2, 3, 0, 0.5, 50, "italian game");
        playMoves("2026-01-03", 3, 1, 0.5, 0.5, 0, "Sicilian");
        playOnline("2026-01-04", 1, 2, 1);
        GroupYear y = YearReviewCalculator.group(games, List.of());
        assertThat(y.onlineGames()).isEqualTo(1);
        assertThat(y.plies()).isEqualTo(30 + 50 + 40);
        assertThat(y.topOpening().name()).isEqualTo("Italian Game");
        assertThat(y.topOpening().games()).isEqualTo(2);
        assertThat(y.topOpening().scorePct()).as("white's score: 1 and 0").isCloseTo(0.5, within(1e-9));
        assertThat(y.giantKiller()).isNull();

        games.clear();
        play("2026-01-01", 1, 2, 1, 0.5);
        assertThat(YearReviewCalculator.group(games, List.of()).topOpening()).isNull();
    }

    private static YearReviewCalculator.AccuracyRow analysed(long id, long white, long black, double whiteScore, int plies,
                                                             double whiteAcc, double blackAcc) {
        return new YearReviewCalculator.AccuracyRow(id, Instant.parse("2026-03-01T18:00:00Z"), white, black, whiteScore, plies,
                whiteAcc, blackAcc);
    }

    @Test
    void theMostAccurateGameNeedsTenMovesOfYourOwn() {
        List<YearReviewCalculator.AccuracyRow> rows = List.of(
                analysed(1, 1, 2, 1, 40, 88.5, 70),    // 20 moves each
                analysed(2, 2, 1, 1, 60, 95, 91.25),   // 1 is black: 91.25
                analysed(3, 1, 3, 1, 9, 99, 40),       // only 5 moves: too short to count as best
                analysed(4, 2, 3, 0.5, 60, 80, 80));   // not 1's game
        YearReviewCalculator.Accuracy a = YearReviewCalculator.accuracy(1, rows);
        assertThat(a.games()).isEqualTo(3);
        assertThat(a.average()).isCloseTo((88.5 + 91.25 + 99) / 3, within(1e-9));
        assertThat(a.best().gameId()).isEqualTo(2);
        assertThat(a.best().accuracy()).isEqualTo(91.25);
        assertThat(a.best().opponentId()).isEqualTo(2);
        assertThat(a.best().score()).as("1 lost that one").isEqualTo(0);

        assertThat(YearReviewCalculator.accuracy(5, rows)).as("nothing analysed").isNull();
        YearReviewCalculator.Accuracy shortOnly = YearReviewCalculator.accuracy(1, List.of(rows.get(2)));
        assertThat(shortOnly.games()).isEqualTo(1);
        assertThat(shortOnly.best()).isNull();

        YearReviewCalculator.AccuracyGame groupBest = YearReviewCalculator.bestAccuracy(rows);
        assertThat(groupBest.gameId()).isEqualTo(2);
        assertThat(groupBest.userId()).isEqualTo(2);
        assertThat(groupBest.accuracy()).isEqualTo(95);
        assertThat(YearReviewCalculator.bestAccuracy(List.of())).isNull();
    }
}
