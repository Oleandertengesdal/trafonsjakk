package no.trafonsjakk.api;

import static org.assertj.core.api.Assertions.assertThat;

import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import no.trafonsjakk.online.DeadlineReminders;
import no.trafonsjakk.online.DeadlineText;
import no.trafonsjakk.online.ReminderSchedule;
import no.trafonsjakk.push.PushTestKeys;
import no.trafonsjakk.support.ApiSession.Response;
import no.trafonsjakk.support.IntegrationTest;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Reminders when a daily game's move is nearly due, against stand-ins for Google Chat's webhook and a push service.
 * Time is faked: the turn is set to start at a chosen moment a few weeks ahead (so the real minute sweeps leave
 * the game alone) and the reminders are run for chosen moments around its deadline.
 */
class DeadlineReminderApiTest extends IntegrationTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final String[] VAPID = PushTestKeys.vapidPair();
    private static final BlockingQueue<JsonNode> CHAT_RECEIVED = new LinkedBlockingQueue<>();
    private static final BlockingQueue<Pushed> PUSH_RECEIVED = new LinkedBlockingQueue<>();
    private static final HttpServer SERVER = start();

    record Pushed(String path, byte[] body) {
    }

    private static HttpServer start() {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.createContext("/v1/spaces/TEST/messages", exchange -> {
                CHAT_RECEIVED.add(JSON.readTree(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8)));
                exchange.sendResponseHeaders(200, -1);
                exchange.close();
            });
            server.createContext("/push/", exchange -> {
                PUSH_RECEIVED.add(new Pushed(exchange.getRequestURI().getPath(), exchange.getRequestBody().readAllBytes()));
                exchange.sendResponseHeaders(201, -1);
                exchange.close();
            });
            server.start();
            return server;
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    @DynamicPropertySource
    static void config(DynamicPropertyRegistry registry) {
        registry.add("app.google-chat.webhook-url",
                () -> "http://127.0.0.1:" + SERVER.getAddress().getPort() + "/v1/spaces/TEST/messages?key=k&token=t");
        registry.add("app.google-chat.min-interval", () -> "0ms");
        registry.add("app.public-url", () -> "https://sjakk.example");
        registry.add("app.push.vapid-public-key", () -> VAPID[0]);
        registry.add("app.push.vapid-private-key", () -> VAPID[1]);
        registry.add("app.push.subject", () -> "mailto:admin@example.org");
        registry.add("app.push.allow-local-endpoints", () -> "true");
    }

    @AfterAll
    static void stop() {
        SERVER.stop(0);
    }

    @Autowired
    DeadlineReminders reminders;

    Player admin;
    Player alice;
    Player bob;
    PushTestKeys alicePhone;
    PushTestKeys bobPhone;
    /** A day some weeks ahead, in Oslo. */
    LocalDate day;

    @BeforeEach
    void setUp() {
        admin = registerAdmin();
        alice = registerMember(admin, "alice");
        bob = registerMember(admin, "bob");
        alicePhone = subscribe(alice, "/push/alice");
        bobPhone = subscribe(bob, "/push/bob");
        // Clear of summer time changes, so "a day later" is the same time of day
        day = LocalDate.now(ReminderSchedule.ZONE).plusWeeks(3);
        while (!offset(day).equals(offset(day.plusDays(8)))) {
            day = day.plusDays(1);
        }
        CHAT_RECEIVED.clear();
        PUSH_RECEIVED.clear();
    }

    // ---- helpers ------------------------------------------------------------------------------------------

    private PushTestKeys subscribe(Player p, String path) {
        PushTestKeys keys = new PushTestKeys();
        String endpoint = "http://127.0.0.1:" + SERVER.getAddress().getPort() + path;
        Response r = p.api().post("/api/push/subscriptions",
                Map.of("endpoint", endpoint, "keys", Map.of("p256dh", keys.p256dh(), "auth", keys.authKey())));
        assertThat(r.status()).isEqualTo(204);
        return keys;
    }

    private static java.time.ZoneOffset offset(LocalDate d) {
        return ReminderSchedule.ZONE.getRules().getOffset(d.atStartOfDay());
    }

    /** {@code day} plus {@code days}, at {@code time} in Oslo. */
    private Instant at(int days, String time) {
        return ZonedDateTime.of(day.plusDays(days), LocalTime.parse(time), ReminderSchedule.ZONE).toInstant();
    }

    /** A daily game, Alice (White) against Bob. */
    private long dailyGame(int days, boolean rated) {
        Map<String, Object> body = new HashMap<>();
        body.put("kind", "DAILY");
        body.put("daysPerMove", days);
        body.put("colour", "WHITE");
        body.put("rated", rated);
        body.put("opponentId", bob.id());
        Response c = alice.api().post("/api/online/challenges", body);
        assertThat(c.status()).as("challenge: %s", c).isEqualTo(201);
        Response g = bob.api().post("/api/online/challenges/" + c.json().path("id").asLong() + "/accept");
        assertThat(g.status()).as("accept: %s", g).isEqualTo(201);
        return g.json().path("id").asLong();
    }

    private void move(Player who, long id, String uci) {
        int ply = who.api().get("/api/online/games/" + id).json().path("plies").asInt();
        Response r = who.api().post("/api/online/games/" + id + "/moves", Map.of("uci", uci, "ply", ply));
        assertThat(r.status()).as("move %s: %s", uci, r).isEqualTo(200);
    }

    /** As if the side to move had been given its turn at {@code start}. */
    private void turnStarted(long id, Instant start) {
        jdbc.update("update online_games set turn_started_at = ? where id = ?", Timestamp.from(start), id);
    }

    private static JsonNode nextChat() throws InterruptedException {
        JsonNode m = CHAT_RECEIVED.poll(10, TimeUnit.SECONDS);
        assertThat(m).as("a chat message").isNotNull();
        return m;
    }

    /** The next reminder pushed (other notifications, like challenges and "your move", are skipped), and where; or null. */
    private Map.Entry<String, JsonNode> pollPush(long millis) throws Exception {
        long until = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(millis);
        while (true) {
            Pushed p = PUSH_RECEIVED.poll(Math.max(0, until - System.nanoTime()), TimeUnit.NANOSECONDS);
            if (p == null) {
                return null;
            }
            PushTestKeys keys = p.path().endsWith("alice") ? alicePhone : bobPhone;
            JsonNode message = JSON.readTree(keys.decrypt(p.body()));
            if (message.path("title").asString().contains(" igjen på trekket mot ")) {
                return Map.entry(p.path(), message);
            }
        }
    }

    private JsonNode nextPush(String path) throws Exception {
        Map.Entry<String, JsonNode> p = pollPush(10_000);
        assertThat(p).as("a push message").isNotNull();
        assertThat(p.getKey()).isEqualTo(path);
        return p.getValue();
    }

    private void nothingMore() throws Exception {
        assertThat(CHAT_RECEIVED.poll(500, TimeUnit.MILLISECONDS)).as("no more chat messages").isNull();
        assertThat(pollPush(200)).as("no more push messages").isNull();
    }

    private String name(Player p) {
        return "Real " + p.username();
    }

    // ---- tests --------------------------------------------------------------------------------------------

    @Test
    void sixHoursBeforeTheDeadlineTheGroupAndThePlayerAreToldOnce() throws Exception {
        long id = dailyGame(1, true);
        move(alice, id, "e2e4");
        move(bob, id, "e7e5");
        turnStarted(id, at(0, "15:30"));
        Instant deadline = at(1, "15:30");

        assertThat(reminders.remind(at(1, "09:29"))).isZero();
        nothingMore();

        assertThat(reminders.remind(at(1, "09:30:20"))).isEqualTo(1);
        JsonNode chat = nextChat();
        assertThat(chat.path("text").asString()).isEqualTo("⏳ *" + name(alice) + "* har under 6 timer på seg i dagspartiet mot *"
                + name(bob) + "* – trekk innen " + DeadlineText.due(deadline, ReminderSchedule.ZONE) + ", ellers taper "
                + name(alice) + " på tid. <https://sjakk.example/play/" + id + "|Til partiet>");
        assertThat(DeadlineText.due(deadline, ReminderSchedule.ZONE)).startsWith("kl. 15:30 (");
        assertThat(chat.path("thread").path("threadKey").asString()).isEqualTo("online-" + id);
        JsonNode push = nextPush("/push/alice");
        assertThat(push.path("title").asString()).isEqualTo("Under 6 timer igjen på trekket mot " + name(bob));
        assertThat(push.path("body").asString()).isEqualTo("Trekk innen " + DeadlineText.due(deadline, ReminderSchedule.ZONE)
                + ", ellers taper du på tid.");
        assertThat(push.path("url").asString()).isEqualTo("/play/" + id);
        assertThat(push.path("tag").asString()).isEqualTo("move-" + id);
        nothingMore();

        // Not again on later sweeps
        assertThat(reminders.remind(at(1, "09:31"))).isZero();
        assertThat(reminders.remind(at(1, "15:00"))).isZero();
        nothingMore();
        assertThat(jdbc.queryForObject("select reminded_ply from online_games where id = ?", Integer.class, id)).isEqualTo(2);
    }

    @Test
    void afterTheNextMoveItIsTheOpponentsTurnToBeReminded() throws Exception {
        long id = dailyGame(2, false); // casual games too
        move(alice, id, "e2e4");
        move(bob, id, "e7e5");
        turnStarted(id, at(0, "14:00"));
        assertThat(reminders.remind(at(2, "08:30"))).isEqualTo(1);
        assertThat(nextChat().path("text").asString()).startsWith("⏳ *" + name(alice) + "* har under 6 timer");
        nextPush("/push/alice");

        move(alice, id, "g1f3");
        turnStarted(id, at(3, "18:00"));
        assertThat(reminders.remind(at(5, "11:59"))).isZero();
        assertThat(reminders.remind(at(5, "12:00"))).isEqualTo(1);
        JsonNode chat = nextChat();
        assertThat(chat.path("text").asString()).startsWith("⏳ *" + name(bob) + "* har under 6 timer på seg i dagspartiet mot *"
                + name(alice) + "*");
        assertThat(chat.path("thread").path("threadKey").asString()).isEqualTo("online-" + id);
        assertThat(nextPush("/push/bob").path("title").asString()).isEqualTo("Under 6 timer igjen på trekket mot " + name(alice));
        assertThat(reminders.remind(at(5, "13:00"))).isZero();
        nothingMore();
    }

    @Test
    void aSixHourMarkInTheNightIsRemindedAtTenTheEveningBefore() throws Exception {
        long id = dailyGame(1, true);
        move(alice, id, "e2e4");
        move(bob, id, "e7e5");
        turnStarted(id, at(0, "09:00")); // deadline 09:00 tomorrow: six hours before is 03:00
        assertThat(reminders.remind(at(0, "21:59"))).isZero();
        nothingMore();
        assertThat(reminders.remind(at(0, "22:00:30"))).isEqualTo(1);
        assertThat(nextChat().path("text").asString()).contains("har under 11 timer på seg").contains("trekk innen kl. 09:00 (");
        assertThat(nextPush("/push/alice").path("title").asString()).isEqualTo("Under 11 timer igjen på trekket mot " + name(bob));
    }

    @Test
    void aReminderMissedWhileTheServerSleptIsSentWhenItWakesButNotAtNight() throws Exception {
        long late = dailyGame(1, true);
        move(alice, late, "e2e4");
        move(bob, late, "e7e5");
        turnStarted(late, at(0, "16:00")); // reminder due at 10:00 tomorrow
        // Woke up at 13:00: still three hours left
        assertThat(reminders.remind(at(1, "13:00:30"))).isEqualTo(1);
        assertThat(nextChat().path("text").asString()).contains("har under 3 timer på seg");
        nextPush("/push/alice");

        long night = dailyGame(1, true);
        move(alice, night, "d2d4");
        move(bob, night, "d7d5");
        turnStarted(night, at(1, "05:30")); // deadline 05:30, reminder due at 22:00 the evening before
        // Woke up at 01:00: in the night, and the deadline comes before the morning: Alice's phone only
        assertThat(reminders.remind(at(2, "01:00"))).isEqualTo(1);
        assertThat(nextPush("/push/alice").path("title").asString()).isEqualTo("Under 5 timer igjen på trekket mot " + name(bob));
        nothingMore();
        assertThat(reminders.remind(at(2, "07:00"))).isZero();
        nothingMore();
    }

    @Test
    void noReminderOnceTheDeadlineHasPassed() throws Exception {
        long id = dailyGame(1, true);
        move(alice, id, "e2e4");
        move(bob, id, "e7e5");
        turnStarted(id, at(0, "12:00"));
        assertThat(reminders.remind(at(1, "12:00"))).isZero();
        assertThat(reminders.remind(at(1, "14:00"))).isZero();
        nothingMore();
    }

    @Test
    void noReminderForEndedGamesFirstMovesOrClockGames() throws Exception {
        long resigned = dailyGame(1, true);
        move(alice, resigned, "e2e4");
        move(bob, resigned, "e7e5");
        assertThat(alice.api().post("/api/online/games/" + resigned + "/resign").status()).isEqualTo(200);
        turnStarted(resigned, at(0, "12:00"));

        long aborted = dailyGame(1, true);
        assertThat(alice.api().post("/api/online/games/" + aborted + "/abort").status()).isEqualTo(200);
        turnStarted(aborted, at(0, "12:00"));

        // Missing one of the first two moves only calls the game off: no reminder
        long notStarted = dailyGame(1, true);
        move(alice, notStarted, "e2e4");
        turnStarted(notStarted, at(0, "12:00"));

        Map<String, Object> live = new HashMap<>(Map.of("kind", "LIVE", "initialSeconds", 600, "incrementSeconds", 0,
                "colour", "WHITE", "rated", true, "opponentId", bob.id()));
        Response c = alice.api().post("/api/online/challenges", live);
        long clock = bob.api().post("/api/online/challenges/" + c.json().path("id").asLong() + "/accept").json().path("id").asLong();
        move(alice, clock, "e2e4");
        move(bob, clock, "e7e5");
        turnStarted(clock, at(0, "12:00"));

        assertThat(reminders.remind(at(1, "07:00"))).isZero();
        nothingMore();
    }

    @Test
    void twoSweepsAtOnceSendOneReminder() throws Exception {
        long id = dailyGame(1, true);
        move(alice, id, "e2e4");
        move(bob, id, "e7e5");
        turnStarted(id, at(0, "15:30"));
        Instant now = at(1, "10:00");
        int sweeps = 4;
        ExecutorService pool = Executors.newFixedThreadPool(sweeps);
        try {
            CountDownLatch go = new CountDownLatch(1);
            List<Future<Integer>> results = new ArrayList<>();
            for (int i = 0; i < sweeps; i++) {
                results.add(pool.submit(() -> {
                    go.await();
                    return reminders.remind(now);
                }));
            }
            go.countDown();
            int sent = 0;
            for (Future<Integer> f : results) {
                sent += f.get(30, TimeUnit.SECONDS);
            }
            assertThat(sent).isEqualTo(1);
        } finally {
            pool.shutdownNow();
        }
        nextChat();
        nextPush("/push/alice");
        nothingMore();
    }

    @Test
    void theRealSweepLeavesAGameWithTimeLeftAlone() throws Exception {
        long id = dailyGame(3, true);
        move(alice, id, "e2e4");
        move(bob, id, "e7e5");
        reminders.sweep();
        nothingMore();
        assertThat(jdbc.queryForObject("select reminded_ply from online_games where id = ?", Integer.class, id)).isNull();
        assertThat(Duration.between(Instant.now(), Instant.parse(alice.api().get("/api/online/games/" + id).json()
                .path("clock").path("deadline").asString()))).isGreaterThan(Duration.ofDays(2));
    }
}
