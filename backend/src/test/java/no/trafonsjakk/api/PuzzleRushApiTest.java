package no.trafonsjakk.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import no.trafonsjakk.support.ApiSession.Response;
import no.trafonsjakk.support.IntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

/** Puzzle Rush: as many puzzles as you can, easy to hard, against the clock or until three misses. */
class PuzzleRushApiTest extends IntegrationTest {

    Player admin;
    Player alice;
    Player bob;

    @BeforeEach
    void players() {
        admin = registerAdmin();
        alice = registerMember(admin, "alice");
        bob = registerMember(admin, "bob");
    }

    // ---- helpers ----------------------------------------------------------------------------------------

    static JsonNode start(Player p, String mode) {
        Response r = p.api().post("/api/puzzles/rush", Map.of("mode", mode));
        assertThat(r.status()).as("start %s: %s", mode, r).isEqualTo(200);
        return r.json();
    }

    static List<String> ids(JsonNode run) {
        return run.path("puzzles").valueStream().map(p -> p.path("id").asString()).toList();
    }

    /** Hands in the answers in play order. */
    static Response tryFinish(Player p, long runId, List<Map<String, Object>> results) {
        return p.api().post("/api/puzzles/rush/" + runId + "/finish", Map.of("results", results));
    }

    static Map<String, Object> answer(String id, boolean solved) {
        return Map.of("id", id, "solved", solved);
    }

    /** The puzzles in {@code solved} solved, then those in {@code failed} missed. */
    static Response tryFinish(Player p, long runId, List<String> solved, List<String> failed) {
        List<Map<String, Object>> results = new ArrayList<>();
        solved.forEach(id -> results.add(answer(id, true)));
        failed.forEach(id -> results.add(answer(id, false)));
        return tryFinish(p, runId, results);
    }

    /** Solves the first {@code solved} puzzles of the run and misses the next {@code failed}. */
    static JsonNode finish(Player p, JsonNode run, int solved, int failed) {
        List<String> ids = ids(run);
        Response r = tryFinish(p, run.path("id").asLong(), ids.subList(0, solved), ids.subList(solved, solved + failed));
        assertThat(r.status()).as("finish: %s", r).isEqualTo(200);
        return r.json();
    }

    static void assertError(Response r, int status, String code) {
        assertThat(r.status()).as("%s", r).isEqualTo(status);
        assertThat(r.code()).isEqualTo(code);
    }

    /** As if the run had started {@code seconds} earlier. */
    void startedAgo(JsonNode run, long seconds) {
        jdbc.update("update puzzle_rush_runs set started_at = now() - make_interval(secs => ?) where id = ?",
                (double) seconds, run.path("id").asLong());
    }

    // ---- starting -----------------------------------------------------------------------------------------

    @Test
    void aRunIsALadderOfShortPuzzlesFromEasyToHard() {
        JsonNode run = start(alice, "THREE_MINUTES");
        Set<String> fields = new HashSet<>(run.propertyNames());
        assertThat(fields).containsExactlyInAnyOrder("id", "mode", "seconds", "lives", "puzzles", "startedAt");
        assertThat(run.path("mode").asString()).isEqualTo("THREE_MINUTES");
        assertThat(run.path("seconds").asInt()).isEqualTo(180);
        assertThat(run.path("lives").asInt()).isEqualTo(3);
        assertThat(run.path("startedAt").asString()).isNotBlank();

        JsonNode puzzles = run.path("puzzles");
        assertThat(puzzles.size()).isBetween(90, 110);
        assertThat(new HashSet<>(ids(run))).hasSize(puzzles.size());
        assertThat(new HashSet<>(puzzles.get(0).propertyNames()))
                .containsExactlyInAnyOrder("id", "fen", "moves", "rating", "themes", "gameUrl", "openingTags");

        List<Integer> ratings = puzzles.valueStream().map(p -> p.path("rating").asInt()).toList();
        assertThat(ratings.getFirst()).isBetween(500, 700);
        assertThat(ratings.get(50)).isBetween(1500, 1700);
        assertThat(ratings.getLast()).isGreaterThan(2300);
        for (int i = 10; i < ratings.size(); i += 10) {
            assertThat(ratings.get(i)).as("rating of puzzle %d", i).isGreaterThan(ratings.get(i - 10));
        }
        long shortOnes = puzzles.valueStream().filter(p -> p.path("moves").size() <= 6).count();
        assertThat(shortOnes).isGreaterThanOrEqualTo(puzzles.size() - 5L);

        assertThat(ids(start(alice, "THREE_MINUTES"))).as("a new run, new puzzles").isNotEqualTo(ids(run));
    }

