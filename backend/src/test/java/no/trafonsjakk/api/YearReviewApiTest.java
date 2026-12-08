package no.trafonsjakk.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.time.LocalDate;
import java.time.Year;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import no.trafonsjakk.support.ApiSession.Response;
import no.trafonsjakk.support.IntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

/** "Årets sjakk": a year in review per player and for the group. */
class YearReviewApiTest extends IntegrationTest {

    static final ZoneId OSLO = ZoneId.of("Europe/Oslo");

    Player admin;
    Player alice;
    Player bob;
    Player carol;
    Player dave;
    int last;

    @BeforeEach
    void players() {
        admin = registerAdmin();
        alice = registerMember(admin, "alice");
        bob = registerMember(admin, "bob");
        carol = registerMember(admin, "carol");
        dave = registerMember(admin, "dave");
        last = Year.now(OSLO).getValue() - 1;
    }

    private Instant at(int year, int month, int day, int hour, int minute) {
        return LocalDate.of(year, month, day).atTime(hour, minute).atZone(OSLO).toInstant();
    }

    private long played(Player white, Player black, String result, Instant when, Map<String, Object> extra) {
        Map<String, Object> body = new java.util.LinkedHashMap<>(game(white.id(), black.id(), result, when));
        body.putAll(extra);
        Response created = admin.api().post("/api/games", body);
        assertThat(created.status()).as("%s", created).isEqualTo(201);
        long id = created.json().path("id").asLong();
        assertThat(admin.api().post("/api/admin/games/" + id + "/resolve", Map.of("action", "CONFIRM")).status()).isEqualTo(200);
        return id;
    }

    private long played(Player white, Player black, String result, Instant when) {
        return played(white, black, result, when, Map.of());
    }

    private JsonNode get(Player viewer, String path) {
        Response r = viewer.api().get(path);
        assertThat(r.status()).as("%s", r).isEqualTo(200);
        return r.json();
    }

    /** A year with a dominant player, an upset, a lively game and an award. */
    private long story() {
        played(alice, bob, "WHITE_WIN", at(last, 3, 3, 18, 0), Map.of("opening", "Italian Game"));
        long lively = played(bob, alice, "BLACK_WIN", at(last, 3, 10, 18, 0),
                Map.of("opening", "italian game", "moves", "1. e4 e5 2. Nf3 Nc6 3. Bc4"));
        played(alice, bob, "WHITE_WIN", at(last, 3, 17, 18, 0));
        played(carol, alice, "WHITE_WIN", at(last, 4, 7, 18, 0));   // carol beats the in-form alice
        played(bob, carol, "DRAW", at(last, 5, 5, 18, 0));
        assertThat(carol.api().put("/api/games/" + lively + "/kudos", Map.of()).status()).isEqualTo(200);
        assertThat(dave.api().post("/api/games/" + lively + "/comments", Map.of("body", "What a finish")).status()).isEqualTo(201);
        return lively;
    }

