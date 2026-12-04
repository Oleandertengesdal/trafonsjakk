package no.trafonsjakk.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import no.trafonsjakk.analysis.GameAccuracy;
import no.trafonsjakk.analysis.MoveText;
import no.trafonsjakk.chess.Move;
import no.trafonsjakk.chess.Position;
import no.trafonsjakk.support.ApiSession;
import no.trafonsjakk.support.ApiSession.Response;
import no.trafonsjakk.support.IntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

/** "Improve your game": your own mistakes and blunders from analysed games, as exercises. */
class ImproveApiTest extends IntegrationTest {

    /** 15 half-moves, Alice (White) against Bob. */
    static final String GAME_A = "1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 6. Nxf7 Kxf7 7. Qf3+ Ke6 8. Nc3";
    /** 6 half-moves, Bob (White) against Alice. */
    static final String GAME_B = "1. f3 e5 2. g4 Nc6 3. Nc3 Nf6";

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

    /**
     * An engine analysis of a game: every position even, the engine always suggesting some other legal move than
     * the one played, unless changed.
     */
    static final class Analysis {
        final List<Map<String, Object>> evals = new ArrayList<>();
        final List<String> played = new ArrayList<>();

        Analysis(String moves) {
            Position p = Position.start();
            for (String token : MoveText.tokens(moves)) {
                Move m = p.parseSan(token).orElseThrow();
                played.add(m.uci());
                evals.add(eval(Map.of("cp", 0), otherThan(p, m)));
                p = p.play(m);
            }
            evals.add(eval(Map.of("cp", 0), null));
        }

        static Map<String, Object> eval(Map<String, Object> score, String best) {
            Map<String, Object> e = new HashMap<>();
            e.put("score", score);
            e.put("best", best);
            return e;
        }

        static String otherThan(Position p, Move played) {
            return p.legalMoves().stream().filter(m -> !m.equals(played)).findFirst().map(Move::uci).orElse(null);
        }

        Analysis cp(int position, int cp) {
            evals.get(position).put("score", Map.of("cp", cp));
            return this;
        }

        Analysis mate(int position, int moves, String by) {
            evals.get(position).put("score", Map.of("mate", moves, "by", by));
            return this;
        }

        Analysis noBest(int position) {
            evals.get(position).put("best", null);
            return this;
        }

        Analysis bestIsPlayed(int position) {
            evals.get(position).put("best", played.get(position));
            return this;
        }

        Analysis extend(String moves) {
            Analysis longer = new Analysis(moves);
            for (int i = 0; i < evals.size(); i++) {
                longer.evals.get(i).putAll(evals.get(i));
            }
            return longer;
        }

        Map<String, Object> body() {
            return Map.of("depth", 14, "evals", evals);
        }
    }

    /**
     * Alice's 3 is a mistake, 5 an inaccuracy, 7 the engine's move, 9 a blunder without an engine move, 11 throws a
     * mate away but stays easily won, 13 throws a mate away (a mistake), 15 lets herself be mated (a blunder).
     * Bob blunders on 6, 8, 10 and 12.
     */
    static Analysis analysisA() {
        return new Analysis(GAME_A).cp(3, -300).cp(4, -300).cp(5, -500).cp(6, 100).bestIsPlayed(6).cp(7, -800)
                .cp(8, 800).noBest(8).cp(9, -300).mate(10, 3, "w").cp(11, 600).mate(12, 2, "w").cp(13, 450)
                .cp(14, -1000).mate(15, 5, "b");
    }

    /** Bob blunders on 1; Alice (Black) blunders on 2 and makes a mistake on 4. */
    static Analysis analysisB() {
        return new Analysis(GAME_B).cp(1, -800).cp(2, 100).cp(3, 100).cp(4, 430).cp(5, 430).cp(6, 430);
    }

    private long game(Player white, Player black, String moves, Instant playedAt) {
        Map<String, Object> g = game(white.id(), black.id(), "WHITE_WIN", playedAt);
        if (moves != null) {
            g.put("moves", moves);
        }
        return playConfirmed(white, black, g).path("id").asLong();
    }

    private void analyse(long gameId, Analysis analysis) {
        Response r = alice.api().post("/api/games/" + gameId + "/analysis", analysis.body());
        assertThat(r.status()).as("%s", r).isEqualTo(200);
    }

