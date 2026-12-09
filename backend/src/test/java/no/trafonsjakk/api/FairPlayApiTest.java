package no.trafonsjakk.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import no.trafonsjakk.chess.ChessGame;
import no.trafonsjakk.chess.PositionKey;
import no.trafonsjakk.support.ApiSession;
import no.trafonsjakk.support.ApiSession.Response;
import no.trafonsjakk.support.IntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

/**
 * Fair play: while an online game is being played, nothing in the app gives an engine verdict on the
 * position it's in. The server says which positions those are ({@code GET /api/online/locked-positions},
 * the website's engine refuses them), leaves their evaluations out of saved analyses and exercises, and
 * never refuses logging, recording or finishing a game that happens to go through them.
 */
class FairPlayApiTest extends IntegrationTest {

    /** A Ruy Lopez, 12 half-moves: still theory, which members also play over the board. */
    static final String[] RUY = {"e2e4", "e7e5", "g1f3", "b8c6", "f1b5", "a7a6", "b5a4", "g8f6", "e1g1", "f8e7", "f1e1", "b7b5"};
    static final String RUY_SAN = "1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5";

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

    /** Alice (White) against Bob, daily or with a clock. */
    long startOnline(boolean daily) {
        Map<String, Object> body = new HashMap<>();
        body.put("opponentId", bob.id());
        body.put("colour", "WHITE");
        body.put("rated", true);
        if (daily) {
            body.put("kind", "DAILY");
            body.put("daysPerMove", 3);
        } else {
            body.put("kind", "LIVE");
            body.put("initialSeconds", 600);
            body.put("incrementSeconds", 5);
        }
        Response c = alice.api().post("/api/online/challenges", body);
        assertThat(c.status()).as("challenge: %s", c).isEqualTo(201);
        Response g = bob.api().post("/api/online/challenges/" + c.json().path("id").asLong() + "/accept");
        assertThat(g.status()).as("accept: %s", g).isEqualTo(201);
        return g.json().path("id").asLong();
    }

    void play(long id, String... uci) {
        for (String move : uci) {
            JsonNode g = alice.api().get("/api/online/games/" + id).json();
            int ply = g.path("plies").asInt();
            Player who = ply % 2 == 0 ? alice : bob;
            Response r = who.api().post("/api/online/games/" + id + "/moves", Map.of("uci", move, "ply", ply));
            assertThat(r.status()).as("move %s: %s", move, r).isEqualTo(200);
        }
    }

    Response log(Player by, Player opponent, String moves) {
        Map<String, Object> g = game(by, opponent, "WHITE_WIN");
        g.put("moves", moves);
        return by.api().post("/api/games", g);
    }

    JsonNode locked(Player p) {
        Response r = p.api().get("/api/online/locked-positions");
        assertThat(r.status()).as("%s", r).isEqualTo(200);
        return r.json();
    }

    static List<String> keys(JsonNode locked) {
        List<String> out = new ArrayList<>();
        locked.path("keys").forEach(k -> out.add(k.asString()));
        return out;
    }

    /** The key of the position after the first {@code plies} moves of {@code moves} (SAN). */
    static String keyAfter(String moves, int plies) {
        String[] tokens = Arrays.stream(moves.split("\\s+")).filter(t -> !t.matches("\\d+\\.")).toArray(String[]::new);
        return PositionKey.of(ChessGame.fromMoveText(String.join(" ", Arrays.copyOf(tokens, plies))).position());
    }

    // ---- which positions are locked ---------------------------------------------------------------------

    @Test
    void onlyMembersMayAsk() {
        Response r = new ApiSession(port).get("/api/online/locked-positions");
        assertThat(r.status()).isEqualTo(401);
    }

    @Test
    void nothingIsLockedWithoutGamesBeingPlayed() {
        Response r = carol.api().get("/api/online/locked-positions");
        assertThat(r.status()).isEqualTo(200);
        assertThat(keys(r.json())).isEmpty();
        String version = r.json().path("version").asString();
        assertThat(version).isNotBlank();
        // Cheap to ask again: the version is the ETag, and a browser may keep the answer a few seconds
        assertThat(r.headers().firstValue("ETag").orElse(null)).isEqualTo("\"" + version + "\"");
        assertThat(r.headers().firstValue("Cache-Control").orElse("")).contains("private").contains("max-age=10");
        Response again = carol.api().header("If-None-Match", "\"" + version + "\"").get("/api/online/locked-positions");
        assertThat(again.status()).isEqualTo(304);
        assertThat(again.body()).isNullOrEmpty();
    }

