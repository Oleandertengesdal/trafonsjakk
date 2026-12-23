package no.trafonsjakk.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import no.trafonsjakk.online.OnlineGameService;
import no.trafonsjakk.support.ApiSession.Response;
import no.trafonsjakk.support.IntegrationTest;
import no.trafonsjakk.support.Race;
import no.trafonsjakk.tournament.TournamentService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import tools.jackson.databind.JsonNode;

/**
 * Online tournaments: each round's games are started by the server, their results recorded by themselves, and the
 * next round follows. Every format with both kinds of clock, forfeits, withdrawals, the organiser's controls, two
 * results at once and the sweep that recovers from a crash.
 */
class OnlineTournamentApiTest extends IntegrationTest {

    @Autowired
    OnlineGameService online;

    @Autowired
    TournamentService tournamentService;

    Player admin;
    Player alice;
    Player bob;
    Player carol;
    Player dave;
    final Map<Long, Player> byId = new HashMap<>();

    @BeforeEach
    void players() {
        admin = registerAdmin();
        alice = registerMember(admin, "alice");
        bob = registerMember(admin, "bob");
        carol = registerMember(admin, "carol");
        dave = registerMember(admin, "dave");
        for (Player p : List.of(admin, alice, bob, carol, dave)) {
            byId.put(p.id(), p);
        }
    }

    // ---- helpers ----------------------------------------------------------------------------------------

    static Map<String, Object> liveSettings(int initial, int increment) {
        Map<String, Object> m = new HashMap<>();
        m.put("mode", "ONLINE");
        m.put("kind", "LIVE");
        m.put("initialSeconds", initial);
        m.put("incrementSeconds", increment);
        return m;
    }

    static Map<String, Object> dailySettings(int days) {
        Map<String, Object> m = new HashMap<>();
        m.put("mode", "ONLINE");
        m.put("kind", "DAILY");
        m.put("daysPerMove", days);
        return m;
    }

    Response tryCreate(Player by, String format, Map<String, Object> settings, Player... players) {
        Map<String, Object> body = new HashMap<>(settings);
        body.put("name", "Julecupen");
        body.put("format", format);
        body.put("participantIds", java.util.Arrays.stream(players).map(Player::id).toList());
        return by.api().post("/api/tournaments", body);
    }

    long create(Player by, String format, Map<String, Object> settings, Player... players) {
        Response r = tryCreate(by, format, settings, players);
        assertThat(r.status()).as("create: %s", r).isEqualTo(201);
        return r.json().path("summary").path("id").asLong();
    }

    JsonNode start(Player by, long id) {
        Response r = by.api().post("/api/tournaments/" + id + "/start");
        assertThat(r.status()).as("start: %s", r).isEqualTo(200);
        return r.json();
    }

    JsonNode detail(Player who, long id) {
        Response r = who.api().get("/api/tournaments/" + id);
        assertThat(r.status()).as("detail: %s", r).isEqualTo(200);
        return r.json();
    }

    /** The pairings of a round (byes left out). */
    static List<JsonNode> round(JsonNode detail, int number) {
        List<JsonNode> out = new ArrayList<>();
        for (JsonNode r : detail.path("rounds")) {
            if (r.path("number").asInt() == number) {
                for (JsonNode m : r.path("matches")) {
                    if (!m.path("status").asString().equals("BYE")) {
                        out.add(m);
                    }
                }
            }
        }
        return out;
    }

    static List<JsonNode> allMatches(JsonNode detail) {
        List<JsonNode> out = new ArrayList<>();
        detail.path("rounds").forEach(r -> r.path("matches").forEach(out::add));
        return out;
    }

    JsonNode game(Player who, long gameId) {
        Response r = who.api().get("/api/online/games/" + gameId);
        assertThat(r.status()).as("game: %s", r).isEqualTo(200);
        return r.json();
    }

    Player white(JsonNode g) {
        return byId.get(g.path("white").path("id").asLong());
    }

    Player black(JsonNode g) {
        return byId.get(g.path("black").path("id").asLong());
    }

    JsonNode move(Player who, long gameId, String uci) {
        int ply = game(who, gameId).path("plies").asInt();
        Response r = who.api().post("/api/online/games/" + gameId + "/moves", Map.of("uci", uci, "ply", ply));
        assertThat(r.status()).as("move %s: %s", uci, r).isEqualTo(200);
        return r.json();
    }

    /** Both players make a move (1. e4 e5), so the game counts (and can be rated). */
    void openGame(long gameId) {
        JsonNode g = game(admin, gameId);
        move(white(g), gameId, "e2e4");
        move(black(g), gameId, "e7e5");
    }

    /** Ends a tournament game: "WHITE" or "BLACK" wins by resignation after 1. e4 e5, or "DRAW" by agreement. */
    void decide(long gameId, String winner) {
        JsonNode g = game(admin, gameId);
        openGame(gameId);
        Player w = white(g);
        Player b = black(g);
        switch (winner) {
            case "WHITE" -> assertThat(b.api().post("/api/online/games/" + gameId + "/resign").status()).isEqualTo(200);
            case "BLACK" -> assertThat(w.api().post("/api/online/games/" + gameId + "/resign").status()).isEqualTo(200);
            default -> {
                assertThat(w.api().post("/api/online/games/" + gameId + "/offer-draw").status()).isEqualTo(200);
                assertThat(b.api().post("/api/online/games/" + gameId + "/accept-draw").status()).isEqualTo(200);
            }
        }
    }

    /** Scholar's mate: White mates on move 4. */
    void scholarsMate(long gameId) {
        JsonNode g = game(admin, gameId);
        Player w = white(g);
        Player b = black(g);
        String[] moves = {"e2e4", "e7e5", "d1h5", "b8c6", "f1c4", "g8f6", "h5f7"};
        for (int i = 0; i < moves.length; i++) {
            move(i % 2 == 0 ? w : b, gameId, moves[i]);
        }
    }

    /** Lets the side to move's first-move window pass. */
    void firstMoveMissed(long gameId) {
        jdbc.update("update online_games set turn_started_at = turn_started_at - interval '4 minutes' where id = ?", gameId);
    }

    JsonNode standing(JsonNode detail, Player p) {
        for (JsonNode s : detail.path("standings")) {
            if (s.path("player").path("id").asLong() == p.id()) {
                return s;
            }
        }
        throw new AssertionError("no standing for " + p.username());
    }

    int activeGames(long tournamentId) {
        return jdbc.queryForObject("select count(*) from online_games g join tournament_matches m on m.id = g.tournament_match_id "
                + "where m.tournament_id = ? and g.status = 'ACTIVE'", Integer.class, tournamentId);
    }

    long gameOf(JsonNode match) {
        assertThat(match.path("onlineGameId").isNull()).as("pairing %s has a game", match.path("id")).isFalse();
        return match.path("onlineGameId").asLong();
    }

    // ---- Swiss, clock games -------------------------------------------------------------------------------