    private static Instant daysAgo(int days) {
        return Instant.now().minus(days, ChronoUnit.DAYS);
    }

    private static JsonNode overview(Player p) {
        Response r = p.api().get("/api/improve");
        assertThat(r.status()).as("%s", r).isEqualTo(200);
        return r.json();
    }

    private static List<String> keys(JsonNode overview, long a, long b) {
        List<String> out = new ArrayList<>();
        for (JsonNode m : overview.path("mistakes")) {
            long id = m.path("gameId").asLong();
            out.add((id == a ? "A" : id == b ? "B" : String.valueOf(id)) + m.path("ply").asInt());
        }
        return out;
    }

    private static Response attempt(Player p, long gameId, int ply, Boolean solved) {
        Map<String, Object> body = new HashMap<>();
        body.put("solved", solved);
        return p.api().post("/api/improve/" + gameId + "/" + ply + "/attempt", body);
    }

    private static double win(int cp) {
        return GameAccuracy.winPercent(GameAccuracy.Score.cp(cp));
    }

    @Test
    void yourOwnMistakesAndBlundersFromAnalysedGames() {
        long a = game(alice, bob, GAME_A, daysAgo(3));
        long b = game(bob, alice, GAME_B, daysAgo(1));
        analyse(a, analysisA());
        analyse(b, analysisB());

        JsonNode o = overview(alice);
        assertThat(keys(o, a, b)).as("most recent game first, then in move order").containsExactly("B2", "B4", "A3", "A13", "A15");
        assertThat(o.path("analysedGames").asInt()).isEqualTo(2);
        assertThat(o.path("unanalysed")).isEmpty();

        JsonNode b2 = o.path("mistakes").get(0);
        assertThat(b2.path("gameId").asLong()).isEqualTo(b);
        assertThat(b2.path("fen").asString()).isEqualTo("rnbqkbnr/pppppppp/8/8/8/5P2/PPPPP1PP/RNBQKBNR b KQkq - 0 1");
        assertThat(b2.path("lastMove").asString()).isEqualTo("f2f3");
        assertThat(b2.path("colour").asString()).isEqualTo("BLACK");
        assertThat(b2.path("judgement").asString()).isEqualTo("BLUNDER");
        assertThat(b2.path("played").path("uci").asString()).isEqualTo("e7e5");
        assertThat(b2.path("played").path("san").asString()).isEqualTo("e5");
        String best = (String) analysisB().evals.get(1).get("best");
        assertThat(b2.path("best").path("uci").asString()).isEqualTo(best);
        Position before = Position.fromFen(b2.path("fen").asString());
        assertThat(b2.path("best").path("san").asString()).isEqualTo(before.san(before.parseUci(best).orElseThrow()));
        assertThat(b2.path("winBefore").asDouble()).isCloseTo(100 - win(-800), within(1e-9));
        assertThat(b2.path("winAfter").asDouble()).isCloseTo(100 - win(100), within(1e-9));
        assertThat(b2.path("opponent").path("username").asString()).isEqualTo(bob.username());
        assertThat(Instant.parse(b2.path("playedAt").asString())).isCloseTo(daysAgo(1), within(1, ChronoUnit.MINUTES));
        assertThat(b2.path("attempts").asInt()).isZero();
        assertThat(b2.path("solved").asBoolean()).isFalse();

        JsonNode b4 = o.path("mistakes").get(1);
        assertThat(b4.path("judgement").asString()).isEqualTo("MISTAKE");
        assertThat(b4.path("lastMove").asString()).isEqualTo("g2g4");

        JsonNode a3 = o.path("mistakes").get(2);
        assertThat(a3.path("colour").asString()).isEqualTo("WHITE");
        assertThat(a3.path("judgement").asString()).isEqualTo("MISTAKE");
        assertThat(a3.path("played").path("san").asString()).isEqualTo("Nf3");
        assertThat(a3.path("winBefore").asDouble()).isEqualTo(50);
        assertThat(a3.path("winAfter").asDouble()).isCloseTo(win(-300), within(1e-9));
        assertThat(o.path("mistakes").get(3).path("judgement").asString()).as("a mate thrown away").isEqualTo("MISTAKE");
        assertThat(o.path("mistakes").get(3).path("played").path("san").asString()).isEqualTo("Qf3+");
        assertThat(o.path("mistakes").get(4).path("judgement").asString()).as("let herself be mated").isEqualTo("BLUNDER");
        assertThat(o.path("mistakes").get(4).path("winAfter").asDouble()).isZero();
    }