    @Test
    void theModesHaveTheirOwnClock() {
        assertThat(start(alice, "FIVE_MINUTES").path("seconds").asInt()).isEqualTo(300);
        JsonNode survival = start(alice, "SURVIVAL");
        assertThat(survival.has("seconds")).isTrue();
        assertThat(survival.path("seconds").isNull()).isTrue();
        assertThat(survival.path("lives").asInt()).isEqualTo(3);

        assertThat(alice.api().post("/api/puzzles/rush", Map.of("mode", "TEN_MINUTES")).status()).isEqualTo(400);
        assertThat(alice.api().post("/api/puzzles/rush", Map.of()).status()).isEqualTo(400);
    }

    // ---- finishing ----------------------------------------------------------------------------------------

    @Test
    void theScoreIsTheNumberSolvedAndBestsAreRanked() {
        JsonNode first = finish(alice, start(alice, "THREE_MINUTES"), 5, 1);
        assertThat(new HashSet<>(first.propertyNames())).containsExactlyInAnyOrder("score", "best", "newBest", "rank");
        assertThat(first.path("score").asInt()).isEqualTo(5);
        assertThat(first.path("best").asInt()).isEqualTo(5);
        assertThat(first.path("newBest").asBoolean()).isTrue();
        assertThat(first.path("rank").asInt()).isEqualTo(1);

        JsonNode bobs = finish(bob, start(bob, "THREE_MINUTES"), 7, 3);
        assertThat(bobs.path("rank").asInt()).isEqualTo(1);

        JsonNode worse = finish(alice, start(alice, "THREE_MINUTES"), 3, 3);
        assertThat(worse.path("score").asInt()).isEqualTo(3);
        assertThat(worse.path("best").asInt()).isEqualTo(5);
        assertThat(worse.path("newBest").asBoolean()).isFalse();
        assertThat(worse.path("rank").asInt()).isEqualTo(2);

        // Another mode is its own table
        JsonNode survival = finish(alice, start(alice, "SURVIVAL"), 2, 3);
        assertThat(survival.path("rank").asInt()).isEqualTo(1);
        assertThat(survival.path("newBest").asBoolean()).isTrue();

        JsonNode bests = alice.api().get("/api/puzzles/me").json().path("rushBests");
        assertThat(bests.valueStream().map(b -> b.path("mode").asString() + "=" + b.path("score").asInt()).toList())
                .containsExactly("THREE_MINUTES=5", "SURVIVAL=2");
        assertThat(new HashSet<>(bests.get(0).propertyNames())).containsExactlyInAnyOrder("mode", "score", "at");

        JsonNode rush = alice.api().get("/api/puzzles/leaderboard").json().path("rush");
        JsonNode three = rush.get(0);
        assertThat(three.path("mode").asString()).isEqualTo("THREE_MINUTES");
        assertThat(three.path("entries").valueStream().map(e -> e.path("player").path("id").asLong() + "=" + e.path("score").asInt()).toList())
                .containsExactly(bob.id() + "=7", alice.id() + "=5");
        assertThat(new HashSet<>(three.path("entries").get(0).propertyNames())).containsExactlyInAnyOrder("player", "score", "at");
        assertThat(rush.get(1).path("entries").isEmpty()).isTrue();
        assertThat(rush.get(2).path("entries").size()).isEqualTo(1);
    }

    @Test
    void theRushLeaderboardShowsTheTopTen() {
        List<Long> users = bulkUsers(11, "rusher");
        for (int i = 0; i < users.size(); i++) {
            Player p = login(users.get(i));
            finish(p, start(p, "FIVE_MINUTES"), i + 1, 0);
        }
        JsonNode entries = alice.api().get("/api/puzzles/leaderboard").json().path("rush").get(1).path("entries");
        assertThat(entries.size()).isEqualTo(10);
        assertThat(entries.get(0).path("score").asInt()).isEqualTo(11);
        assertThat(entries.get(9).path("score").asInt()).isEqualTo(2);
    }