    @Test
    void aLiveSwissTournamentPlaysItselfFromTheFirstRoundToTheWinner() {
        Map<String, Object> settings = liveSettings(180, 2);
        settings.put("rounds", 2);
        long id = create(alice, "SWISS", settings, alice, bob, carol, dave);
        JsonNode created = detail(bob, id);
        JsonNode summary = created.path("summary");
        assertThat(summary.path("mode").asString()).isEqualTo("ONLINE");
        assertThat(summary.path("timeControl").path("label").asString()).isEqualTo("3+2");
        assertThat(summary.path("rated").asBoolean()).isTrue();
        assertThat(summary.path("autoAdvance").asBoolean()).isTrue();
        assertThat(summary.path("onlineRound").isNull()).isTrue();
        assertThat(alice.api().get("/api/tournaments").json().get(0).path("timeControl").path("label").asString()).isEqualTo("3+2");

        JsonNode started = start(alice, id);
        assertThat(started.path("summary").path("onlineRound").asInt()).isEqualTo(1);
        assertThat(started.path("currentRound").asInt()).isEqualTo(1);
        List<JsonNode> r1 = round(started, 1);
        assertThat(r1).hasSize(2);
        for (JsonNode m : r1) {
            long gameId = gameOf(m);
            JsonNode g = game(admin, gameId);
            // The game has the pairing's colours, the tournament's clock, and says which tournament it is
            assertThat(g.path("white").path("id").asLong()).isEqualTo(m.path("white").path("id").asLong());
            assertThat(g.path("black").path("id").asLong()).isEqualTo(m.path("black").path("id").asLong());
            assertThat(g.path("timeControl").path("label").asString()).isEqualTo("3+2");
            assertThat(g.path("rated").asBoolean()).isTrue();
            assertThat(g.path("status").asString()).isEqualTo("ACTIVE");
            assertThat(g.path("tournament").path("id").asLong()).isEqualTo(id);
            assertThat(g.path("tournament").path("name").asString()).isEqualTo("Julecupen");
            assertThat(g.path("tournament").path("round").asInt()).isEqualTo(1);
            assertThat(g.path("tournament").path("totalRounds").asInt()).isEqualTo(2);
            assertThat(m.path("online").path("status").asString()).isEqualTo("ACTIVE");
            assertThat(m.path("online").path("fen").asString()).startsWith("rnbqkbnr/pppppppp");
            assertThat(m.path("online").path("clock").path("whiteMs").asLong()).isEqualTo(180_000);
        }
        // It's in the players' lobby like any other game, with the tournament, and White's move waits for them
        JsonNode lobby = white(game(admin, gameOf(r1.getFirst()))).api().get("/api/online").json();
        assertThat(lobby.path("myTurn").get(0).path("tournament").path("name").asString()).isEqualTo("Julecupen");
        // Nothing to log by hand for an online tournament
        assertThat(alice.api().get("/api/tournaments/matches/mine").json()).isEmpty();

        // Round 1: a checkmate and a resignation. Nobody confirms anything.
        scholarsMate(gameOf(r1.get(0)));
        JsonNode mid = detail(carol, id);
        assertThat(round(mid, 1).get(0).path("status").asString()).isEqualTo("COMPLETED");
        assertThat(round(mid, 1).get(0).path("result").asString()).isEqualTo("WHITE_WIN");
        assertThat(round(mid, 1).get(0).path("online").path("endReason").asString()).isEqualTo("CHECKMATE");
        assertThat(mid.path("summary").path("onlineRound").asInt()).as("one game still going").isEqualTo(1);
        decide(gameOf(r1.get(1)), "BLACK");

        // Round 2 started by itself, paired on the results: the winners meet, and so do the losers
        JsonNode after = detail(carol, id);
        assertThat(after.path("summary").path("onlineRound").asInt()).isEqualTo(2);
        Set<Long> winners = Set.of(r1.get(0).path("white").path("id").asLong(), r1.get(1).path("black").path("id").asLong());
        List<JsonNode> r2 = round(after, 2);
        assertThat(r2).hasSize(2);
        assertThat(r2.stream().anyMatch(m -> winners.equals(Set.of(m.path("white").path("id").asLong(), m.path("black").path("id").asLong()))))
                .as("the two winners play each other").isTrue();
        assertThat(standing(after, byId.get(r1.get(0).path("white").path("id").asLong())).path("points").asDouble()).isEqualTo(1.0);
        assertThat(activeGames(id)).isEqualTo(2);

        decide(gameOf(r2.get(0)), "WHITE");
        decide(gameOf(r2.get(1)), "DRAW");
        JsonNode done = detail(alice, id);
        assertThat(done.path("summary").path("status").asString()).isEqualTo("COMPLETED");
        assertThat(done.path("summary").path("winner").path("id").asLong()).isEqualTo(done.path("standings").get(0).path("player").path("id").asLong());
        assertThat(done.path("standings").get(0).path("points").asDouble()).isEqualTo(2.0);
        assertThat(done.path("currentRound").isNull()).isTrue();
        assertThat(done.path("canManage").asBoolean()).isFalse();

        // Rated: each game became a confirmed game that knows its tournament, and the online ratings moved
        JsonNode first = game(admin, gameOf(r1.get(0)));
        long recorded = first.path("gameId").asLong();
        assertThat(recorded).isPositive();
        JsonNode gameDto = admin.api().get("/api/games/" + recorded).json();
        assertThat(gameDto.path("status").asString()).isEqualTo("CONFIRMED");
        assertThat(gameDto.path("tournament").path("id").asLong()).isEqualTo(id);
        assertThat(jdbc.queryForObject("select count(*) from games where mode = 'ONLINE'", Integer.class)).isEqualTo(4);
        Player champion = byId.get(done.path("summary").path("winner").path("id").asLong());
        assertThat(jdbc.queryForObject("select online_rating from users where id = ?", Double.class, champion.id())).isGreaterThan(1500);
    }

    // ---- round-robin, daily games -------------------------------------------------------------------------

    @Test
    void aDailyRoundRobinWithThreePlayersRestsOneEachRoundAndFinishesAfterTheLast() {
        Map<String, Object> settings = dailySettings(3);
        settings.put("rated", false);
        long id = create(alice, "ROUND_ROBIN", settings, alice, bob, carol);
        JsonNode started = start(alice, id);
        assertThat(started.path("totalRounds").asInt()).isEqualTo(3);
        for (int r = 1; r <= 3; r++) {
            JsonNode d = detail(alice, id);
            assertThat(d.path("summary").path("onlineRound").asInt()).isEqualTo(r);
            List<JsonNode> games = round(d, r);
            assertThat(games).as("3 players: one game a round, one rests").hasSize(1);
            // Later rounds have no game yet
            if (r < 3) {
                assertThat(round(d, r + 1).getFirst().path("onlineGameId").isNull()).isTrue();
            }
            long gameId = gameOf(games.getFirst());
            JsonNode g = game(admin, gameId);
            assertThat(g.path("timeControl").path("kind").asString()).isEqualTo("DAILY");
            assertThat(g.path("timeControl").path("daysPerMove").asInt()).isEqualTo(3);
            assertThat(g.path("rated").asBoolean()).isFalse();
            assertThat(g.path("clock").path("firstMoveBy").isNull()).isFalse();
            decide(gameId, r == 2 ? "DRAW" : "WHITE");
            // Casual: no rated game
            assertThat(game(admin, gameId).path("gameId").isNull()).isTrue();
        }
        JsonNode done = detail(bob, id);
        assertThat(done.path("summary").path("status").asString()).isEqualTo("COMPLETED");
        assertThat(done.path("completedMatches").asInt()).isEqualTo(3);
        assertThat(done.path("standings").get(0).path("points").asDouble()).isGreaterThanOrEqualTo(1.5);
        assertThat(jdbc.queryForObject("select count(*) from games", Integer.class)).isZero();
    }

