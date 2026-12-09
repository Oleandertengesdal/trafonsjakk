package no.trafonsjakk.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import no.trafonsjakk.support.ApiSession.Response;
import no.trafonsjakk.support.IntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

/** "Watch": the online games being played, clock games and daily games apart, as small as the page needs. */
class OnlineWatchApiTest extends IntegrationTest {

    Player admin;
    Player alice;
    Player bob;
    Player carol;
    Player dave;

    @BeforeEach
    void players() {
        admin = registerAdmin();
        alice = registerMember(admin, "alice");
        bob = registerMember(admin, "bob");
        carol = registerMember(admin, "carol");
        dave = registerMember(admin, "dave");
    }

    // ---- helpers ----------------------------------------------------------------------------------------

    static Map<String, Object> live(int initialSeconds, int incrementSeconds) {
        Map<String, Object> m = new HashMap<>();
        m.put("kind", "LIVE");
        m.put("initialSeconds", initialSeconds);
        m.put("incrementSeconds", incrementSeconds);
        m.put("colour", "WHITE");
        m.put("rated", true);
        return m;
    }

    static Map<String, Object> daily(int days) {
        Map<String, Object> m = new HashMap<>();
        m.put("kind", "DAILY");
        m.put("daysPerMove", days);
        m.put("colour", "WHITE");
        m.put("rated", true);
        return m;
    }

    /** {@code white} challenges {@code black}, who accepts. */
    long start(Player white, Player black, Map<String, Object> settings) {
        Map<String, Object> body = new HashMap<>(settings);
        body.put("opponentId", black.id());
        Response c = white.api().post("/api/online/challenges", body);
        assertThat(c.status()).as("challenge: %s", c).isEqualTo(201);
        Response g = black.api().post("/api/online/challenges/" + c.json().path("id").asLong() + "/accept");
        assertThat(g.status()).as("accept: %s", g).isEqualTo(201);
        return g.json().path("id").asLong();
    }

    void move(Player who, long id, String uci) {
        int ply = who.api().get("/api/online/games/" + id).json().path("plies").asInt();
        Response r = who.api().post("/api/online/games/" + id + "/moves", Map.of("uci", uci, "ply", ply));
        assertThat(r.status()).as("move %s: %s", uci, r).isEqualTo(200);
    }

    JsonNode watch(Player who) {
        Response r = who.api().get("/api/online/watch");
        assertThat(r.status()).as("watch: %s", r).isEqualTo(200);
        return r.json();
    }

    static List<Long> ids(JsonNode list) {
        return list.valueStream().map(n -> n.path("id").asLong()).toList();
    }

    void setOnlineRating(Player p, double rating) {
        jdbc.update("update users set online_rating = ? where id = ?", rating, p.id());
    }

    // ---- who may ask ------------------------------------------------------------------------------------

    @Test
    void onlyMembersWhoAreLoggedInCanWatch() {
        assertThat(session().get("/api/online/watch").status()).isEqualTo(401);
        assertThat(carol.api().get("/api/online/watch").status()).isEqualTo(200);
    }

    // ---- what it holds ----------------------------------------------------------------------------------

    @Test
    void clockGamesAndDailyGamesComeApartWithThePositionAndTheClock() {
        long clock = start(alice, bob, live(300, 3));
        move(alice, clock, "e2e4");
        move(bob, clock, "e7e5");
        long corr = start(carol, dave, daily(3));
        move(carol, corr, "d2d4");

        JsonNode w = watch(carol);
        assertThat(ids(w.path("live"))).containsExactly(clock);
        assertThat(ids(w.path("daily"))).containsExactly(corr);
        assertThat(w.path("version").asString()).isNotBlank();

        JsonNode g = w.path("live").get(0);
        assertThat(g.path("white").path("id").asLong()).isEqualTo(alice.id());
        assertThat(g.path("black").path("id").asLong()).isEqualTo(bob.id());
        assertThat(g.path("white").path("realName").asString()).isEqualTo("Real " + alice.username());
        assertThat(g.path("white").has("rating")).isTrue();
        assertThat(g.path("rated").asBoolean()).isTrue();
        assertThat(g.path("timeControl").path("kind").asString()).isEqualTo("LIVE");
        assertThat(g.path("timeControl").path("label").asString()).isEqualTo("5+3");
        assertThat(g.path("plies").asInt()).isEqualTo(2);
        assertThat(g.path("lastMove").asString()).isEqualTo("e7e5");
        assertThat(g.path("fen").asString()).isEqualTo("rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2");
        assertThat(g.path("turn").asString()).isEqualTo("WHITE");
        assertThat(g.path("clock").path("running").asBoolean()).isTrue();
        assertThat(g.path("clock").path("toMove").asString()).isEqualTo("WHITE");
        assertThat(g.path("clock").path("whiteMs").asLong()).isBetween(290_000L, 303_000L);
        assertThat(g.path("clock").path("blackMs").asLong()).isBetween(290_000L, 303_000L);
        assertThat(g.path("clock").path("serverTime").isNull()).isFalse();
        assertThat(g.path("clock").path("firstMoveBy").isNull()).isTrue();
        assertThat(g.path("lastMoveAt").isNull()).isFalse();
        assertThat(g.path("myColour").isNull()).isTrue();

        JsonNode d = w.path("daily").get(0);
        assertThat(d.path("timeControl").path("daysPerMove").asInt()).isEqualTo(3);
        assertThat(d.path("turn").asString()).isEqualTo("BLACK");
        assertThat(d.path("clock").path("deadline").isNull()).isFalse();
    }