    @Test
    void aPlayersYear() {
        story();
        JsonNode y = get(bob, "/api/year/" + last + "/players/" + alice.username());
        assertThat(y.path("year").asInt()).isEqualTo(last);
        assertThat(y.path("complete").asBoolean()).isTrue();
        assertThat(y.path("player").path("username").asString()).isEqualTo(alice.username());
        assertThat(y.path("games").asInt()).isEqualTo(4);
        assertThat(y.path("wins").asInt()).isEqualTo(3);
        assertThat(y.path("losses").asInt()).isEqualTo(1);
        assertThat(y.path("ratingStart").asInt()).isEqualTo(1500);
        assertThat(y.path("ratingEnd").asInt()).isEqualTo(rating(alice));
        assertThat(y.path("ratingPeak").asInt()).isGreaterThanOrEqualTo(y.path("ratingEnd").asInt());
        assertThat(y.path("ratingByMonth")).extracting(m -> m.path("month").asString()).containsExactly(last + "-03", last + "-04");
        assertThat(y.path("bestMonth").path("month").asString()).isEqualTo(last + "-03");
        assertThat(y.path("bestMonth").path("wins").asInt()).isEqualTo(3);
        assertThat(y.path("rival").path("opponent").path("id").asLong()).isEqualTo(bob.id());
        assertThat(y.path("rival").path("games").asInt()).isEqualTo(3);
        assertThat(y.path("longestWinStreak").path("length").asInt()).isEqualTo(3);
        assertThat(y.path("favoriteOpening").path("name").asString()).isEqualTo("Italian Game");
        assertThat(y.path("favoriteOpening").path("games").asInt()).isEqualTo(2);
        assertThat(y.path("gamesWithMoves").asInt()).isEqualTo(1);
        assertThat(y.path("mostKudos").path("kudos").asInt()).isEqualTo(1);
        assertThat(y.path("mostKudos").path("comments").asInt()).isEqualTo(1);
        assertThat(y.path("rankByGames").asInt()).isEqualTo(1);
        assertThat(y.path("players").asInt()).isEqualTo(3);
        assertThat(y.path("awards")).anyMatch(a -> a.path("month").asString().equals(last + "-03")
                && a.path("kind").asString().equals("PLAYER_OF_MONTH"));

        JsonNode c = get(alice, "/api/year/" + last + "/players/" + carol.username());
        assertThat(c.path("biggestUpset").path("loser").path("id").asLong()).isEqualTo(alice.id());
        assertThat(c.path("biggestUpset").path("expected").asDouble()).isLessThan(0.5);
        assertThat(c.path("favoriteOpening").isNull()).as("openings are optional").isTrue();
    }

    @Test
    void someoneWhoDidntPlayGetsAnEmptyYear() {
        story();
        JsonNode y = get(alice, "/api/year/" + last + "/players/" + dave.username());
        assertThat(y.path("games").asInt()).isZero();
        assertThat(y.path("rival").isNull()).isTrue();
        assertThat(y.path("ratingStart").isNull()).isTrue();
        assertThat(y.path("players").asInt()).isEqualTo(3);
        assertThat(y.path("awards")).isEmpty();
    }

    @Test
    void theGroupsYear() {
        long lively = story();
        JsonNode y = get(dave, "/api/year/" + last);
        assertThat(y.path("games").asInt()).isEqualTo(5);
        assertThat(y.path("players").asInt()).isEqualTo(3);
        assertThat(y.path("draws").asInt()).isEqualTo(1);
        assertThat(y.path("kudos").asInt()).isEqualTo(1);
        assertThat(y.path("comments").asInt()).isEqualTo(1);
        assertThat(y.path("gamesWithMoves").asInt()).isEqualTo(1);
        assertThat(y.path("busiestMonth").path("month").asString()).isEqualTo(last + "-03");
        assertThat(y.path("gameOfTheYear").path("game").path("id").asLong()).isEqualTo(lively);
        assertThat(y.path("gameOfTheYear").path("game").path("black").path("id").asLong()).isEqualTo(alice.id());
        assertThat(y.path("giantKiller").path("winner").path("id").asLong()).isEqualTo(carol.id());
        assertThat(y.path("giantKiller").path("expected").asDouble()).isLessThan(0.5);
        assertThat(y.path("awardLeaders").get(0).path("player").path("id").asLong()).isEqualTo(alice.id());
        assertThat(y.path("awardLeaders").get(0).path("playerOfMonth").asInt()).isEqualTo(1);
        assertThat(y.path("mostGames").get(0).path("player").path("id").asLong()).isEqualTo(alice.id());
        assertThat(y.path("mostGames").get(0).path("games").asInt()).isEqualTo(4);
        assertThat(y.path("topRivalry").path("a").path("id").asLong()).isEqualTo(alice.id());
        assertThat(y.path("topRivalry").path("aWins").asInt()).isEqualTo(3);
        assertThat(y.path("longestWinStreak").path("player").path("id").asLong()).isEqualTo(alice.id());
    }