    @Test
    void theOpponentSeesOnlyTheirOwn() {
        long a = game(alice, bob, GAME_A, daysAgo(3));
        long b = game(bob, alice, GAME_B, daysAgo(1));
        analyse(a, analysisA());
        analyse(b, analysisB());

        JsonNode o = overview(bob);
        assertThat(keys(o, a, b)).containsExactly("B1", "A6", "A8", "A10", "A12");
        JsonNode first = o.path("mistakes").get(0);
        assertThat(first.path("colour").asString()).isEqualTo("WHITE");
        assertThat(first.path("lastMove").isNull()).as("nothing before the first move").isTrue();
        assertThat(first.has("lastMove")).isTrue();
        assertThat(first.path("opponent").path("username").asString()).isEqualTo(alice.username());
        assertThat(o.path("mistakes").get(1).path("colour").asString()).isEqualTo("BLACK");

        assertThat(overview(carol).path("mistakes")).isEmpty();
        assertThat(overview(carol).path("analysedGames").asInt()).isZero();
    }

    @Test
    void triesAreCountedAndSolvedOnesGoLast() {
        long a = game(alice, bob, GAME_A, daysAgo(3));
        long b = game(bob, alice, GAME_B, daysAgo(1));
        analyse(a, analysisA());
        analyse(b, analysisB());

        Response first = attempt(alice, b, 4, false);
        assertThat(first.status()).as("%s", first).isEqualTo(200);
        assertThat(first.json().path("gameId").asLong()).isEqualTo(b);
        assertThat(first.json().path("ply").asInt()).isEqualTo(4);
        assertThat(first.json().path("attempts").asInt()).isEqualTo(1);
        assertThat(first.json().path("solved").asBoolean()).isFalse();
        assertThat(first.json().path("opponent").path("username").asString()).isEqualTo(bob.username());
        assertThat(first.json().path("judgement").asString()).isEqualTo("MISTAKE");

        JsonNode second = attempt(alice, b, 4, false).json();
        assertThat(second.path("attempts").asInt()).isEqualTo(2);
        assertThat(second.path("solved").asBoolean()).isFalse();

        JsonNode solved = attempt(alice, b, 2, true).json();
        assertThat(solved.path("attempts").asInt()).isEqualTo(1);
        assertThat(solved.path("solved").asBoolean()).isTrue();
        JsonNode againWrong = attempt(alice, b, 2, false).json();
        assertThat(againWrong.path("attempts").asInt()).isEqualTo(2);
        assertThat(againWrong.path("solved").asBoolean()).as("found it once").isTrue();

        attempt(alice, a, 13, true);
        JsonNode o = overview(alice);
        assertThat(keys(o, a, b)).as("unsolved first").containsExactly("B4", "A3", "A15", "B2", "A13");
        assertThat(o.path("mistakes").get(0).path("attempts").asInt()).isEqualTo(2);
        assertThat(o.path("mistakes").get(3).path("attempts").asInt()).isEqualTo(2);
        assertThat(o.path("mistakes").get(3).path("solved").asBoolean()).isTrue();

        // Alice's tries are hers alone
        attempt(bob, b, 1, true);
        assertThat(overview(alice).path("mistakes").get(0).path("attempts").asInt()).isEqualTo(2);
        assertThat(overview(bob).path("mistakes").get(4).path("solved").asBoolean()).isTrue();
    }