    @Test
    void anOnlinePairingCantBeLoggedByHand() {
        long id = create(alice, "ROUND_ROBIN", liveSettings(300, 3), alice, bob, carol);
        JsonNode m = round(start(alice, id), 1).getFirst();
        Map<String, Object> g = game(m.path("white").path("id").asLong(), m.path("black").path("id").asLong(), "WHITE_WIN",
                Instant.now().minusSeconds(60));
        g.put("matchId", m.path("id").asLong());
        Response r = byId.get(m.path("white").path("id").asLong()).api().post("/api/games", g);
        assertThat(r.status()).isEqualTo(409);
        assertThat(r.code()).isEqualTo("match.online");
    }

    // ---- knockout ---------------------------------------------------------------------------------------------

    @Test
    void aDrawnKnockoutGameIsReplayedWithColoursReversedAndTheThirdIsArmageddon() {
        long id = create(alice, "SINGLE_ELIMINATION", liveSettings(300, 3), alice, bob, carol, dave);
        JsonNode started = start(alice, id);
        List<JsonNode> r1 = round(started, 1);
        assertThat(r1).hasSize(2);
        JsonNode drawn = r1.get(0);
        long whiteId = drawn.path("white").path("id").asLong();
        long first = gameOf(drawn);

        decide(first, "DRAW");
        JsonNode afterDraw = detail(alice, id);
        JsonNode m = round(afterDraw, 1).get(0);
        assertThat(m.path("status").asString()).as("still to be decided").isEqualTo("READY");
        assertThat(m.path("needsReplay").asBoolean()).isTrue();
        long second = gameOf(m);
        assertThat(second).isNotEqualTo(first);
        JsonNode g2 = game(admin, second);
        assertThat(g2.path("black").path("id").asLong()).as("colours reversed").isEqualTo(whiteId);
        assertThat(g2.path("tournament").path("game").asInt()).isEqualTo(2);
        assertThat(g2.path("tournament").path("armageddon").asBoolean()).isFalse();
        assertThat(m.path("online").path("number").asInt()).isEqualTo(2);

        decide(second, "DRAW");
        long third = gameOf(round(detail(alice, id), 1).get(0));
        JsonNode g3 = game(admin, third);
        assertThat(g3.path("white").path("id").asLong()).isEqualTo(whiteId);
        assertThat(g3.path("tournament").path("armageddon").asBoolean()).isTrue();

        // Armageddon: the draw sends Black through
        decide(third, "DRAW");
        JsonNode decided = detail(alice, id);
        JsonNode done = round(decided, 1).get(0);
        assertThat(done.path("status").asString()).isEqualTo("COMPLETED");
        assertThat(done.path("winner").path("id").asLong()).isEqualTo(g3.path("black").path("id").asLong());
        assertThat(done.path("result").asString()).isEqualTo("BLACK_WIN");
        assertThat(decided.path("summary").path("onlineRound").asInt()).as("the other semi-final is still on").isEqualTo(1);

        decide(gameOf(r1.get(1)), "WHITE");
        JsonNode finalRound = detail(alice, id);
        assertThat(finalRound.path("summary").path("onlineRound").asInt()).isEqualTo(2);
        JsonNode fin = round(finalRound, 2).getFirst();
        assertThat(Set.of(fin.path("white").path("id").asLong(), fin.path("black").path("id").asLong()))
                .containsExactlyInAnyOrder(g3.path("black").path("id").asLong(), r1.get(1).path("white").path("id").asLong());
        JsonNode finGame = game(admin, gameOf(fin));
        assertThat(finGame.path("tournament").path("round").asInt()).isEqualTo(2);
        assertThat(finGame.path("tournament").path("totalRounds").asInt()).isEqualTo(2);

        decide(gameOf(fin), "BLACK");
        JsonNode over = detail(alice, id);
        assertThat(over.path("summary").path("status").asString()).isEqualTo("COMPLETED");
        assertThat(over.path("summary").path("winner").path("id").asLong()).isEqualTo(fin.path("black").path("id").asLong());
    }

    @Test
    void knockoutByesGoStraightToTheNextRound() {
        long id = create(alice, "SINGLE_ELIMINATION", dailySettings(2), alice, bob, carol);
        JsonNode started = start(alice, id);
        assertThat(round(started, 1)).as("one game, one bye").hasSize(1);
        JsonNode fin = round(started, 2).getFirst();
        assertThat(fin.path("onlineGameId").isNull()).as("the final waits for the round").isTrue();
        decide(gameOf(round(started, 1).getFirst()), "WHITE");
        JsonNode d = detail(alice, id);
        assertThat(d.path("summary").path("onlineRound").asInt()).isEqualTo(2);
        JsonNode game = game(admin, gameOf(round(d, 2).getFirst()));
        assertThat(game.path("timeControl").path("label").asString()).isEqualTo("2d");
    }

    // ---- forfeits ---------------------------------------------------------------------------------------------

    @Test
    void aPlayerWhoDoesntMakeTheirFirstMoveLosesByForfeitAndWithNeitherThereNobodyScores() {
        Map<String, Object> settings = liveSettings(180, 2);
        settings.put("rounds", 2);
        long id = create(alice, "SWISS", settings, alice, bob, carol, dave);
        List<JsonNode> r1 = round(start(alice, id), 1);
        long shown = gameOf(r1.get(0));
        long empty = gameOf(r1.get(1));
        Player shownWhite = byId.get(r1.get(0).path("white").path("id").asLong());
        Player shownBlack = byId.get(r1.get(0).path("black").path("id").asLong());

        // Black opens the game (and waits); White never moves. In the other game nobody opens it.
        JsonNode seen = game(shownBlack, shown);
        assertThat(seen.path("canAbort").asBoolean()).as("a tournament game can't be called off").isFalse();
        assertThat(seen.path("clock").path("firstMoveBy").asString()).isNotBlank();
        assertThat(java.time.Duration.between(Instant.parse(seen.path("startedAt").asString()),
                Instant.parse(seen.path("clock").path("firstMoveBy").asString())).toMinutes()).isEqualTo(3);
        Response abort = shownBlack.api().post("/api/online/games/" + shown + "/abort");
        assertThat(abort.code()).isEqualTo("online.tournament_game");
        firstMoveMissed(shown);
        firstMoveMissed(empty);
        online.sweep();

        JsonNode g = game(admin, shown);
        assertThat(g.path("status").asString()).isEqualTo("FINISHED");
        assertThat(g.path("result").asString()).isEqualTo("BLACK_WIN");
        assertThat(g.path("endReason").asString()).isEqualTo("FORFEIT");
        assertThat(g.path("gameId").isNull()).as("a forfeit isn't rated").isTrue();
        JsonNode e = game(admin, empty);
        assertThat(e.path("status").asString()).isEqualTo("ABORTED");
        assertThat(e.path("endReason").asString()).isEqualTo("FORFEIT");

        JsonNode d = detail(admin, id);
        JsonNode forfeited = round(d, 1).get(0);
        assertThat(forfeited.path("forfeit").asString()).isEqualTo("WHITE");
        assertThat(forfeited.path("winner").path("id").asLong()).isEqualTo(shownBlack.id());
        JsonNode nobody = round(d, 1).get(1);
        assertThat(nobody.path("status").asString()).isEqualTo("COMPLETED");
        assertThat(nobody.path("forfeit").asString()).isEqualTo("BOTH");
        assertThat(nobody.path("result").isNull()).isTrue();
        assertThat(standing(d, shownBlack).path("points").asDouble()).isEqualTo(1.0);
        assertThat(standing(d, shownWhite).path("points").asDouble()).isZero();
        Player emptyWhite = byId.get(nobody.path("white").path("id").asLong());
        Player emptyBlack = byId.get(nobody.path("black").path("id").asLong());
        assertThat(standing(d, emptyWhite).path("points").asDouble()).isZero();
        assertThat(standing(d, emptyBlack).path("points").asDouble()).isZero();
        assertThat(standing(d, emptyBlack).path("losses").asInt()).isEqualTo(1);
        assertThat(d.path("summary").path("onlineRound").asInt()).as("the round goes on").isEqualTo(2);
        assertThat(jdbc.queryForObject("select count(*) from games", Integer.class)).isZero();
    }