    @Test
    void yearsFollowNorwegianTimeAndOnlyConfirmedGamesCount() {
        played(alice, bob, "WHITE_WIN", at(last, 12, 31, 23, 30));
        played(alice, bob, "WHITE_WIN", at(last + 1, 1, 1, 0, 30));      // still Dec 31 in UTC
        long voided = played(alice, bob, "WHITE_WIN", at(last, 6, 1, 18, 0));
        admin.api().post("/api/admin/games/" + voided + "/resolve", Map.of("action", "VOID"));
        alice.api().post("/api/games", game(alice.id(), bob.id(), "WHITE_WIN", at(last, 6, 2, 18, 0)));   // pending

        assertThat(get(bob, "/api/year/" + last + "/players/" + alice.username()).path("games").asInt()).isEqualTo(1);
        assertThat(get(bob, "/api/year/" + (last + 1) + "/players/" + alice.username()).path("games").asInt()).isEqualTo(1);
        assertThat(get(bob, "/api/year/" + last).path("games").asInt()).isEqualTo(1);
        JsonNode current = get(bob, "/api/year/" + (last + 1));
        assertThat(current.path("complete").asBoolean()).as("this year isn't over").isFalse();
    }

    @Test
    void anEmptyYear() {
        JsonNode y = get(alice, "/api/year/" + last);
        assertThat(y.path("games").asInt()).isZero();
        assertThat(y.path("gameOfTheYear").isNull()).isTrue();
        assertThat(y.path("mostGames")).isEmpty();
    }

    @Test
    void rejectsYearsOutOfRangeAndUnknownPlayers() {
        for (String bad : List.of("1999", String.valueOf(last + 2), "-1")) {
            Response r = alice.api().get("/api/year/" + bad);
            assertThat(r.status()).as(bad).isEqualTo(400);
            assertThat(r.json().path("code").asString()).as(bad).isEqualTo("year.bad_year");
        }
        Response notANumber = alice.api().get("/api/year/abc");
        assertThat(notANumber.status()).isEqualTo(400);
        assertThat(notANumber.json().path("code").asString()).isEqualTo("request.malformed");
        Response r = alice.api().get("/api/year/" + last + "/players/nobody-here");
        assertThat(r.status()).isEqualTo(404);
        assertThat(r.json().path("code").asString()).isEqualTo("player.not_found");
        assertThat(alice.api().get("/api/year/" + last + "/players/" + bob.username().toUpperCase()).status())
                .as("usernames are case-insensitive").isEqualTo(200);
    }

    @Test
    void needsYouToBeLoggedIn() {
        assertThat(session().get("/api/year/" + last).status()).isEqualTo(401);
        assertThat(session().get("/api/year/" + last + "/players/" + alice.username()).status()).isEqualTo(401);
    }

    private void analysed(long gameId, int plies, double whiteAccuracy, double blackAccuracy) {
        jdbc.update("""
                insert into game_analyses (game_id, moves_hash, depth, plies, evals, white_accuracy, black_accuracy)
                values (?, repeat('0', 64), 14, ?, '[]', ?, ?)""", gameId, plies, whiteAccuracy, blackAccuracy);
    }

    private int puzzles;

    private void puzzle(Player p, boolean solved, Instant when, double ratingAfter) {
        String id = jdbc.queryForObject("select id from puzzles order by id offset ? limit 1", String.class, puzzles++);
        jdbc.update("""
                insert into puzzle_attempts (user_id, puzzle_id, solved, rated, seconds, rating_before, rating_after, source, attempted_at)
                values (?, ?, ?, true, 20, 1500, ?, 'TRAINER', ?)""", p.id(), id, solved, ratingAfter, java.sql.Timestamp.from(when));
    }

    /** Another, unrated try at a puzzle the player has already had (the last one handed out). */
    private void retry(Player p, boolean solved, Instant when) {
        String id = jdbc.queryForObject("select id from puzzles order by id offset ? limit 1", String.class, puzzles - 1);
        jdbc.update("""
                insert into puzzle_attempts (user_id, puzzle_id, solved, rated, seconds, rating_before, rating_after, source, attempted_at)
                values (?, ?, ?, false, 20, 1500, 1500, 'TRAINER', ?)""", p.id(), id, solved, java.sql.Timestamp.from(when));
    }

    private void rush(Player p, String mode, int score, Instant when) {
        jdbc.update("""
                insert into puzzle_rush_runs (user_id, mode, puzzle_ids, score, started_at, finished_at)
                values (?, ?, '{}', ?, ?, ?)""", p.id(), mode, score, java.sql.Timestamp.from(when), java.sql.Timestamp.from(when));
    }

    static final String SCHOLARS_MATE = "1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#";