    @Test
    void onlyYourOwnMistakesCanBeTried() {
        long a = game(alice, bob, GAME_A, daysAgo(3));
        long b = game(bob, alice, GAME_B, daysAgo(1));
        long notAnalysed = game(alice, bob, GAME_B, daysAgo(2));
        long others = game(bob, carol, GAME_B, daysAgo(1));
        analyse(a, analysisA());
        analyse(b, analysisB());
        analyse(others, analysisB());

        record Try(long game, int ply, String why) {
        }
        for (Try t : List.of(new Try(a, 6, "the opponent's move"), new Try(b, 1, "the opponent's move"),
                new Try(a, 5, "an inaccuracy"), new Try(a, 7, "the engine's move"), new Try(a, 9, "no engine move"),
                new Try(a, 11, "still easily won"), new Try(a, 1, "a good move"), new Try(a, 0, "before the game"),
                new Try(a, 99, "after the game"), new Try(others, 2, "someone else's game"),
                new Try(notAnalysed, 2, "no analysis"), new Try(999_999, 2, "no such game"))) {
            Response r = attempt(alice, t.game(), t.ply(), true);
            assertThat(r.status()).as("%s: %s", t.why(), r).isEqualTo(404);
            assertThat(r.code()).as(t.why()).isEqualTo("improve.not_found");
        }
        assertThat(overview(alice).path("mistakes")).allSatisfy(m -> assertThat(m.path("attempts").asInt()).isZero());

        Response noAnswer = attempt(alice, b, 2, null);
        assertThat(noAnswer.status()).isEqualTo(400);
        assertThat(noAnswer.code()).isEqualTo("improve.invalid");
    }

    @Test
    void onlyConfirmedGamesCount() {
        Map<String, Object> pending = game(alice.id(), bob.id(), "WHITE_WIN", daysAgo(1));
        pending.put("moves", GAME_A);
        Response created = alice.api().post("/api/games", pending);
        assertThat(created.status()).isEqualTo(201);
        long id = created.json().path("id").asLong();
        analyse(id, analysisA());

        JsonNode o = overview(alice);
        assertThat(o.path("mistakes")).isEmpty();
        assertThat(o.path("analysedGames").asInt()).isZero();
        assertThat(o.path("unanalysed")).isEmpty();
        assertThat(attempt(alice, id, 3, true).code()).isEqualTo("improve.not_found");

        assertThat(bob.api().post("/api/games/" + id + "/confirm").status()).isEqualTo(200);
        assertThat(keys(overview(alice), id, -1)).containsExactly("A3", "A13", "A15");
    }

    @Test
    void yourTriesAreInYourDataAndGoWithYourAccount() {
        long b = game(bob, alice, GAME_B, daysAgo(1));
        analyse(b, analysisB());
        attempt(alice, b, 2, true);
        attempt(bob, b, 1, false);
        JsonNode export = alice.api().get("/api/users/me/export").json();
        assertThat(export.path("improveAttempts")).hasSize(1);
        assertThat(export.path("improveAttempts").get(0).path("ply").asInt()).isEqualTo(2);
        assertThat(alice.api().post("/api/users/me/delete", Map.of("password", PASSWORD)).status()).isEqualTo(204);
        assertThat(jdbc.queryForObject("select count(*) from improve_attempts where user_id = ?", Integer.class, alice.id())).isZero();
        assertThat(overview(bob).path("mistakes").get(0).path("attempts").asInt()).as("Bob's are kept").isEqualTo(1);
    }

    @Test
    void gamesWaitingForAnAnalysisAreListed() {
        long analysed = game(alice, bob, GAME_A, daysAgo(1));
        analyse(analysed, analysisA());
        game(alice, bob, null, daysAgo(1)); // no moves: nothing to analyse
        game(alice, bob, "1. e4 e5 2. Ke3", daysAgo(1)); // moves that can't be played: nothing to analyse either
        game(bob, carol, GAME_B, daysAgo(1)); // not hers
        List<Long> waiting = new ArrayList<>();
        for (int i = 0; i < 21; i++) {
            waiting.add(i % 2 == 0 ? game(alice, bob, GAME_B, daysAgo(10 + i)) : game(carol, alice, GAME_B, daysAgo(10 + i)));
        }

        JsonNode o = overview(alice);
        assertThat(o.path("analysedGames").asInt()).isEqualTo(1);
        JsonNode list = o.path("unanalysed");
        assertThat(list).as("the 20 most recent").hasSize(20);
        for (int i = 0; i < 20; i++) {
            assertThat(list.get(i).path("gameId").asLong()).isEqualTo(waiting.get(i));
        }
        JsonNode first = list.get(0);
        assertThat(first.path("colour").asString()).isEqualTo("WHITE");
        assertThat(first.path("opponent").path("username").asString()).isEqualTo(bob.username());
        assertThat(Instant.parse(first.path("playedAt").asString())).isCloseTo(daysAgo(10), within(1, ChronoUnit.MINUTES));
        assertThat(list.get(1).path("colour").asString()).isEqualTo("BLACK");
        assertThat(list.get(1).path("opponent").path("username").asString()).isEqualTo(carol.username());

        analyse(waiting.getFirst(), analysisB());
        JsonNode after = overview(alice);
        assertThat(after.path("analysedGames").asInt()).isEqualTo(2);
        assertThat(after.path("unanalysed").get(0).path("gameId").asLong()).isEqualTo(waiting.get(1));
        assertThat(after.path("unanalysed").get(19).path("gameId").asLong()).isEqualTo(waiting.get(20));
    }