    @Test
    void blackWhoNeverAnswersTheFirstMoveLosesByForfeit() {
        long id = create(alice, "ROUND_ROBIN", dailySettings(1), alice, bob, carol);
        long gameId = gameOf(round(start(alice, id), 1).getFirst());
        JsonNode g = game(admin, gameId);
        move(white(g), gameId, "d2d4");
        jdbc.update("update online_games set turn_started_at = turn_started_at - interval '25 hours' where id = ?", gameId);
        JsonNode after = game(admin, gameId); // reading it ends it
        assertThat(after.path("result").asString()).isEqualTo("WHITE_WIN");
        assertThat(after.path("endReason").asString()).isEqualTo("FORFEIT");
        assertThat(round(detail(admin, id), 1).getFirst().path("forfeit").asString()).isEqualTo("BLACK");
    }

    @Test
    void resigningBeforeMovingLosesInATournamentInsteadOfCallingItOff() {
        long id = create(alice, "ROUND_ROBIN", liveSettings(180, 0), alice, bob, carol);
        JsonNode m = round(start(alice, id), 1).getFirst();
        long gameId = gameOf(m);
        Player w = byId.get(m.path("white").path("id").asLong());
        JsonNode g = w.api().post("/api/online/games/" + gameId + "/resign").json();
        assertThat(g.path("status").asString()).isEqualTo("FINISHED");
        assertThat(g.path("result").asString()).isEqualTo("BLACK_WIN");
        assertThat(g.path("gameId").isNull()).as("nothing played, nothing rated").isTrue();
        assertThat(round(detail(admin, id), 1).getFirst().path("result").asString()).isEqualTo("BLACK_WIN");
    }

    // ---- withdrawing ------------------------------------------------------------------------------------------

    @Test
    void withdrawingLosesTheGameBeingPlayedAndForfeitsTheRest() {
        long id = create(alice, "ROUND_ROBIN", liveSettings(300, 0), alice, bob, carol, dave);
        JsonNode started = start(alice, id);
        JsonNode m = round(started, 1).stream().filter(x -> x.path("white").path("id").asLong() == carol.id()
                || x.path("black").path("id").asLong() == carol.id()).findFirst().orElseThrow();
        long gameId = gameOf(m);
        openGame(gameId);
        assertThat(detail(carol, id).path("canWithdraw").asBoolean()).isTrue();
        assertThat(detail(admin, id).path("canWithdraw").asBoolean()).as("not playing").isFalse();

        // Someone else can't withdraw Carol; she can
        Response notYours = bob.api().post("/api/tournaments/" + id + "/withdraw", Map.of("playerId", carol.id()));
        assertThat(notYours.status()).isEqualTo(403);
        JsonNode after = carol.api().post("/api/tournaments/" + id + "/withdraw").json();
        assertThat(after.path("canWithdraw").asBoolean()).isFalse();
        assertThat(after.path("participants").findValues("withdrawn").stream().filter(JsonNode::asBoolean).count()).isEqualTo(1);
        assertThat(carol.api().post("/api/tournaments/" + id + "/withdraw").code()).isEqualTo("tournament.already_withdrawn");

        JsonNode g = game(admin, gameId);
        assertThat(g.path("status").asString()).isEqualTo("FINISHED");
        assertThat(g.path("endReason").asString()).isEqualTo("WITHDREW");
        assertThat(g.path("gameId").isNull()).as("both had moved: rated").isFalse();
        boolean carolWhite = g.path("white").path("id").asLong() == carol.id();
        assertThat(g.path("result").asString()).isEqualTo(carolWhite ? "BLACK_WIN" : "WHITE_WIN");

        // Every later pairing of hers is lost by forfeit at once
        for (JsonNode x : allMatches(after)) {
            boolean hers = x.path("white").path("id").asLong() == carol.id() || x.path("black").path("id").asLong() == carol.id();
            if (hers && x.path("round").asInt() > 1) {
                assertThat(x.path("status").asString()).isEqualTo("COMPLETED");
                assertThat(x.path("forfeit").asString()).isEqualTo(x.path("white").path("id").asLong() == carol.id() ? "WHITE" : "BLACK");
            }
        }
        JsonNode table = detail(admin, id);
        assertThat(standing(table, carol).path("withdrawn").asBoolean()).isTrue();
        assertThat(standing(table, carol).path("points").asDouble()).isZero();

        // The organiser withdraws someone else; the tournament plays on without them
        assertThat(alice.api().post("/api/tournaments/" + id + "/withdraw", Map.of("playerId", dave.id())).status()).isEqualTo(200);
        for (int guard = 0; guard < 6; guard++) {
            JsonNode d = detail(admin, id);
            if (d.path("summary").path("status").asString().equals("COMPLETED")) {
                break;
            }
            for (JsonNode x : round(d, d.path("summary").path("onlineRound").asInt())) {
                if (x.path("online").path("status").asString().equals("ACTIVE")) {
                    decide(gameOf(x), "WHITE");
                }
            }
        }
        JsonNode done = detail(admin, id);
        assertThat(done.path("summary").path("status").asString()).isEqualTo("COMPLETED");
        assertThat(Set.of(alice.id(), bob.id())).contains(done.path("summary").path("winner").path("id").asLong());
    }

    @Test
    void aWithdrawnPlayerIsntPairedAgainInASwiss() {
        Map<String, Object> settings = liveSettings(180, 0);
        settings.put("rounds", 3);
        long id = create(alice, "SWISS", settings, alice, bob, carol, dave);
        List<JsonNode> r1 = round(start(alice, id), 1);
        decide(gameOf(r1.get(0)), "WHITE");
        Player leaving = byId.get(r1.get(1).path("white").path("id").asLong());
        assertThat(leaving.api().post("/api/tournaments/" + id + "/withdraw").status()).isEqualTo(200);
        JsonNode d = detail(admin, id);
        assertThat(d.path("summary").path("onlineRound").asInt()).isEqualTo(2);
        assertThat(round(d, 1).get(1).path("forfeit").asString()).isEqualTo("WHITE");
        for (JsonNode m : allMatches(d)) {
            if (m.path("round").asInt() == 2) {
                assertThat(m.path("white").path("id").asLong()).isNotEqualTo(leaving.id());
                assertThat(m.path("black").path("id").asLong()).isNotEqualTo(leaving.id());
            }
        }
        assertThat(round(d, 2)).as("three left: one game and a bye").hasSize(1);
    }

    // ---- the organiser starts rounds -------------------------------------------------------------------------

