package no.trafonsjakk.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import no.trafonsjakk.support.ApiSession.Response;
import no.trafonsjakk.puzzle.PuzzleImporter;
import no.trafonsjakk.support.IntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import tools.jackson.databind.JsonNode;

/** Puzzle trainer, daily puzzle, puzzle rating, stats and leaderboard (Puzzle Rush: {@link PuzzleRushApiTest}). */
class PuzzleApiTest extends IntegrationTest {

    Player admin;
    Player alice;
    Player bob;
    Player carol;

    @BeforeEach
    void players() {
        admin = registerAdmin();
        alice = registerMember(admin, "alice");
        bob = registerMember(admin, "bob");
        carol = registerMember(admin, "carol");
    }

    // ---- helpers ----------------------------------------------------------------------------------------

    static JsonNode next(Player p) {
        Response r = p.api().get("/api/puzzles/next");
        assertThat(r.status()).as("next: %s", r).isEqualTo(200);
        return r.json();
    }

    static JsonNode next(Player p, String theme) {
        Response r = p.api().get("/api/puzzles/next?theme=" + theme);
        assertThat(r.status()).as("next %s: %s", theme, r).isEqualTo(200);
        return r.json();
    }

    static Response tryAttempt(Player p, String puzzleId, Object solved, Object seconds) {
        Map<String, Object> body = new HashMap<>();
        body.put("solved", solved);
        body.put("seconds", seconds);
        return p.api().post("/api/puzzles/" + puzzleId + "/attempt", body);
    }

    static JsonNode attempt(Player p, String puzzleId, boolean solved) {
        Response r = tryAttempt(p, puzzleId, solved, 20);
        assertThat(r.status()).as("attempt: %s", r).isEqualTo(200);
        return r.json();
    }

    /** Takes the next puzzle and solves (or fails) it. */
    static JsonNode play(Player p, boolean solved) {
        return attempt(p, next(p).path("id").asString(), solved);
    }

    static JsonNode me(Player p) {
        Response r = p.api().get("/api/puzzles/me");
        assertThat(r.status()).as("me: %s", r).isEqualTo(200);
        return r.json();
    }

    static JsonNode daily(Player p) {
        Response r = p.api().get("/api/puzzles/daily");
        assertThat(r.status()).as("daily: %s", r).isEqualTo(200);
        return r.json();
    }

    static JsonNode leaderboard(Player p) {
        Response r = p.api().get("/api/puzzles/leaderboard");
        assertThat(r.status()).as("leaderboard: %s", r).isEqualTo(200);
        return r.json();
    }

    static Set<String> fields(JsonNode n) {
        return new HashSet<>(n.propertyNames());
    }

    static List<String> strings(JsonNode array) {
        return array.valueStream().map(JsonNode::asString).toList();
    }

    void setPuzzleRating(Player p, double rating) {
        jdbc.update("insert into puzzle_ratings (user_id, rating) values (?, ?) "
                + "on conflict (user_id) do update set rating = excluded.rating", p.id(), rating);
    }

    /** Marks every puzzle matching {@code where} as already tried by {@code p} (unrated, straight in the database). */
    int markTried(Player p, String where, Object... args) {
        List<Object> params = new ArrayList<>();
        params.add(p.id());
        params.addAll(List.of(args));
        return jdbc.update("insert into puzzle_attempts (user_id, puzzle_id, solved, rated, seconds, rating_before, "
                + "rating_after, source) select ?, id, false, false, 10, 1500, 1500, 'TRAINER' from puzzles where " + where,
                params.toArray());
    }

    int puzzleRating(String id) {
        return jdbc.queryForObject("select rating from puzzles where id = ?", Integer.class, id);
    }

    // ---- the bundled puzzles ------------------------------------------------------------------------------