    @Test
    void theLastThreePositionsOfEachGameFromTheEighthHalfMove() {
        long id = startOnline(true);
        play(id, Arrays.copyOf(RUY, 7));
        assertThat(keys(locked(carol))).as("under 8 half-moves: everyone's opening").isEmpty();

        play(id, RUY[7]);
        assertThat(keys(locked(carol))).containsExactly(keyAfter(RUY_SAN, 8));
        play(id, RUY[8]);
        assertThat(keys(locked(carol))).containsExactlyInAnyOrder(keyAfter(RUY_SAN, 8), keyAfter(RUY_SAN, 9));
        play(id, RUY[9]);
        assertThat(keys(locked(carol))).containsExactlyInAnyOrder(keyAfter(RUY_SAN, 8), keyAfter(RUY_SAN, 9), keyAfter(RUY_SAN, 10));
        play(id, RUY[10], RUY[11]);
        JsonNode now = locked(carol);
        assertThat(keys(now)).as("the current position and the two before it")
                .containsExactlyInAnyOrder(keyAfter(RUY_SAN, 10), keyAfter(RUY_SAN, 11), keyAfter(RUY_SAN, 12));
        // The players get the same list as everyone else: it doesn't say which game a position is from
        assertThat(locked(alice)).isEqualTo(now);
        assertThat(now.toString()).doesNotContain("/").doesNotContain(String.valueOf(id) + ",");

        // Over: nothing locked, and a new version
        assertThat(bob.api().post("/api/online/games/" + id + "/resign").status()).isEqualTo(200);
        JsonNode after = locked(carol);
        assertThat(keys(after)).isEmpty();
        assertThat(after.path("version").asString()).isNotEqualTo(now.path("version").asString());
    }

    @Test
    void everyGameBeingPlayedAndOnlyThoseCount() {
        long daily = startOnline(true);
        play(daily, RUY);
        long clock = startOnline(false);
        play(clock, "d2d4", "d7d5", "c2c4", "e7e6", "b1c3", "g8f6", "c1g5", "f8e7", "e2e3");
        String qgd = "1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3";
        assertThat(keys(locked(carol))).containsExactlyInAnyOrder(keyAfter(RUY_SAN, 10), keyAfter(RUY_SAN, 11), keyAfter(RUY_SAN, 12),
                keyAfter(qgd, 8), keyAfter(qgd, 9));

        assertThat(alice.api().post("/api/online/games/" + clock + "/resign").status()).isEqualTo(200);
        assertThat(keys(locked(carol))).containsExactlyInAnyOrder(keyAfter(RUY_SAN, 10), keyAfter(RUY_SAN, 11), keyAfter(RUY_SAN, 12));
    }

    @Test
    void keysIgnoreCastlingRightsAndEnPassant() {
        // The kings walk out and back: no castling rights, but the pieces of 1. e4 e5 2. Nf3 Nc6
        long id = startOnline(true);
        play(id, "e2e4", "e7e5", "e1e2", "e8e7", "e2e1", "e7e8", "g1f3", "b8c6");
        assertThat(keys(locked(carol))).containsExactly(keyAfter("1. e4 e5 2. Nf3 Nc6", 4));
    }

    // ---- logging, recording and finishing games is never refused ----------------------------------------

    @Test
    void theSameMovesCanBeLoggedAsAGameOverTheBoard() {
        long id = startOnline(true);
        play(id, RUY);
        // By someone watching, by a player, with a move or two more, and by another move order
        assertThat(log(carol, admin, RUY_SAN).status()).isEqualTo(201);
        assertThat(log(alice, carol, RUY_SAN).status()).isEqualTo(201);
        assertThat(log(carol, admin, RUY_SAN + " 7. Bb3 d6").status()).isEqualTo(201);
        assertThat(log(carol, admin, "1. Nf3 Nc6 2. e4 e5 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5!?").status()).isEqualTo(201);
    }