    @Test
    void withAutoAdvanceOffTheOrganiserStartsTheNextRound() {
        Map<String, Object> settings = liveSettings(600, 5);
        settings.put("rounds", 2);
        settings.put("autoAdvance", false);
        long id = create(alice, "SWISS", settings, alice, bob, carol, dave);
        List<JsonNode> r1 = round(start(alice, id), 1);
        assertThat(alice.api().post("/api/tournaments/" + id + "/next-round").code()).isEqualTo("tournament.round_not_finished");
        decide(gameOf(r1.get(0)), "WHITE");
        decide(gameOf(r1.get(1)), "DRAW");

        JsonNode waiting = detail(alice, id);
        assertThat(waiting.path("summary").path("onlineRound").asInt()).isEqualTo(1);
        assertThat(round(waiting, 2)).as("not paired yet").isEmpty();
        assertThat(waiting.path("canStartNextRound").asBoolean()).isTrue();
        assertThat(waiting.path("nextRound").asInt()).isEqualTo(2);
        assertThat(detail(bob, id).path("canStartNextRound").asBoolean()).isFalse();
        assertThat(bob.api().post("/api/tournaments/" + id + "/next-round").status()).isEqualTo(403);

        JsonNode next = alice.api().post("/api/tournaments/" + id + "/next-round").json();
        assertThat(next.path("summary").path("onlineRound").asInt()).isEqualTo(2);
        assertThat(round(next, 2)).hasSize(2);
        assertThat(activeGames(id)).isEqualTo(2);
        assertThat(next.path("canStartNextRound").asBoolean()).isFalse();

        // After the last round the tournament finishes by itself
        for (JsonNode m : round(next, 2)) {
            decide(gameOf(m), "BLACK");
        }
        assertThat(detail(alice, id).path("summary").path("status").asString()).isEqualTo("COMPLETED");
    }

    // ---- races and crashes ------------------------------------------------------------------------------------

    @Test
    void twoGamesEndingAtTheSameMomentStartTheNextRoundOnce() {
        Map<String, Object> settings = liveSettings(180, 2);
        settings.put("rounds", 3);
        long id = create(alice, "SWISS", settings, alice, bob, carol, dave);
        List<JsonNode> r1 = round(start(alice, id), 1);
        long a = gameOf(r1.get(0));
        long b = gameOf(r1.get(1));
        openGame(a);
        openGame(b);
        Player loserA = byId.get(r1.get(0).path("white").path("id").asLong());
        Player loserB = byId.get(r1.get(1).path("black").path("id").asLong());
        List<Response> rs = Race.run(() -> loserA.api().post("/api/online/games/" + a + "/resign"),
                () -> loserB.api().post("/api/online/games/" + b + "/resign"));
        assertThat(Race.count(rs, 200)).as("%s", rs).isEqualTo(2);

        JsonNode d = detail(admin, id);
        assertThat(d.path("summary").path("onlineRound").asInt()).isEqualTo(2);
        assertThat(round(d, 2)).hasSize(2);
        assertThat(jdbc.queryForObject("select count(*) from tournament_matches where tournament_id = ? and round_number = 2",
                Integer.class, id)).isEqualTo(2);
        assertThat(activeGames(id)).isEqualTo(2);
    }

    @Test
    void theSweepRecordsAGameWhoseResultWasLostAndStartsTheNextRound() {
        Map<String, Object> settings = dailySettings(2);
        settings.put("rounds", 2);
        long id = create(alice, "SWISS", settings, alice, bob, carol, dave);
        List<JsonNode> r1 = round(start(alice, id), 1);
        decide(gameOf(r1.get(0)), "WHITE");
        // The other game ended, but the server went down before its result reached the tournament
        long lost = gameOf(r1.get(1));
        jdbc.update("update online_games set status = 'FINISHED', result = 'BLACK_WIN', end_reason = 'RESIGNATION', "
                + "ended_at = now() where id = ?", lost);
        long lostMatch = r1.get(1).path("id").asLong();
        assertThat(jdbc.queryForObject("select status from tournament_matches where id = ?", String.class, lostMatch)).isEqualTo("READY");

        assertThat(tournamentService.sweepOnline(Instant.now())).isEqualTo(1);
        JsonNode d = detail(admin, id);
        assertThat(round(d, 1).get(1).path("result").asString()).isEqualTo("BLACK_WIN");
        assertThat(d.path("summary").path("onlineRound").asInt()).isEqualTo(2);
        assertThat(activeGames(id)).isEqualTo(2);

        // A pairing of the round that lost its game gets a new one
        long gone = gameOf(round(d, 2).getFirst());
        jdbc.update("delete from online_games where id = ?", gone);
        assertThat(tournamentService.sweepOnline(Instant.now())).isEqualTo(1);
        assertThat(activeGames(id)).isEqualTo(2);
        assertThat(tournamentService.sweepOnline(Instant.now())).as("nothing left to do").isZero();
    }

    @Test
    void aClockTournamentCanStartByItselfAtItsStartTime() {
        Map<String, Object> settings = liveSettings(300, 3);
        Instant at = Instant.now().plus(2, ChronoUnit.HOURS).truncatedTo(ChronoUnit.MINUTES);
        settings.put("startsAt", at.toString());
        settings.put("autoStart", true);
        long id = create(alice, "ROUND_ROBIN", settings, alice, bob, carol);
        JsonNode s = detail(alice, id).path("summary");
        assertThat(Instant.parse(s.path("startsAt").asString())).isEqualTo(at);
        assertThat(s.path("autoStart").asBoolean()).isTrue();

        assertThat(tournamentService.sweepOnline(Instant.now())).as("not yet").isZero();
        assertThat(tournamentService.sweepOnline(at.plusSeconds(1))).isEqualTo(1);
        JsonNode d = detail(bob, id);
        assertThat(d.path("summary").path("status").asString()).isEqualTo("IN_PROGRESS");
        assertThat(activeGames(id)).isEqualTo(1);
    }

    @Test
    void aTournamentWithTooFewPlayersAtItsStartTimeWaitsForTheOrganiser() {
        Map<String, Object> settings = liveSettings(300, 3);
        Instant at = Instant.now().plus(1, ChronoUnit.HOURS);
        settings.put("startsAt", at.toString());
        settings.put("autoStart", true);
        long id = create(alice, "ROUND_ROBIN", settings, alice, bob);
        assertThat(tournamentService.sweepOnline(at.plusSeconds(60))).isZero();
        assertThat(detail(alice, id).path("summary").path("status").asString()).isEqualTo("REGISTRATION");
    }

    // ---- rules for creating, authorisation, cancelling -------------------------------------------------------

    @Test
    void theClockAndTheStartTimeAreChecked() {
        assertThat(tryCreate(alice, "SWISS", Map.of("mode", "ONLINE"), alice, bob, carol).code()).isEqualTo("tournament.bad_time_control");
        assertThat(tryCreate(alice, "SWISS", liveSettings(10, 0), alice, bob, carol).code()).isEqualTo("tournament.bad_time_control");
        assertThat(tryCreate(alice, "SWISS", dailySettings(30), alice, bob, carol).code()).isEqualTo("tournament.bad_time_control");

        Map<String, Object> daily = dailySettings(3);
        daily.put("startsAt", Instant.now().plus(1, ChronoUnit.DAYS).toString());
        assertThat(tryCreate(alice, "SWISS", daily, alice, bob, carol).code()).isEqualTo("tournament.start_time_live_only");
        Map<String, Object> past = liveSettings(300, 0);
        past.put("startsAt", Instant.now().minus(1, ChronoUnit.HOURS).toString());
        assertThat(tryCreate(alice, "SWISS", past, alice, bob, carol).code()).isEqualTo("tournament.start_in_past");
        Map<String, Object> noTime = liveSettings(300, 0);
        noTime.put("autoStart", true);
        assertThat(tryCreate(alice, "SWISS", noTime, alice, bob, carol).code()).isEqualTo("tournament.auto_start_needs_time");
    }