    @Test
    void changingTheMovesMakesTheOldAnalysisAndTriesCountForNothing() {
        long a = game(alice, bob, GAME_A, daysAgo(3));
        analyse(a, analysisA());
        assertThat(attempt(alice, a, 3, true).status()).isEqualTo(200);

        String longer = GAME_A + " Nb4";
        assertThat(alice.api().patch("/api/games/" + a + "/moves", Map.of("moves", longer)).status()).isEqualTo(200);
        JsonNode o = overview(alice);
        assertThat(o.path("mistakes")).isEmpty();
        assertThat(o.path("analysedGames").asInt()).isZero();
        assertThat(o.path("unanalysed")).hasSize(1);
        assertThat(o.path("unanalysed").get(0).path("gameId").asLong()).isEqualTo(a);
        assertThat(attempt(alice, a, 3, true).code()).isEqualTo("improve.not_found");

        // Analysed again: the same positions come back, but the tries on the old moves don't
        analyse(a, analysisA().extend(longer).mate(16, 4, "b"));
        JsonNode again = overview(alice);
        assertThat(keys(again, a, -1)).containsExactly("A3", "A13", "A15");
        assertThat(again.path("mistakes").get(0).path("attempts").asInt()).isZero();
        assertThat(again.path("mistakes").get(0).path("solved").asBoolean()).isFalse();
    }

    @Test
    void atMostTwoHundredMistakes() {
        // Knights out and back: White throws everything away on every move, Black wins it all back
        StringBuilder moves = new StringBuilder();
        String[] cycle = {"Nf3", "Nf6", "Ng1", "Ng8"};
        for (int i = 0; i < 100; i++) {
            if (i % 2 == 0) {
                moves.append(i / 2 + 1).append(". ");
            }
            moves.append(cycle[i % 4]).append(' ');
        }
        Analysis blunders = new Analysis(moves.toString());
        for (int i = 1; i <= 100; i++) {
            blunders.cp(i, i % 2 == 1 ? -800 : 0);
        }
        List<Long> games = new ArrayList<>();
        for (int g = 0; g < 5; g++) {
            long id = game(alice, bob, moves.toString(), daysAgo(1 + g));
            analyse(id, blunders);
            games.add(id);
        }
        attempt(alice, games.getFirst(), 1, true);

        long started = System.nanoTime();
        JsonNode o = overview(alice);
        long millis = (System.nanoTime() - started) / 1_000_000;
        JsonNode list = o.path("mistakes");
        assertThat(list).hasSize(200);
        assertThat(o.path("analysedGames").asInt()).isEqualTo(5);
        assertThat(list.get(0).path("gameId").asLong()).isEqualTo(games.getFirst());
        assertThat(list.get(0).path("ply").asInt()).isEqualTo(3);
        assertThat(list.get(199).path("gameId").asLong()).as("the oldest game's and the solved one are left out")
                .isEqualTo(games.get(4));
        assertThat(list.get(199).path("ply").asInt()).isEqualTo(1);
        assertThat(millis).as("250 blunders in 5 games").isLessThan(5_000);
    }

    @Test
    void everyEndpointNeedsALogin() {
        ApiSession anonymous = session();
        assertThat(anonymous.get("/api/improve").status()).isEqualTo(401);
        assertThat(anonymous.post("/api/improve/1/1/attempt", Map.of("solved", true)).status()).isEqualTo(401);
    }
}