    @Test
    void aRunIsFinishedOnlyOnce() {
        JsonNode run = start(alice, "FIVE_MINUTES");
        finish(alice, run, 2, 0);
        assertError(tryFinish(alice, run.path("id").asLong(), List.of(), List.of()), 409, "puzzle.rush_finished");
    }

    @Test
    void onlyYourOwnRun() {
        JsonNode run = start(alice, "FIVE_MINUTES");
        assertError(tryFinish(bob, run.path("id").asLong(), ids(run).subList(0, 50), List.of()), 403, "puzzle.rush_not_yours");
        assertError(tryFinish(alice, 987654, List.of(), List.of()), 404, "puzzle.rush_not_found");
        assertThat(finish(alice, run, 1, 0).path("score").asInt()).isEqualTo(1);
    }

    @Test
    void theAnswersMustFitTheRun() {
        JsonNode run = start(alice, "SURVIVAL");
        long id = run.path("id").asLong();
        List<String> ids = ids(run);
        String other = ids(start(bob, "SURVIVAL")).stream().filter(x -> !ids.contains(x)).findFirst().orElseThrow();

        assertError(tryFinish(alice, id, List.of(ids.get(0), other), List.of()), 400, "puzzle.rush_invalid");
        assertError(tryFinish(alice, id, List.of(ids.get(0), ids.get(0)), List.of()), 400, "puzzle.rush_invalid");
        assertError(tryFinish(alice, id, List.of(ids.get(0)), List.of(ids.get(1), ids.get(1))), 400, "puzzle.rush_invalid");
        assertError(tryFinish(alice, id, List.of(ids.get(0), ids.get(1)), List.of(ids.get(1))), 400, "puzzle.rush_invalid");
        assertError(tryFinish(alice, id, List.of(), ids.subList(0, 4)), 400, "puzzle.rush_invalid");
        // In the order they were served, without skipping one
        assertError(tryFinish(alice, id, List.of(ids.get(1), ids.get(0)), List.of()), 400, "puzzle.rush_invalid");
        assertError(tryFinish(alice, id, List.of(ids.get(0), ids.get(2)), List.of()), 400, "puzzle.rush_invalid");
        // Nothing after the third miss: the run was over
        assertError(tryFinish(alice, id, List.of(answer(ids.get(0), false), answer(ids.get(1), false), answer(ids.get(2), false),
                answer(ids.get(3), true))), 400, "puzzle.rush_invalid");
        assertThat(alice.api().post("/api/puzzles/rush/" + id + "/finish", Map.of("results", List.of(Map.of("id", ids.get(0)))))
                .status()).isEqualTo(400);
        assertThat(alice.api().post("/api/puzzles/rush/" + id + "/finish", Map.of("solved", List.of())).status()).isEqualTo(400);

        // None of that finished it
        // Misses in between are fine
        JsonNode result = tryFinish(alice, id, List.of(answer(ids.get(0), true), answer(ids.get(1), false), answer(ids.get(2), true),
                answer(ids.get(3), false), answer(ids.get(4), true), answer(ids.get(5), false))).json();
        assertThat(result.path("score").asInt()).isEqualTo(3);
    }

    @Test
    void timedRunsMustBeFinishedInTime() {
        JsonNode late = start(alice, "THREE_MINUTES");
        startedAgo(late, 180 + 60);
        assertError(tryFinish(alice, late.path("id").asLong(), ids(late).subList(0, 10), List.of()), 409, "puzzle.rush_expired");

        // A few seconds over is the network, not cheating
        JsonNode close = start(alice, "THREE_MINUTES");
        startedAgo(close, 180 + 5);
        assertThat(finish(alice, close, 10, 0).path("score").asInt()).isEqualTo(10);

        JsonNode fiveLate = start(alice, "FIVE_MINUTES");
        startedAgo(fiveLate, 300 + 60);
        assertError(tryFinish(alice, fiveLate.path("id").asLong(), List.of(), List.of()), 409, "puzzle.rush_expired");

        // Survival has no clock
        JsonNode survival = start(alice, "SURVIVAL");
        startedAgo(survival, 3600);
        assertThat(finish(alice, survival, 30, 3).path("score").asInt()).isEqualTo(30);
    }
}