    @Test
    void theSameMovesCanBeAddedToALoggedGame() {
        long id = startOnline(true);
        play(id, RUY);
        Response logged = log(carol, admin, "1. d4 d5");
        long gameId = logged.json().path("id").asLong();
        Response patched = carol.api().patch("/api/games/" + gameId + "/moves", Map.of("moves", RUY_SAN));
        assertThat(patched.status()).as("%s", patched).isEqualTo(200);
        assertThat(carol.api().get("/api/games/" + gameId).json().path("moves").asString()).isEqualTo(RUY_SAN);
        // An admin correcting an old game's moves
        Response fixed = admin.api().patch("/api/games/" + gameId + "/moves", Map.of("moves", RUY_SAN + " 7. Bb3"));
        assertThat(fixed.status()).as("%s", fixed).isEqualTo(200);
    }

    @Test
    void theSameMovesCanBeRecordedAsALiveGameAndFinished() {
        long id = startOnline(false);
        play(id, RUY);
        Response live = carol.api().post("/api/live", Map.of("whiteId", carol.id(), "blackId", admin.id()));
        assertThat(live.status()).isEqualTo(201);
        long liveId = live.json().path("id").asLong();

        // Saved move by move, as the recorder does
        String[] sans = RUY_SAN.split(" ");
        long version = live.json().path("version").asLong();
        for (int end = 1; end <= sans.length; end++) {
            Map<String, Object> body = new HashMap<>();
            body.put("moves", String.join(" ", Arrays.copyOf(sans, end)));
            body.put("version", version);
            Response r = carol.api().put("/api/live/" + liveId + "/moves", body);
            assertThat(r.status()).as("after %s: %s", sans[end - 1], r).isEqualTo(200);
            version = r.json().path("version").asLong();
        }
        Response finished = carol.api().post("/api/live/" + liveId + "/finish", Map.of("result", "DRAW"));
        assertThat(finished.status()).as("%s", finished).isIn(200, 201);
        assertThat(finished.json().path("moves").asString()).isEqualTo(RUY_SAN);
    }

    // ---- no engine verdict on a locked position from the server either ---------------------------------

    @Test
    void aSavedAnalysisComesBackWithoutTheLockedPositions() {
        long gameId = log(carol, admin, RUY_SAN).json().path("id").asLong();
        ImproveApiTest.Analysis analysis = new ImproveApiTest.Analysis(RUY_SAN);
        assertThat(carol.api().post("/api/games/" + gameId + "/analysis", analysis.body()).status()).isEqualTo(200);

        long id = startOnline(true);
        play(id, RUY);
        JsonNode evals = carol.api().get("/api/games/" + gameId + "/analysis").json().path("evals");
        assertThat(evals.size()).isEqualTo(13);
        for (int i = 0; i < 13; i++) {
            assertThat(evals.get(i).isNull()).as("position %d", i).isEqualTo(i >= 10);
        }

        assertThat(bob.api().post("/api/online/games/" + id + "/resign").status()).isEqualTo(200);
        evals = carol.api().get("/api/games/" + gameId + "/analysis").json().path("evals");
        for (int i = 0; i < 13; i++) {
            assertThat(evals.get(i).isNull()).as("position %d", i).isFalse();
        }
    }

    @Test
    void noAnalysisCanBeSavedThroughALockedPosition() {
        long id = startOnline(true);
        play(id, RUY);
        // Played on to move 7: it went through the locked position
        String moves = RUY_SAN + " 7. Bb3 d6";
        long gameId = log(carol, admin, moves).json().path("id").asLong();
        Response r = carol.api().post("/api/games/" + gameId + "/analysis", new ImproveApiTest.Analysis(moves).body());
        assertThat(r.status()).isEqualTo(409);
        assertThat(r.code()).isEqualTo("analysis.position_in_play");
        assertThat(carol.api().get("/api/games/" + gameId + "/analysis").code()).isEqualTo("analysis.not_found");

        // A game that only shares the opening is fine
        long other = log(carol, admin, "1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6").json().path("id").asLong();
        assertThat(carol.api().post("/api/games/" + other + "/analysis",
                new ImproveApiTest.Analysis("1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6").body()).status()).isEqualTo(200);

        assertThat(bob.api().post("/api/online/games/" + id + "/resign").status()).isEqualTo(200);
        assertThat(carol.api().post("/api/games/" + gameId + "/analysis", new ImproveApiTest.Analysis(moves).body()).status()).isEqualTo(200);
    }