    @Test
    void theUpsetComesWithItsFinalPositionAndThePlayingStyleNumbers() {
        played(alice, bob, "WHITE_WIN", at(last, 3, 3, 18, 0));
        played(alice, carol, "WHITE_WIN", at(last, 3, 4, 18, 0));
        played(alice, bob, "WHITE_WIN", at(last, 3, 5, 18, 0));
        // bob, now the underdog, mates alice in seven plies
        long upset = played(bob, alice, "WHITE_WIN", at(last, 4, 1, 18, 0), Map.of("moves", SCHOLARS_MATE));
        long garbled = played(carol, alice, "WHITE_WIN", at(last, 4, 2, 18, 0), Map.of("moves", "1. e4 e5 2. Ke7"));

        JsonNode b = get(alice, "/api/year/" + last + "/players/" + bob.username());
        assertThat(b.path("biggestUpset").path("gameId").asLong()).isEqualTo(upset);
        assertThat(b.path("biggestUpset").path("winnerWhite").asBoolean()).isTrue();
        assertThat(b.path("biggestUpset").path("fen").asString())
                .isEqualTo("r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4");
        assertThat(b.path("biggestUpset").path("lastMove").asString()).isEqualTo("h5f7");
        assertThat(b.path("underdogWins").asInt()).isEqualTo(1);
        assertThat(b.path("quickWins").asInt()).isEqualTo(1);
        assertThat(b.path("bounceBacks").asInt()).as("lost twice, then won").isEqualTo(1);
        assertThat(b.path("movesPlayed").asInt()).isEqualTo(4);
        assertThat(b.path("averageGameLength").asDouble()).isEqualTo(3.5);
        assertThat(b.path("onlineGames").asInt()).isZero();

        JsonNode c = get(alice, "/api/year/" + last + "/players/" + carol.username());
        assertThat(c.path("biggestUpset").path("gameId").asLong()).isEqualTo(garbled);
        assertThat(c.path("biggestUpset").path("fen").isNull()).as("moves that don't play out show no board").isTrue();

        JsonNode g = get(alice, "/api/year/" + last);
        assertThat(g.path("giantKiller").path("fen").isString()).isTrue();
        assertThat(g.path("plies").asInt()).isEqualTo(7 + 3);
        assertThat(g.path("onlineGames").asInt()).isZero();
        assertThat(get(alice, "/api/year/" + last + "/players/" + dave.username()).path("averageGameLength").isNull()).isTrue();
    }

    @Test
    void accuracyFromTheSavedAnalyses() {
        long first = played(alice, bob, "WHITE_WIN", at(last, 3, 3, 18, 0), Map.of("moves", SCHOLARS_MATE));
        long second = played(bob, alice, "DRAW", at(last, 3, 4, 18, 0), Map.of("moves", SCHOLARS_MATE));
        analysed(first, 40, 92.4, 61);
        analysed(second, 40, 70, 88);
        long otherYear = played(alice, bob, "WHITE_WIN", at(last - 1, 3, 3, 18, 0), Map.of("moves", SCHOLARS_MATE));
        analysed(otherYear, 40, 99, 99);

        JsonNode a = get(bob, "/api/year/" + last + "/players/" + alice.username());
        assertThat(a.path("accuracy").path("games").asInt()).isEqualTo(2);
        assertThat(a.path("accuracy").path("average").asDouble()).isCloseTo(90.2, org.assertj.core.api.Assertions.within(1e-9));
        assertThat(a.path("accuracy").path("best").path("gameId").asLong()).isEqualTo(first);
        assertThat(a.path("accuracy").path("best").path("accuracy").asDouble()).isEqualTo(92.4);
        assertThat(a.path("accuracy").path("best").path("opponent").path("id").asLong()).isEqualTo(bob.id());
        assertThat(a.path("accuracy").path("best").path("score").asDouble()).isEqualTo(1);
        assertThat(get(bob, "/api/year/" + last + "/players/" + carol.username()).path("accuracy").isNull()).isTrue();

        JsonNode g = get(bob, "/api/year/" + last);
        assertThat(g.path("bestAccuracy").path("gameId").asLong()).isEqualTo(first);
        assertThat(g.path("bestAccuracy").path("player").path("id").asLong()).isEqualTo(alice.id());
        assertThat(g.path("bestAccuracy").path("opponent").path("id").asLong()).isEqualTo(bob.id());
    }