    @Test
    void onlyTheOrganiserOrAnAdminStartsAndCancelsAndCancellingCallsOffTheGames() {
        long id = create(alice, "ROUND_ROBIN", liveSettings(300, 3), alice, bob, carol, dave);
        assertThat(bob.api().post("/api/tournaments/" + id + "/start").status()).isEqualTo(403);
        List<JsonNode> r1 = round(start(alice, id), 1);
        assertThat(activeGames(id)).isEqualTo(2);
        assertThat(bob.api().post("/api/tournaments/" + id + "/cancel").status()).isEqualTo(403);
        JsonNode cancelled = admin.api().post("/api/tournaments/" + id + "/cancel").json();
        assertThat(cancelled.path("summary").path("status").asString()).isEqualTo("CANCELLED");
        assertThat(activeGames(id)).isZero();
        assertThat(game(admin, gameOf(r1.getFirst())).path("status").asString()).isEqualTo("ABORTED");
        assertThat(bob.api().post("/api/tournaments/" + id + "/withdraw").code()).isEqualTo("tournament.wrong_status");
    }

    @Test
    void overTheBoardTournamentsAreUnchanged() {
        Map<String, Object> body = new HashMap<>();
        body.put("name", "Klubbmesterskapet");
        body.put("format", "ROUND_ROBIN");
        body.put("participantIds", List.of(alice.id(), bob.id(), carol.id()));
        JsonNode created = alice.api().post("/api/tournaments", body).json();
        assertThat(created.path("summary").path("mode").asString()).isEqualTo("OTB");
        assertThat(created.path("summary").path("timeControl").isNull()).isTrue();
        assertThat(created.path("summary").path("rated").asBoolean()).isFalse();
        long id = created.path("summary").path("id").asLong();
        JsonNode started = start(alice, id);
        assertThat(started.path("summary").path("onlineRound").isNull()).isTrue();
        assertThat(allMatches(started).stream().allMatch(m -> m.path("status").asString().equals("READY"))).as("all playable").isTrue();
        assertThat(jdbc.queryForObject("select count(*) from online_games", Integer.class)).isZero();
        assertThat(alice.api().get("/api/tournaments/matches/mine").json()).hasSize(2);
        assertThat(alice.api().post("/api/tournaments/" + id + "/next-round").code()).isEqualTo("tournament.not_online");
        assertThat(alice.api().post("/api/tournaments/" + id + "/withdraw").code()).isEqualTo("tournament.not_online");
    }

    // ---- everything online games have ------------------------------------------------------------------------