    @Test
    void exercisesFromLockedPositionsWaitUntilTheGameIsOver() {
        // Alice's mistakes in this game are moves 3, 13 and 15 (see ImproveApiTest)
        Map<String, Object> g = game(alice, bob, "WHITE_WIN");
        g.put("moves", ImproveApiTest.GAME_A);
        long gameId = playConfirmed(alice, bob, g).path("id").asLong();
        assertThat(alice.api().post("/api/games/" + gameId + "/analysis", ImproveApiTest.analysisA().body()).status()).isEqualTo(200);
        assertThat(plies(alice.api().get("/api/improve").json())).containsExactly(3, 13, 15);

        // Carol and the admin play the same game online, 14 half-moves in: positions 12, 13 and 14 are locked
        Map<String, Object> challenge = new HashMap<>(Map.of("opponentId", admin.id(), "colour", "WHITE", "rated", false,
                "kind", "DAILY", "daysPerMove", 3));
        long c = carol.api().post("/api/online/challenges", challenge).json().path("id").asLong();
        long online = admin.api().post("/api/online/challenges/" + c + "/accept").json().path("id").asLong();
        String[] moves = {"e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "g8f6", "f3g5", "d7d5", "e4d5", "f6d5", "g5f7", "e8f7", "d1f3", "f7e6"};
        for (int ply = 0; ply < moves.length; ply++) {
            Player who = ply % 2 == 0 ? carol : admin;
            assertThat(who.api().post("/api/online/games/" + online + "/moves", Map.of("uci", moves[ply], "ply", ply)).status()).isEqualTo(200);
        }
        // 13 starts from position 12, 15 from position 14: left out. 3 stays.
        assertThat(plies(alice.api().get("/api/improve").json())).containsExactly(3);
        assertThat(alice.api().post("/api/improve/" + gameId + "/15/attempt", Map.of("solved", true)).status()).isEqualTo(404);
        // Bob's blunder on move 12 leads into position 12
        assertThat(plies(bob.api().get("/api/improve").json())).doesNotContain(12);

        assertThat(carol.api().post("/api/online/games/" + online + "/resign").status()).isEqualTo(200);
        assertThat(plies(alice.api().get("/api/improve").json())).containsExactly(3, 13, 15);
        assertThat(plies(bob.api().get("/api/improve").json())).contains(12);
    }

    private static List<Integer> plies(JsonNode overview) {
        List<Integer> out = new ArrayList<>();
        overview.path("mistakes").forEach(m -> out.add(m.path("ply").asInt()));
        return out;
    }

    // ---- an online game being played is not a game anyone can analyse -----------------------------------

    @Test
    void aGameBeingPlayedHasNoGameToAnalyseUntilItEnds() {
        long id = startOnline(false);
        play(id, RUY);

        JsonNode g = carol.api().get("/api/online/games/" + id).json();
        assertThat(g.path("status").asString()).isEqualTo("ACTIVE");
        assertThat(g.path("gameId").isNull()).isTrue();
        // Nothing in the games table, so nothing for the analysis, the opening explorer, "Improve your game"…
        assertThat(jdbc.queryForObject("select count(*) from games", Integer.class)).isZero();
        assertThat(carol.api().get("/api/games").json().path("content").isEmpty()).isTrue();
        assertThat(carol.api().get("/api/openings/games").json().isEmpty()).isTrue();
        // …and the online game's id is no game's id
        Response analysis = carol.api().post("/api/games/" + id + "/analysis", Map.of("depth", 12, "evals", List.of()));
        assertThat(analysis.status()).isEqualTo(404);
        assertThat(analysis.code()).isEqualTo("game.not_found");
        assertThat(alice.api().get("/api/games/" + id + "/analysis").code()).isEqualTo("game.not_found");

        // Once it's over it's an ordinary game, and can be reviewed like any other
        assertThat(bob.api().post("/api/online/games/" + id + "/resign").status()).isEqualTo(200);
        long gameId = carol.api().get("/api/online/games/" + id).json().path("gameId").asLong();
        assertThat(carol.api().get("/api/games/" + gameId + "/analysis").code()).isEqualTo("analysis.not_found");
    }

    @Test
    void spectatorsAndListsNeverGetTheChat() {
        long id = startOnline(true);
        play(id, "e2e4");
        assertThat(alice.api().post("/api/online/games/" + id + "/chat", Map.of("text", "I'm going for Qh5")).status()).isEqualTo(200);
        assertThat(carol.api().get("/api/online/games/" + id).json().path("chat").isEmpty()).isTrue();
        assertThat(carol.api().get("/api/online").body()).doesNotContain("Qh5");
        assertThat(carol.api().get("/api/online/watch").body()).doesNotContain("Qh5");
    }
}