    @Test
    void itLeavesOutTheMoveListTheChatAndWhatIsAtStake() {
        long id = start(alice, bob, live(300, 3));
        move(alice, id, "e2e4");
        assertThat(alice.api().post("/api/online/games/" + id + "/chat", Map.of("text", "secret plan")).status()).isEqualTo(200);

        // Not for spectators, and not even for the players: the page doesn't need it
        for (Player who : List.of(carol, alice)) {
            Response r = who.api().get("/api/online/watch");
            JsonNode g = r.json().path("live").get(0);
            assertThat(g.has("moves")).isFalse();
            assertThat(g.has("chat")).isFalse();
            assertThat(g.has("stakes")).isFalse();
            assertThat(g.has("drawOfferBy")).isFalse();
            assertThat(r.body()).doesNotContain("secret plan");
        }
    }

    @Test
    void thePlayersSeeWhichGameIsTheirs() {
        long id = start(alice, bob, live(300, 3));
        assertThat(watch(alice).path("live").get(0).path("myColour").asString()).isEqualTo("WHITE");
        assertThat(watch(bob).path("live").get(0).path("myColour").asString()).isEqualTo("BLACK");
        assertThat(watch(carol).path("live").get(0).path("myColour").isNull()).isTrue();
        assertThat(ids(watch(carol).path("live"))).containsExactly(id);
    }

    @Test
    void finishedAndCancelledGamesAreNotListed() {
        long resigned = start(alice, bob, live(300, 3));
        move(alice, resigned, "e2e4");
        move(bob, resigned, "e7e5");
        assertThat(alice.api().post("/api/online/games/" + resigned + "/resign").status()).isEqualTo(200);

        long aborted = start(alice, bob, live(300, 3));
        assertThat(alice.api().post("/api/online/games/" + aborted + "/abort").status()).isEqualTo(200);

        long daily = start(carol, dave, daily(1));
        assertThat(dave.api().post("/api/online/games/" + daily + "/abort").status()).isEqualTo(200);

        JsonNode w = watch(carol);
        assertThat(w.path("live").isEmpty()).isTrue();
        assertThat(w.path("daily").isEmpty()).isTrue();
    }

    @Test
    void aGameWhoseTimeRanOutEndsInsteadOfBeingListed() {
        long id = start(alice, bob, live(180, 2));
        move(alice, id, "e2e4");
        move(bob, id, "e7e5");
        jdbc.update("update online_games set turn_started_at = turn_started_at - interval '200 seconds' where id = ?", id);

        assertThat(watch(carol).path("live").isEmpty()).isTrue();
        assertThat(jdbc.queryForObject("select status from online_games where id = ?", String.class, id)).isEqualTo("FINISHED");
    }

    @Test
    void theStrongestClockGameComesFirstAndTheLatestDailyMove() {
        long weaker = start(alice, bob, live(300, 3));
        long stronger = start(carol, dave, live(600, 5));
        setOnlineRating(alice, 1400);
        setOnlineRating(bob, 1450);
        setOnlineRating(carol, 1800);
        setOnlineRating(dave, 1750);
        assertThat(ids(watch(alice).path("live"))).containsExactly(stronger, weaker);

        long older = start(alice, carol, daily(3));
        long newer = start(bob, dave, daily(3));
        move(bob, newer, "e2e4");
        move(alice, older, "e2e4"); // the latest move
        assertThat(ids(watch(alice).path("daily"))).containsExactly(older, newer);
    }

    // ---- polling ----------------------------------------------------------------------------------------

    @Test
    void pollingWithTheLatestVersionAnswersNoContentUntilAMove() {
        long id = start(alice, bob, live(300, 3));
        String version = watch(carol).path("version").asString();

        Response same = carol.api().get("/api/online/watch?since=" + version);
        assertThat(same.status()).isEqualTo(204);

        move(alice, id, "e2e4");
        Response changed = carol.api().get("/api/online/watch?since=" + version);
        assertThat(changed.status()).isEqualTo(200);
        assertThat(changed.json().path("version").asString()).isNotEqualTo(version);
        assertThat(changed.json().path("live").get(0).path("plies").asInt()).isEqualTo(1);

        // A new game or one that ends changes it too
        String before = changed.json().path("version").asString();
        long daily = start(carol, dave, daily(3));
        assertThat(carol.api().get("/api/online/watch?since=" + before).status()).isEqualTo(200);
        String withDaily = watch(carol).path("version").asString();
        assertThat(dave.api().post("/api/online/games/" + daily + "/abort").status()).isEqualTo(200);
        assertThat(carol.api().get("/api/online/watch?since=" + withDaily).status()).isEqualTo(200);
    }

    @Test
    void nothingBeingPlayedIsAnEmptyAnswer() {
        JsonNode w = watch(carol);
        assertThat(w.path("live").isEmpty()).isTrue();
        assertThat(w.path("daily").isEmpty()).isTrue();
        assertThat(carol.api().get("/api/online/watch?since=" + w.path("version").asString()).status()).isEqualTo(204);
    }
}