    @Test
    void tournamentGamesAreWatchedAndLockTheEngineLikeAnyOtherGame() {
        long id = create(alice, "ROUND_ROBIN", liveSettings(300, 3), alice, bob, carol);
        long gameId = gameOf(round(start(alice, id), 1).getFirst());
        JsonNode watch = dave.api().get("/api/online/watch").json();
        JsonNode card = watch.path("live").get(0);
        assertThat(card.path("id").asLong()).isEqualTo(gameId);
        assertThat(card.path("tournament").path("name").asString()).isEqualTo("Julecupen");
        assertThat(card.path("tournament").path("round").asInt()).isEqualTo(1);

        JsonNode g = game(admin, gameId);
        String[] moves = {"e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "g8f6", "d2d3", "f8c5"};
        for (int i = 0; i < moves.length; i++) {
            move(i % 2 == 0 ? white(g) : black(g), gameId, moves[i]);
        }
        assertThat(dave.api().get("/api/online/locked-positions").json().path("keys")).isNotEmpty();
        // The game page for a spectator, and the chat for the players
        JsonNode said = white(g).api().post("/api/online/games/" + gameId + "/chat", Map.of("text", "lykke til")).json();
        assertThat(said.path("chat")).hasSize(1);
        assertThat(game(dave, gameId).path("tournament").path("id").asLong()).isEqualTo(id);
    }

    @Test
    void theDetailHasEverythingALiveCardNeeds() {
        Map<String, Object> settings = dailySettings(3);
        long id = create(alice, "ROUND_ROBIN", settings, alice, bob, carol, dave);
        JsonNode d = start(alice, id);
        JsonNode m = round(d, 1).getFirst();
        JsonNode card = m.path("online");
        assertThat(card.path("id").asLong()).isEqualTo(m.path("onlineGameId").asLong());
        assertThat(card.path("turn").asString()).isEqualTo("WHITE");
        assertThat(card.path("plies").asInt()).isZero();
        assertThat(card.path("clock").path("firstMoveBy").isNull()).isFalse();
        assertThat(card.path("number").asInt()).isEqualTo(1);
        assertThat(m.path("white").path("rating").asInt()).as("online rating").isEqualTo(1500);
        assertThat(d.path("participants").get(0).path("withdrawn").asBoolean()).isFalse();
        Set<Long> playing = new HashSet<>();
        for (JsonNode x : round(d, 1)) {
            playing.add(x.path("white").path("id").asLong());
            playing.add(x.path("black").path("id").asLong());
        }
        assertThat(playing).hasSize(4);
    }

    // ---- review fixes ---------------------------------------------------------------------------------------

    /** Ends the game in another thread (as another request would) and waits for it. */
    void concurrently(Runnable r) {
        Thread t = new Thread(r);
        t.start();
        try {
            t.join(30_000);
        } catch (InterruptedException e) {
            throw new IllegalStateException(e);
        }
    }

    @Test
    void cancellingWhileTheLastGameOfARoundEndsCallsOffTheNewRoundsGamesToo() {
        Map<String, Object> settings = liveSettings(180, 2);
        settings.put("rounds", 2);
        long id = create(alice, "SWISS", settings, alice, bob, carol, dave);
        List<JsonNode> r1 = round(start(alice, id), 1);
        decide(gameOf(r1.get(0)), "WHITE");
        long last = gameOf(r1.get(1));
        openGame(last);
        Player loser = byId.get(r1.get(1).path("white").path("id").asLong());
        // Between the cancel reading the games and locking them, the round's last game ends and round 2 starts
        java.util.concurrent.atomic.AtomicBoolean once = new java.util.concurrent.atomic.AtomicBoolean();
        online.afterReadingTournamentGames(() -> {
            if (once.compareAndSet(false, true)) {
                concurrently(() -> assertThat(loser.api().post("/api/online/games/" + last + "/resign").status()).isEqualTo(200));
            }
        });
        try {
            JsonNode cancelled = alice.api().post("/api/tournaments/" + id + "/cancel").json();
            assertThat(cancelled.path("summary").path("status").asString()).isEqualTo("CANCELLED");
        } finally {
            online.afterReadingTournamentGames(null);
        }
        assertThat(once.get()).isTrue();
        assertThat(jdbc.queryForObject("select count(*) from tournament_matches where tournament_id = ? and round_number = 2",
                Integer.class, id)).as("round 2 did start").isEqualTo(2);
        assertThat(activeGames(id)).as("and its games were called off").isZero();
        assertThat(jdbc.queryForObject("select count(*) from online_games g join tournament_matches m on m.id = g.tournament_match_id "
                + "where m.tournament_id = ? and m.round_number = 2 and g.status = 'ABORTED'", Integer.class, id)).isEqualTo(2);
    }

    @Test
    void withdrawingWhileANewRoundStartsLosesTheNewGame() {
        Map<String, Object> settings = liveSettings(180, 2);
        settings.put("rounds", 2);
        long id = create(alice, "SWISS", settings, alice, bob, carol, dave);
        List<JsonNode> r1 = round(start(alice, id), 1);
        // The leaver's own game is over; the other game of the round ends while they withdraw
        decide(gameOf(r1.get(0)), "WHITE");
        Player leaving = byId.get(r1.get(0).path("white").path("id").asLong());
        long other = gameOf(r1.get(1));
        openGame(other);
        Player loser = byId.get(r1.get(1).path("black").path("id").asLong());
        java.util.concurrent.atomic.AtomicBoolean once = new java.util.concurrent.atomic.AtomicBoolean();
        online.afterReadingTournamentGames(() -> {
            if (once.compareAndSet(false, true)) {
                concurrently(() -> assertThat(loser.api().post("/api/online/games/" + other + "/resign").status()).isEqualTo(200));
            }
        });
        try {
            assertThat(leaving.api().post("/api/tournaments/" + id + "/withdraw").status()).isEqualTo(200);
        } finally {
            online.afterReadingTournamentGames(null);
        }
        JsonNode d = detail(admin, id);
        JsonNode theirs = round(d, 2).stream().filter(m -> m.path("white").path("id").asLong() == leaving.id()
                || m.path("black").path("id").asLong() == leaving.id()).findFirst().orElseThrow();
        JsonNode g = game(admin, gameOf(theirs));
        assertThat(g.path("status").asString()).as("the new round's game is lost, not left running").isEqualTo("FINISHED");
        assertThat(g.path("endReason").asString()).isEqualTo("WITHDREW");
        boolean white = theirs.path("white").path("id").asLong() == leaving.id();
        assertThat(theirs.path("forfeit").asString()).as("lost by the leaver alone").isEqualTo(white ? "WHITE" : "BLACK");
        assertThat(theirs.path("winner").path("id").asLong()).isNotEqualTo(leaving.id());
    }

    @Test
    void anAutoStartThatMissedItsTimeByMoreThanAQuarterOfAnHourIsLeftToTheOrganiser() {
        Map<String, Object> settings = liveSettings(300, 3);
        Instant at = Instant.now().plus(2, ChronoUnit.HOURS).truncatedTo(ChronoUnit.MINUTES);
        settings.put("startsAt", at.toString());
        settings.put("autoStart", true);
        long id = create(alice, "ROUND_ROBIN", settings, alice, bob, carol);
        // Within the grace window it still starts by itself
        long early = create(alice, "ROUND_ROBIN", settings, alice, bob, carol);
        assertThat(tournamentService.sweepOnline(at.plus(TournamentService.AUTO_START_GRACE).minusSeconds(30))).isEqualTo(2);
        assertThat(detail(alice, early).path("summary").path("status").asString()).isEqualTo("IN_PROGRESS");
        assertThat(detail(alice, id).path("summary").path("status").asString()).isEqualTo("IN_PROGRESS");

        long late = create(alice, "ROUND_ROBIN", settings, alice, bob, carol);
        assertThat(tournamentService.sweepOnline(at.plus(TournamentService.AUTO_START_GRACE).plusSeconds(60))).isEqualTo(1);
        JsonNode s = detail(alice, late).path("summary");
        assertThat(s.path("status").asString()).isEqualTo("REGISTRATION");
        assertThat(s.path("autoStart").asBoolean()).as("no longer starts by itself").isFalse();
        assertThat(tournamentService.sweepOnline(at.plus(1, ChronoUnit.DAYS))).isZero();
        assertThat(detail(alice, late).path("summary").path("status").asString()).isEqualTo("REGISTRATION");
    }

    @Test
    void oneGameThatCantBeSettledDoesntStopTheOthersOrBreakThePages() {
        long id = create(alice, "ROUND_ROBIN", liveSettings(180, 0), alice, bob, carol, dave);
        List<JsonNode> r1 = round(start(alice, id), 1);
        long broken = gameOf(r1.get(0));
        long fine = gameOf(r1.get(1));
        firstMoveMissed(broken);
        firstMoveMissed(fine);
        jdbc.execute("create or replace function tf_test_refuse() returns trigger language plpgsql as "
                + "$$ begin raise exception 'refused for the test'; end $$");
        jdbc.execute("create trigger tf_test_refuse before update on online_games for each row when (old.id = " + broken
                + ") execute function tf_test_refuse()");
        try {
            assertThat(dave.api().get("/api/online").status()).isEqualTo(200);
            assertThat(game(admin, fine).path("status").asString()).as("the other game was settled").isNotEqualTo("ACTIVE");
            assertThat(alice.api().get("/api/tournaments/" + id).status()).isEqualTo(200);
            online.scheduledSweep(); // doesn't throw either
        } finally {
            jdbc.execute("drop trigger if exists tf_test_refuse on online_games");
            jdbc.execute("drop function if exists tf_test_refuse()");
        }
    }

    @Test
    void openingTheGameAfterWhitesWindowDoesntCountAsShowingUp() {
        Map<String, Object> settings = liveSettings(180, 2);
        settings.put("rounds", 2);
        long id = create(alice, "SWISS", settings, alice, bob, carol, dave);
        JsonNode m = round(start(alice, id), 1).getFirst();
        long gameId = gameOf(m);
        Player blackPlayer = byId.get(m.path("black").path("id").asLong());
        firstMoveMissed(gameId);
        // Black only looks once White's time is up: neither was there in time
        JsonNode g = game(blackPlayer, gameId);
        assertThat(g.path("status").asString()).isEqualTo("ABORTED");
        assertThat(g.path("endReason").asString()).isEqualTo("FORFEIT");
        assertThat(round(detail(admin, id), 1).getFirst().path("forfeit").asString()).isEqualTo("BOTH");
    }

    @Test
    void aKnockoutGameCalledOffWithoutAResultIsReplayedAsTheSameGameNumber() {
        long id = create(alice, "SINGLE_ELIMINATION", liveSettings(300, 3), alice, bob, carol, dave);
        JsonNode m = round(start(alice, id), 1).getFirst();
        long first = gameOf(m);
        jdbc.update("update online_games set status = 'ABORTED', ended_at = now() where id = ?", first);
        tournamentService.sweepOnline(Instant.now());
        long again = gameOf(round(detail(admin, id), 1).getFirst());
        assertThat(again).isNotEqualTo(first);
        JsonNode g = game(admin, again);
        assertThat(g.path("tournament").path("game").asInt()).as("not a replay after a draw").isEqualTo(1);
        decide(again, "DRAW");
        JsonNode replay = game(admin, gameOf(round(detail(admin, id), 1).getFirst()));
        assertThat(replay.path("tournament").path("game").asInt()).isEqualTo(2);
        assertThat(replay.path("tournament").path("armageddon").asBoolean()).isFalse();
        assertThat(round(detail(admin, id), 1).getFirst().path("online").path("number").asInt()).isEqualTo(2);
    }

    @Test
    void aTournamentGameCantBeDrawnBeforeBothHaveMoved() {
        long id = create(alice, "ROUND_ROBIN", liveSettings(180, 2), alice, bob, carol);
        long gameId = gameOf(round(start(alice, id), 1).getFirst());
        JsonNode g = game(admin, gameId);
        Response early = white(g).api().post("/api/online/games/" + gameId + "/offer-draw");
        assertThat(early.status()).isEqualTo(409);
        assertThat(early.code()).isEqualTo("online.draw_too_early");
        move(white(g), gameId, "e2e4");
        assertThat(black(g).api().post("/api/online/games/" + gameId + "/offer-draw").code()).isEqualTo("online.draw_too_early");
        move(black(g), gameId, "e7e5");
        assertThat(white(g).api().post("/api/online/games/" + gameId + "/offer-draw").status()).isEqualTo(200);
        assertThat(black(g).api().post("/api/online/games/" + gameId + "/accept-draw").json().path("result").asString()).isEqualTo("DRAW");
    }

    // ---- players whose account is disabled or deleted ------------------------------------------------------

    JsonNode participant(JsonNode detail, Player p) {
        for (JsonNode x : detail.path("participants")) {
            if (x.path("player").path("id").asLong() == p.id()) {
                return x;
            }
        }
        return null;
    }

    static JsonNode pairingOf(JsonNode detail, int round, Player p) {
        return round(detail, round).stream()
                .filter(m -> m.path("white").path("id").asLong() == p.id() || m.path("black").path("id").asLong() == p.id())
                .findFirst().orElseThrow();
    }

    void assertLostByLeaving(JsonNode match, Player gone) {
        boolean white = match.path("white").path("id").asLong() == gone.id();
        assertThat(match.path("status").asString()).isEqualTo("COMPLETED");
        assertThat(match.path("result").asString()).isEqualTo(white ? "BLACK_WIN" : "WHITE_WIN");
    }

    @Test
    void someoneWhoDeletesTheirAccountIsWithdrawnAndTheOpponentWinsAtOnce() {
        long id = create(alice, "SWISS", dailySettings(3), alice, bob, carol, dave);
        JsonNode started = start(alice, id);
        long theirGame = gameOf(pairingOf(started, 1, bob));

        assertThat(bob.api().post("/api/users/me/delete", Map.of("password", PASSWORD)).status()).isEqualTo(204);

        JsonNode after = detail(alice, id);
        assertThat(participant(after, bob).path("withdrawn").asBoolean()).isTrue();
        assertLostByLeaving(pairingOf(after, 1, bob), bob);
        assertThat(game(admin, theirGame).path("endReason").asString()).isEqualTo("WITHDREW");
        // The sweep doesn't start another game against someone who's gone
        assertThat(activeGames(id)).isEqualTo(1);
        online.scheduledSweep();
        assertThat(activeGames(id)).isEqualTo(1);

        // Nor does the next round: three are left, so one of them has a bye
        decide(gameOf(round(after, 1).stream().filter(m -> !m.path("id").equals(pairingOf(after, 1, bob).path("id")))
                .findFirst().orElseThrow()), "WHITE");
        JsonNode second = detail(alice, id);
        assertThat(second.path("summary").path("onlineRound").asInt()).isEqualTo(2);
        assertThat(round(second, 2)).hasSize(1).allSatisfy(m -> assertThat(List.of(m.path("white").path("id").asLong(),
                m.path("black").path("id").asLong())).doesNotContain(bob.id()));
    }

    @Test
    void someoneAnAdminDisablesIsWithdrawnFromEveryRunningOnlineTournament() {
        long robin = create(alice, "ROUND_ROBIN", dailySettings(3), alice, bob, carol, dave);
        long cup = create(alice, "SINGLE_ELIMINATION", dailySettings(3), alice, bob, carol, dave);
        start(alice, robin);
        long cupGame = gameOf(pairingOf(start(alice, cup), 1, bob));
        openGame(cupGame);

        assertThat(admin.api().patch("/api/admin/users/" + bob.id(), Map.of("enabled", false)).status()).isEqualTo(200);

        JsonNode r = detail(alice, robin);
        assertThat(participant(r, bob).path("withdrawn").asBoolean()).isTrue();
        for (int round = 1; round <= 3; round++) {
            assertLostByLeaving(pairingOf(r, round, bob), bob);
        }
        assertThat(activeGames(robin)).isEqualTo(1);
        JsonNode c = detail(alice, cup);
        assertLostByLeaving(pairingOf(c, 1, bob), bob);
        // Both had moved, so the cup game counts like any resigned game
        assertThat(game(admin, cupGame).path("gameId").isNull()).isFalse();
    }

    @Test
    void theSweepWithdrawsSomeoneWhoseWithdrawalNeverHappened() {
        // As if the server stopped between disabling the account and withdrawing them (or it was disabled before this existed)
        long id = create(alice, "ROUND_ROBIN", dailySettings(3), alice, bob, carol, dave);
        start(alice, id);
        jdbc.update("update users set enabled = false where id = ?", bob.id());
        online.scheduledSweep();
        JsonNode after = detail(alice, id);
        assertThat(participant(after, bob).path("withdrawn").asBoolean()).isTrue();
        assertLostByLeaving(pairingOf(after, 1, bob), bob);
    }

    @Test
    void disabledAndDeletedPlayersAreLeftOutWhenATournamentStarts() {
        for (Map<String, Object> settings : List.of(dailySettings(3), Map.<String, Object>of())) {
            Player gone = registerMember(admin, "gone");
            Player off = registerMember(admin, "off");
            long id = create(alice, "ROUND_ROBIN", settings, alice, bob, carol, dave, gone, off);
            assertThat(gone.api().post("/api/users/me/delete", Map.of("password", PASSWORD)).status()).isEqualTo(204);
            assertThat(participant(detail(alice, id), gone)).as("a deleted account leaves at once").isNull();
            admin.api().patch("/api/admin/users/" + off.id(), Map.of("enabled", false));

            JsonNode started = start(alice, id);
            assertThat(participant(started, off)).isNull();
            assertThat(started.path("participants")).hasSize(4);
            assertThat(allMatches(started)).hasSize(6).allSatisfy(m -> assertThat(List.of(m.path("white").path("id").asLong(),
                    m.path("black").path("id").asLong())).doesNotContain(gone.id(), off.id()));
        }
    }

    @Test
    void disabledPlayersDontCountTowardsTheMinimum() {
        Map<String, Object> settings = liveSettings(300, 3);
        settings.put("startsAt", Instant.now().plus(1, ChronoUnit.HOURS).toString());
        settings.put("autoStart", true);
        long id = create(alice, "ROUND_ROBIN", settings, alice, bob, carol);
        admin.api().patch("/api/admin/users/" + bob.id(), Map.of("enabled", false));
        Response r = alice.api().post("/api/tournaments/" + id + "/start");
        assertThat(r.status()).isEqualTo(409);
        assertThat(r.code()).isEqualTo("tournament.min_players");
        assertThat(participant(detail(alice, id), bob)).as("nothing changed").isNotNull();
        jdbc.update("update tournaments set starts_at = now() - interval '1 minute' where id = ?", id);
        assertThat(tournamentService.sweepOnline(Instant.now())).isZero();
        assertThat(detail(alice, id).path("summary").path("status").asString()).isEqualTo("REGISTRATION");
    }

    // ---- seeding --------------------------------------------------------------------------------------------

    @Test
    void onlineTournamentsAreSeededByOnlineRatingAndOthersByTheRatingOverTheBoard() {
        rate(alice, 1800, 1200, 20);
        rate(bob, 1200, 1900, 20);
        rate(carol, 1600, 1500, 0); // hasn't played online: starts from the rating over the board
        rate(dave, 1400, 1500, 20);
        assertThat(seeds(create(alice, "SINGLE_ELIMINATION", dailySettings(3), alice, bob, carol, dave)))
                .containsExactly(bob.id(), carol.id(), dave.id(), alice.id());
        assertThat(seeds(create(alice, "SINGLE_ELIMINATION", Map.of(), alice, bob, carol, dave)))
                .containsExactly(alice.id(), carol.id(), dave.id(), bob.id());
    }

    void rate(Player p, int board, int online, int onlineGames) {
        jdbc.update("update users set rating = ?, online_rating = ?, online_rated_games = ? where id = ?", board, online,
                onlineGames, p.id());
    }

    /** Starts it; the players' ids in seed order. */
    List<Long> seeds(long id) {
        List<Long> out = new ArrayList<>();
        start(alice, id).path("participants").forEach(p -> out.add(p.path("player").path("id").asLong()));
        return out;
    }
}