    @Test
    void theBundledPuzzlesAreImported() {
        assertThat(jdbc.queryForObject("select count(*) from puzzles", Integer.class)).isEqualTo(19_398);
        Map<String, Object> row = jdbc.queryForMap("select fen, moves, rating, rating_deviation, popularity, plays, "
                + "array_to_string(themes, ' ') as themes, game_url, cardinality(opening_tags) as tags from puzzles where id = '00SgB'");
        assertThat(row.get("fen")).isEqualTo("b3rrk1/qn2R3/1p3ppp/1P1p4/1Q1PnB2/P3P3/4BPPP/5RK1 b - - 0 28");
        assertThat(row.get("moves")).isEqualTo("e8e7 b4e7 f8f7 e7e8 g8g7 f4h6");
        assertThat(row.get("rating")).isEqualTo(1184);
        assertThat(row.get("rating_deviation")).isEqualTo(76);
        assertThat(row.get("popularity")).isEqualTo(94);
        assertThat(row.get("plays")).isEqualTo(1558);
        assertThat(row.get("themes")).isEqualTo("advantage exposedKing kingsideAttack long middlegame");
        assertThat(row.get("game_url")).isEqualTo("https://lichess.org/twcqryGo/black#56");
        assertThat(row.get("tags")).isEqualTo(0);
    }

    @Test
    void aStartupAddsPuzzlesTheTableIsMissing(@Autowired PuzzleImporter importer) {
        // A newer bundle with more puzzles than the database: the new ones are added, the rest kept
        jdbc.update("delete from puzzles where id in (select id from puzzles order by id desc limit 5)");
        assertThat(importer.importMissing()).isEqualTo(19_398);
        assertThat(jdbc.queryForObject("select count(*) from puzzles", Integer.class)).isEqualTo(19_398);
        assertThat(importer.importMissing()).as("nothing to do").isZero();
    }

    @Test
    void themesAreCountedMostCommonFirst() {
        Response r = alice.api().get("/api/puzzles/themes");
        assertThat(r.status()).isEqualTo(200);
        JsonNode themes = r.json();
        assertThat(themes.size()).isEqualTo(73);
        assertThat(fields(themes.get(0))).containsExactlyInAnyOrder("theme", "count");
        for (int i = 1; i < themes.size(); i++) {
            assertThat(themes.get(i).path("count").asInt()).isLessThanOrEqualTo(themes.get(i - 1).path("count").asInt());
        }
        int mateIn2 = jdbc.queryForObject("select count(*) from puzzles where 'mateIn2' = any(themes)", Integer.class);
        assertThat(themes.valueStream().filter(t -> t.path("theme").asString().equals("mateIn2")).findFirst().orElseThrow()
                .path("count").asInt()).isEqualTo(mateIn2);
    }

    // ---- next ---------------------------------------------------------------------------------------------

    @Test
    void nextGivesAPuzzleNearYourRating() {
        JsonNode p = next(alice);
        assertThat(fields(p)).containsExactlyInAnyOrder("id", "fen", "moves", "rating", "themes", "gameUrl", "openingTags");
        assertThat(p.path("rating").asInt()).isBetween(1400, 1600);
        assertThat(p.path("moves").isArray()).isTrue();
        assertThat(p.path("moves").size()).isGreaterThanOrEqualTo(2);
        assertThat(p.path("themes").isArray()).isTrue();
        assertThat(p.path("openingTags").isArray()).isTrue();
        assertThat(p.path("gameUrl").asString()).startsWith("https://lichess.org/");
        Map<String, Object> row = jdbc.queryForMap("select fen, moves from puzzles where id = ?", p.path("id").asString());
        assertThat(p.path("fen").asString()).isEqualTo(row.get("fen"));
        assertThat(String.join(" ", strings(p.path("moves")))).isEqualTo(row.get("moves"));

        setPuzzleRating(bob, 900);
        for (int i = 0; i < 5; i++) {
            assertThat(next(bob).path("rating").asInt()).isBetween(800, 1000);
        }
    }