    @Test
    void puzzlesSolvedInTheYear() {
        played(alice, bob, "WHITE_WIN", at(last, 3, 3, 18, 0));
        puzzle(alice, true, at(last, 2, 1, 12, 0), 1520);
        puzzle(alice, false, at(last, 2, 2, 12, 0), 1510);
        puzzle(alice, true, at(last, 11, 2, 12, 0), 1544);
        puzzle(alice, true, at(last - 1, 11, 2, 12, 0), 1400);   // the year before
        puzzle(bob, true, at(last, 5, 5, 12, 0), 1515);
        rush(alice, "THREE_MINUTES", 14, at(last, 6, 1, 12, 0));
        rush(alice, "FIVE_MINUTES", 21, at(last, 6, 2, 12, 0));
        rush(alice, "SURVIVAL", 30, at(last - 1, 6, 2, 12, 0));    // the year before

        JsonNode a = get(bob, "/api/year/" + last + "/players/" + alice.username()).path("puzzles");
        assertThat(a.path("attempted").asInt()).isEqualTo(3);
        assertThat(a.path("solved").asInt()).isEqualTo(2);
        assertThat(a.path("rating").asInt()).as("after the year's last puzzle").isEqualTo(1544);
        assertThat(a.path("rushBest").path("mode").asString()).isEqualTo("FIVE_MINUTES");
        assertThat(a.path("rushBest").path("score").asInt()).isEqualTo(21);
        assertThat(get(bob, "/api/year/" + last + "/players/" + carol.username()).path("puzzles").isNull())
                .as("no puzzles, no puzzle card").isTrue();
        assertThat(get(bob, "/api/year/" + last + "/players/" + bob.username()).path("puzzles").path("rushBest").isNull()).isTrue();

        JsonNode g = get(bob, "/api/year/" + last);
        assertThat(g.path("puzzlesSolved").asInt()).isEqualTo(3);
        assertThat(g.path("topSolver").path("player").path("id").asLong()).isEqualTo(alice.id());
        assertThat(g.path("topSolver").path("games").asInt()).isEqualTo(2);
    }

    @Test
    void solvingTheSamePuzzleAgainCountsOnce() {
        played(alice, bob, "WHITE_WIN", at(last, 3, 3, 18, 0));
        puzzle(alice, true, at(last, 2, 1, 12, 0), 1520);
        puzzle(alice, true, at(last, 2, 2, 12, 0), 1530);
        puzzle(bob, true, at(last, 5, 5, 12, 0), 1515);
        for (int i = 0; i < 4; i++) {
            retry(bob, true, at(last, 5, 6 + i, 12, 0));
        }

        JsonNode b = get(alice, "/api/year/" + last + "/players/" + bob.username()).path("puzzles");
        assertThat(b.path("attempted").asInt()).as("one puzzle, however many tries").isEqualTo(1);
        assertThat(b.path("solved").asInt()).isEqualTo(1);
        JsonNode g = get(alice, "/api/year/" + last);
        assertThat(g.path("puzzlesSolved").asInt()).isEqualTo(3);
        assertThat(g.path("topSolver").path("player").path("id").asLong()).isEqualTo(alice.id());
        assertThat(g.path("topSolver").path("games").asInt()).isEqualTo(2);
    }

    @Test
    void aDisabledPlayerIsNotTheTopSolver() {
        played(alice, bob, "WHITE_WIN", at(last, 3, 3, 18, 0));
        puzzle(carol, true, at(last, 2, 1, 12, 0), 1520);
        puzzle(carol, true, at(last, 2, 2, 12, 0), 1530);
        puzzle(bob, true, at(last, 5, 5, 12, 0), 1515);
        jdbc.update("update users set enabled = false where id = ?", carol.id());

        assertThat(get(alice, "/api/year/" + last).path("topSolver").path("player").path("id").asLong()).isEqualTo(bob.id());
    }

    @Test
    void theGroupsMostPlayedOpening() {
        story();
        JsonNode y = get(dave, "/api/year/" + last);
        assertThat(y.path("topOpening").path("name").asString()).isEqualTo("Italian Game");
        assertThat(y.path("topOpening").path("games").asInt()).isEqualTo(2);
    }
}