    @Test
    void nextIsRandomAmongThePuzzlesNearYou() {
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < 6; i++) {
            String id = next(alice).path("id").asString();
            seen.add(id);
            attempt(alice, id, i % 2 == 0);
        }
        assertThat(seen).hasSizeGreaterThan(1);
    }

    @Test
    void yourPuzzlesAreInYourDataAndGoWithYourAccount() {
        String id = next(alice).path("id").asString();
        attempt(alice, id, true);
        alice.api().post("/api/puzzles/rush", Map.of("mode", "SURVIVAL"));
        play(bob, true);
        JsonNode export = alice.api().get("/api/users/me/export").json();
        assertThat(export.path("puzzleAttempts")).hasSize(1);
        assertThat(export.path("puzzleAttempts").get(0).path("puzzleId").asString()).isEqualTo(id);
        assertThat(export.path("puzzleRating")).hasSize(1);
        assertThat(export.path("puzzleRushRuns")).hasSize(1);

        assertThat(alice.api().post("/api/users/me/delete", Map.of("password", PASSWORD)).status()).isEqualTo(204);
        for (String table : List.of("puzzle_attempts", "puzzle_ratings", "puzzle_rush_runs")) {
            assertThat(jdbc.queryForObject("select count(*) from " + table + " where user_id = ?", Integer.class, alice.id()))
                    .as(table).isZero();
        }
        JsonNode board = leaderboard(bob).path("ratings");
        assertThat(board).hasSize(1);
        assertThat(board.get(0).path("player").path("username").asString()).isEqualTo(bob.username());
    }

    String otherTheme(List<String> themes) {
        return List.of("fork", "pin", "mateIn1", "skewer", "endgame").stream().filter(t -> !themes.contains(t)).findFirst().orElseThrow();
    }

    @Test
    void switchingThemeAwayFromAPuzzleYouHaveLookedAtCountsAsAMiss() {
        // Otherwise switching back and forth would skip every hard puzzle for free
        JsonNode looked = next(alice);
        String id = looked.path("id").asString();
        jdbc.update("update puzzle_ratings set current_served_at = now() - interval '1 minute' where user_id = ?", alice.id());
        int before = me(alice).path("rating").path("rating").asInt();

        JsonNode themed = next(alice, otherTheme(strings(looked.path("themes"))));
        assertThat(themed.path("id").asString()).isNotEqualTo(id);
        JsonNode stats = me(alice).path("rating");
        assertThat(stats.path("attempts").asInt()).isEqualTo(1);
        assertThat(stats.path("solved").asInt()).isZero();
        assertThat(stats.path("rating").asInt()).isLessThan(before);
        assertThat(jdbc.queryForObject("select rated and not solved from puzzle_attempts where user_id = ? and puzzle_id = ?",
                Boolean.class, alice.id(), id)).isTrue();
    }

    @Test
    void theTrainerDoesntGiveAwayTodaysDailyPuzzle() {
        String daily = daily(alice).path("puzzle").path("id").asString();
        String left = jdbc.queryForObject("select id from puzzles where id <> ? order by id limit 1", String.class, daily);
        markTried(alice, "id <> ? and id <> ?", daily, left);
        assertThat(next(alice).path("id").asString()).isEqualTo(left);
        attempt(alice, left, true);
        assertThat(alice.api().get("/api/puzzles/next").code()).isEqualTo("puzzle.none_left");
    }

    @Test
    void theDailyPuzzleIsOnlyRatedAndListedForAFirstTry() {
        String id = daily(alice).path("puzzle").path("id").asString();
        // Bob saw it before (yesterday, in the trainer): today's try is practice, and not a solve to show off
        jdbc.update("insert into puzzle_attempts (user_id, puzzle_id, solved, rated, seconds, rating_before, rating_after, source, attempted_at) "
                + "values (?, ?, false, true, 20, 1500, 1450, 'TRAINER', now() - interval '2 days')", bob.id(), id);
        assertThat(daily(bob).path("rated").asBoolean()).isFalse();
        assertThat(tryAttempt(bob, id, true, 3).status()).isEqualTo(200);
        assertThat(tryAttempt(alice, id, true, 9).status()).isEqualTo(200);
        JsonNode d = daily(carol);
        assertThat(d.path("solvedBy").valueStream().map(x -> x.path("player").path("id").asLong()).toList()).containsExactly(alice.id());
        assertThat(daily(alice).path("rated").asBoolean()).as("tried now").isFalse();
        assertThat(daily(bob).path("mine").path("solved").asBoolean()).isTrue();
    }

    @Test
    void aPuzzleYouHaventPlayedComesBackUntilYouDo() {
        // Reloading the page mustn't be a way to skip a puzzle that looks hard
        String first = next(alice).path("id").asString();
        assertThat(next(alice).path("id").asString()).isEqualTo(first);
        assertThat(next(alice).path("id").asString()).isEqualTo(first);
        // Someone else's next is their own
        next(bob);
        assertThat(next(alice).path("id").asString()).isEqualTo(first);

        attempt(alice, first, false);
        String second = next(alice).path("id").asString();
        assertThat(second).isNotEqualTo(first);

        // Asking for a theme it has: the same puzzle
        List<String> themes = strings(next(alice).path("themes"));
        assertThat(next(alice, themes.getFirst()).path("id").asString()).isEqualTo(second);
        // Asking for another theme straight away: a new puzzle, at no cost
        String other = otherTheme(themes);
        int rating = me(alice).path("rating").path("rating").asInt();
        JsonNode themed = next(alice, other);
        assertThat(strings(themed.path("themes"))).contains(other);
        assertThat(me(alice).path("rating").path("rating").asInt()).isEqualTo(rating);
        assertThat(next(alice).path("id").asString()).as("it fits any theme").isEqualTo(themed.path("id").asString());
    }

    @Test
    void nextSkipsPuzzlesYouHaveTriedAndWidensTheSearch() {
        String left = jdbc.queryForObject("select id from puzzles where rating between 1400 and 1600 order by id limit 1", String.class);
        markTried(alice, "rating between 1400 and 1600 and id <> ?", left);
        assertThat(next(alice).path("id").asString()).isEqualTo(left);
        attempt(alice, left, true);

        // Nothing untried within ±100 any more: the search widens
        JsonNode further = next(alice);
        int rating = jdbc.queryForObject("select rating from puzzle_ratings where user_id = ?", Double.class, alice.id()).intValue();
        assertThat(further.path("rating").asInt()).satisfiesAnyOf(r -> assertThat(r).isLessThan(1400), r -> assertThat(r).isGreaterThan(1600));
        assertThat(Math.abs(further.path("rating").asInt() - rating)).isLessThan(400);
        // Someone else still gets the ones Alice has seen
        assertThat(next(bob).path("rating").asInt()).isBetween(1400, 1600);
    }

    @Test
    void nextByTheme() {
        for (int i = 0; i < 3; i++) {
            assertThat(strings(next(alice, "mateIn2").path("themes"))).contains("mateIn2");
        }
        Response unknown = alice.api().get("/api/puzzles/next?theme=noSuchTheme");
        assertThat(unknown.status()).isEqualTo(400);
        assertThat(unknown.code()).isEqualTo("puzzle.unknown_theme");

        // Only two puzzles have this theme, far from anyone's rating: both come, then nothing is left
        Set<String> ids = new HashSet<>();
        for (int i = 0; i < 2; i++) {
            JsonNode p = next(alice, "underPromotion");
            assertThat(strings(p.path("themes"))).contains("underPromotion");
            ids.add(p.path("id").asString());
            attempt(alice, p.path("id").asString(), false);
        }
        assertThat(ids).hasSize(2);
        Response none = alice.api().get("/api/puzzles/next?theme=underPromotion");
        assertThat(none.status()).isEqualTo(404);
        assertThat(none.code()).isEqualTo("puzzle.none_left");
        assertThat(next(bob, "underPromotion").path("id").asString()).isIn(ids);
    }

    @Test
    void nextWhenEverythingHasBeenTried() {
        markTried(alice, "true");
        Response none = alice.api().get("/api/puzzles/next");
        assertThat(none.status()).isEqualTo(404);
        assertThat(none.code()).isEqualTo("puzzle.none_left");
    }

    // ---- attempts and the puzzle rating -------------------------------------------------------------------

    @Test
    void solvingRaisesYourRatingAndFailingLowersIt() {
        JsonNode won = play(alice, true);
        assertThat(fields(won)).containsExactlyInAnyOrder("rated", "solved", "before", "after", "rating");
        assertThat(won.path("rated").asBoolean()).isTrue();
        assertThat(won.path("solved").asBoolean()).isTrue();
        assertThat(won.path("before").asInt()).isEqualTo(1500);
        assertThat(won.path("after").asInt()).isGreaterThan(1500);
        JsonNode rating = won.path("rating");
        assertThat(fields(rating)).containsExactlyInAnyOrder("rating", "rd", "provisional", "attempts", "solved", "streak", "bestStreak");
        assertThat(rating.path("rating").asInt()).isEqualTo(won.path("after").asInt());
        assertThat(rating.path("rd").asInt()).isLessThan(350);
        assertThat(rating.path("provisional").asBoolean()).isTrue();
        assertThat(rating.path("attempts").asInt()).isEqualTo(1);
        assertThat(rating.path("solved").asInt()).isEqualTo(1);
        assertThat(rating.path("streak").asInt()).isEqualTo(1);

        JsonNode lost = play(bob, false);
        assertThat(lost.path("rated").asBoolean()).isTrue();
        assertThat(lost.path("solved").asBoolean()).isFalse();
        assertThat(lost.path("after").asInt()).isLessThan(1500);
        assertThat(lost.path("rating").path("attempts").asInt()).isEqualTo(1);
        assertThat(lost.path("rating").path("solved").asInt()).isEqualTo(0);
        assertThat(lost.path("rating").path("streak").asInt()).isEqualTo(0);
    }

    @Test
    void solvingAHarderPuzzleIsWorthMore() {
        String easy = jdbc.queryForObject("select id from puzzles where rating < 900 order by id limit 1", String.class);
        String hard = jdbc.queryForObject("select id from puzzles where rating > 2200 order by id limit 1", String.class);
        int easyGain = attempt(alice, easy, true).path("after").asInt() - 1500;
        int hardGain = attempt(bob, hard, true).path("after").asInt() - 1500;
        assertThat(hardGain).isGreaterThan(easyGain);
    }

    @Test
    void theRatingSettlesWithPractice() {
        JsonNode last = null;
        for (int i = 0; i < 25; i++) {
            last = play(alice, i % 2 == 0);
        }
        assertThat(last.path("rating").path("attempts").asInt()).isEqualTo(25);
        assertThat(last.path("rating").path("provisional").asBoolean()).isFalse();
        assertThat(last.path("rating").path("rd").asInt()).isLessThanOrEqualTo(110);
    }

    @Test
    void onlyTheFirstTryAtAPuzzleIsRated() {
        String id = next(alice).path("id").asString();
        JsonNode first = attempt(alice, id, false);
        assertThat(first.path("rated").asBoolean()).isTrue();

        JsonNode again = attempt(alice, id, true);
        assertThat(again.path("rated").asBoolean()).isFalse();
        assertThat(again.path("solved").asBoolean()).isTrue();
        assertThat(again.path("before").asInt()).isEqualTo(first.path("after").asInt());
        assertThat(again.path("after").asInt()).isEqualTo(first.path("after").asInt());
        assertThat(again.path("rating").path("attempts").asInt()).isEqualTo(1);
        assertThat(again.path("rating").path("solved").asInt()).isEqualTo(0);

        assertThat(jdbc.queryForObject("select count(*) from puzzle_attempts where user_id = ? and puzzle_id = ?",
                Integer.class, alice.id(), id)).isEqualTo(2);
        assertThat(jdbc.queryForObject("select count(*) from puzzle_attempts where user_id = ? and puzzle_id = ? and rated",
                Integer.class, alice.id(), id)).isEqualTo(1);
        // Bob's first try at the same puzzle is his, and rated
        assertThat(attempt(bob, id, true).path("rated").asBoolean()).isTrue();
    }

    @Test
    void streaksCountRatedSolvesInARow() {
        String firstId = next(alice).path("id").asString();
        attempt(alice, firstId, true);
        play(alice, true);
        JsonNode third = play(alice, true);
        assertThat(third.path("rating").path("streak").asInt()).isEqualTo(3);
        assertThat(third.path("rating").path("bestStreak").asInt()).isEqualTo(3);

        // A retry doesn't count either way
        assertThat(attempt(alice, firstId, false).path("rating").path("streak").asInt()).isEqualTo(3);

        JsonNode miss = play(alice, false);
        assertThat(miss.path("rating").path("streak").asInt()).isEqualTo(0);
        assertThat(miss.path("rating").path("bestStreak").asInt()).isEqualTo(3);
        JsonNode again = play(alice, true);
        assertThat(again.path("rating").path("streak").asInt()).isEqualTo(1);
        assertThat(again.path("rating").path("bestStreak").asInt()).isEqualTo(3);
    }

    @Test
    void attemptsAreChecked() {
        String id = next(alice).path("id").asString();
        Response unknown = tryAttempt(alice, "zzzzz", true, 10);
        assertThat(unknown.status()).isEqualTo(404);
        assertThat(unknown.code()).isEqualTo("puzzle.not_found");
        assertThat(tryAttempt(alice, id, true, -1).status()).isEqualTo(400);
        assertThat(tryAttempt(alice, id, null, 10).status()).isEqualTo(400);
        assertThat(tryAttempt(alice, id, true, null).status()).isEqualTo(400);
        assertThat(jdbc.queryForObject("select count(*) from puzzle_attempts", Integer.class)).isZero();

        // Fractions of a second are fine; the boundaries too
        assertThat(tryAttempt(alice, id, true, 12.6).status()).isEqualTo(200);
        assertThat(tryAttempt(alice, id, true, 0).status()).isEqualTo(200);
        assertThat(tryAttempt(alice, id, true, 3600).status()).isEqualTo(200);
        // A puzzle left open for hours still counts (as an hour), rather than being refused and coming back
        assertThat(tryAttempt(alice, id, false, 20_000).status()).isEqualTo(200);
        assertThat(jdbc.queryForList("select seconds from puzzle_attempts where user_id = ? order by id", Integer.class, alice.id()))
                .containsExactly(13, 0, 3600, 3600);
    }

    // ---- stats --------------------------------------------------------------------------------------------

    @Test
    void statsBeforeAnyPuzzle() {
        JsonNode me = me(alice);
        assertThat(fields(me)).containsExactlyInAnyOrder("rating", "history", "themes", "rushBests");
        assertThat(me.path("rating").path("rating").asInt()).isEqualTo(1500);
        assertThat(me.path("rating").path("rd").asInt()).isEqualTo(350);
        assertThat(me.path("rating").path("provisional").asBoolean()).isTrue();
        assertThat(me.path("rating").path("attempts").asInt()).isZero();
        assertThat(me.path("history").isEmpty()).isTrue();
        assertThat(me.path("themes").isEmpty()).isTrue();
        assertThat(me.path("rushBests").isEmpty()).isTrue();
    }

    @Test
    void statsShowHistoryAndThemesFromRatedAttempts() {
        List<Integer> afters = new ArrayList<>();
        List<String> ids = new ArrayList<>();
        for (int i = 0; i < 4; i++) {
            String id = next(alice, "mateIn2").path("id").asString();
            ids.add(id);
            afters.add(attempt(alice, id, i != 1).path("after").asInt());
        }
        attempt(alice, ids.get(1), true); // a retry: not in the history or the themes

        JsonNode me = me(alice);
        assertThat(me.path("rating").path("attempts").asInt()).isEqualTo(4);
        assertThat(me.path("rating").path("solved").asInt()).isEqualTo(3);
        JsonNode history = me.path("history");
        assertThat(history.valueStream().map(h -> h.path("rating").asInt()).toList()).isEqualTo(afters);
        assertThat(fields(history.get(0))).containsExactlyInAnyOrder("at", "rating");
        assertThat(history.get(0).path("at").asString()).isNotBlank();

        JsonNode themes = me.path("themes");
        // Every mateIn2 puzzle is also a "mate": both have the most attempts
        assertThat(themes.get(0).path("attempts").asInt()).isEqualTo(4);
        JsonNode mateIn2 = themes.valueStream().filter(t -> t.path("theme").asString().equals("mateIn2")).findFirst().orElseThrow();
        assertThat(fields(mateIn2)).containsExactlyInAnyOrder("theme", "attempts", "solved");
        assertThat(mateIn2.path("attempts").asInt()).isEqualTo(4);
        assertThat(mateIn2.path("solved").asInt()).isEqualTo(3);
        for (int i = 1; i < themes.size(); i++) {
            assertThat(themes.get(i).path("attempts").asInt()).isLessThanOrEqualTo(themes.get(i - 1).path("attempts").asInt());
        }
        assertThat(themes.size()).isLessThanOrEqualTo(20);
    }

    @Test
    void historyKeepsTheLastHundredRatedAttempts() {
        jdbc.update("insert into puzzle_attempts (user_id, puzzle_id, solved, rated, seconds, rating_before, rating_after, source, attempted_at) "
                + "select ?, id, true, true, 10, 1500, 1000 + row_number() over (order by id), 'TRAINER', "
                + "now() - interval '1 day' + make_interval(secs => row_number() over (order by id)) "
                + "from (select id from puzzles order by id limit 150) p", alice.id());
        JsonNode history = me(alice).path("history");
        assertThat(history.size()).isEqualTo(100);
        assertThat(history.get(0).path("rating").asInt()).isEqualTo(1051);
        assertThat(history.get(99).path("rating").asInt()).isEqualTo(1150);
    }

    // ---- the daily puzzle ---------------------------------------------------------------------------------

    @Test
    void theDailyPuzzleIsTheSameForEveryoneAllDay() {
        JsonNode a = daily(alice);
        assertThat(fields(a)).containsExactlyInAnyOrder("date", "puzzle", "solvedBy", "mine", "rated");
        assertThat(a.path("rated").asBoolean()).isTrue();
        assertThat(a.path("date").asString()).isEqualTo(LocalDate.now(ZoneId.of("Europe/Oslo")).toString());
        String id = a.path("puzzle").path("id").asString();
        assertThat(daily(alice).path("puzzle").path("id").asString()).isEqualTo(id);
        assertThat(daily(bob).path("puzzle").path("id").asString()).isEqualTo(id);
        assertThat(a.path("mine").isNull()).isTrue();
        assertThat(a.path("solvedBy").isEmpty()).isTrue();

        Map<String, Object> row = jdbc.queryForMap("select rating, popularity from puzzles where id = ?", id);
        assertThat((Integer) row.get("popularity")).isGreaterThanOrEqualTo(90);
        assertThat((Integer) row.get("rating")).isBetween(1300, 2000);
    }

    @Test
    void theDailyPuzzleShowsWhoSolvedItFirst() {
        String id = daily(alice).path("puzzle").path("id").asString();
        assertThat(tryAttempt(alice, id, true, 42).status()).isEqualTo(200);
        assertThat(tryAttempt(bob, id, false, 30).status()).isEqualTo(200);
        assertThat(tryAttempt(bob, id, true, 50).status()).isEqualTo(200); // a second try: too late
        assertThat(tryAttempt(carol, id, true, 7).status()).isEqualTo(200);
        assertThat(tryAttempt(alice, id, false, 5).status()).isEqualTo(200);

        JsonNode d = daily(bob);
        JsonNode solvedBy = d.path("solvedBy");
        assertThat(solvedBy.valueStream().map(s -> s.path("player").path("id").asLong()).toList())
                .containsExactly(alice.id(), carol.id());
        assertThat(fields(solvedBy.get(0))).containsExactlyInAnyOrder("player", "seconds");
        assertThat(solvedBy.get(0).path("seconds").asInt()).isEqualTo(42);
        assertThat(solvedBy.get(0).path("player").path("username").asString()).isEqualTo(alice.username());
        assertThat(d.path("mine").path("solved").asBoolean()).isFalse();
        assertThat(d.path("mine").path("seconds").asInt()).isEqualTo(30);

        JsonNode mine = daily(alice).path("mine");
        assertThat(fields(mine)).containsExactlyInAnyOrder("solved", "seconds");
        assertThat(mine.path("solved").asBoolean()).isTrue();
        assertThat(mine.path("seconds").asInt()).isEqualTo(42);

        assertThat(jdbc.queryForList("select distinct source from puzzle_attempts", String.class)).containsExactly("DAILY");
        assertThat(jdbc.queryForObject("select count(*) from puzzle_attempts where rated", Integer.class)).isEqualTo(3);
    }

    @Test
    void yesterdaysTriesDontCountForToday() {
        String id = daily(alice).path("puzzle").path("id").asString();
        attempt(alice, id, true);
        jdbc.update("update puzzle_attempts set attempted_at = attempted_at - interval '2 days'");
        JsonNode d = daily(alice);
        assertThat(d.path("solvedBy").isEmpty()).isTrue();
        assertThat(d.path("mine").isNull()).isTrue();
    }

    @Test
    void trainerAttemptsAreMarkedAsTrainer() {
        play(alice, true);
        assertThat(jdbc.queryForList("select source from puzzle_attempts", String.class)).containsExactly("TRAINER");
    }

    // ---- leaderboard --------------------------------------------------------------------------------------

    @Test
    void theLeaderboardRanksPlayersWithRatedAttempts() {
        play(alice, true);
        play(alice, true);
        play(bob, false);
        Player dave = registerMember(admin, "dave");
        play(dave, true);
        jdbc.update("update users set enabled = false where id = ?", dave.id());

        JsonNode board = leaderboard(carol);
        assertThat(fields(board)).containsExactlyInAnyOrder("ratings", "rush");
        JsonNode ratings = board.path("ratings");
        assertThat(ratings.valueStream().map(r -> r.path("player").path("id").asLong()).toList())
                .containsExactly(alice.id(), bob.id());
        JsonNode top = ratings.get(0);
        assertThat(fields(top)).containsExactlyInAnyOrder("player", "rating", "rd", "provisional", "attempts", "solved");
        assertThat(top.path("player").path("username").asString()).isEqualTo(alice.username());
        assertThat(top.path("rating").asInt()).isGreaterThan(1500);
        assertThat(top.path("attempts").asInt()).isEqualTo(2);
        assertThat(top.path("solved").asInt()).isEqualTo(2);
        assertThat(top.path("provisional").asBoolean()).isTrue();
        assertThat(ratings.get(1).path("rating").asInt()).isLessThan(1500);

        JsonNode rush = board.path("rush");
        assertThat(rush.valueStream().map(m -> m.path("mode").asString()).toList())
                .containsExactly("THREE_MINUTES", "FIVE_MINUTES", "SURVIVAL");
        assertThat(rush.valueStream().allMatch(m -> m.path("entries").isEmpty())).isTrue();
    }

    // ---- login required -----------------------------------------------------------------------------------

    @Test
    void everyPuzzleEndpointNeedsALogin() {
        String id = next(alice).path("id").asString();
        long run = alice.api().post("/api/puzzles/rush", Map.of("mode", "SURVIVAL")).json().path("id").asLong();
        var anonymous = session();
        assertThat(anonymous.get("/api/puzzles/next").status()).isEqualTo(401);
        assertThat(anonymous.get("/api/puzzles/next?theme=fork").status()).isEqualTo(401);
        assertThat(anonymous.post("/api/puzzles/" + id + "/attempt", Map.of("solved", true, "seconds", 5)).status()).isEqualTo(401);
        assertThat(anonymous.get("/api/puzzles/me").status()).isEqualTo(401);
        assertThat(anonymous.get("/api/puzzles/themes").status()).isEqualTo(401);
        assertThat(anonymous.get("/api/puzzles/daily").status()).isEqualTo(401);
        assertThat(anonymous.get("/api/puzzles/leaderboard").status()).isEqualTo(401);
        assertThat(anonymous.post("/api/puzzles/rush", Map.of("mode", "SURVIVAL")).status()).isEqualTo(401);
        assertThat(anonymous.post("/api/puzzles/rush/" + run + "/finish", Map.of("solved", List.of(), "failed", List.of())).status())
                .isEqualTo(401);
        assertThat(jdbc.queryForObject("select count(*) from puzzle_attempts", Integer.class)).isZero();
        assertThat(jdbc.queryForObject("select count(*) from puzzle_rush_runs where finished_at is not null", Integer.class)).isZero();
    }
}
