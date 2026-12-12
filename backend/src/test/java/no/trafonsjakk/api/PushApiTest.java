package no.trafonsjakk.api;

import static org.assertj.core.api.Assertions.assertThat;

import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import no.trafonsjakk.online.DeadlineReminders;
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

/** Push notifications, with a stand-in push service on this machine that records what it's sent. */
class PushApiTest extends IntegrationTest {

    private static final String[] VAPID = PushTestKeys.vapidPair();
    private static final BlockingQueue<Received> RECEIVED = new LinkedBlockingQueue<>();
    private static final HttpServer SERVICE = start();
    /** Paths that answer 410 Gone (the browser has unsubscribed). */
    private static final String GONE = "/gone/";

    record Received(String path, Map<String, String> headers, byte[] body) {
    }

    private static HttpServer start() {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.createContext("/", exchange -> {
                Map<String, String> h = new java.util.HashMap<>();
                exchange.getRequestHeaders().forEach((k, v) -> h.put(k.toLowerCase(), v.getFirst()));
                RECEIVED.add(new Received(exchange.getRequestURI().getPath(), h, exchange.getRequestBody().readAllBytes()));
                exchange.sendResponseHeaders(exchange.getRequestURI().getPath().startsWith(GONE) ? 410 : 201, -1);
                exchange.close();
            });
            server.start();
            return server;
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    @DynamicPropertySource
    static void push(DynamicPropertyRegistry registry) {
        registry.add("app.push.vapid-public-key", () -> VAPID[0]);
        registry.add("app.push.vapid-private-key", () -> VAPID[1]);
        registry.add("app.push.subject", () -> "mailto:admin@example.org");
        registry.add("app.push.allow-local-endpoints", () -> "true");
    }

    @AfterAll
    static void stop() {
        SERVICE.stop(0);
    }

    Player admin;
    Player alice;
    Player bob;

    @BeforeEach
    void players() {
        admin = registerAdmin();
        alice = registerMember(admin, "alice");
        bob = registerMember(admin, "bob");
        RECEIVED.clear();
    }

    private static String endpoint(String path) {
        return "http://127.0.0.1:" + SERVICE.getAddress().getPort() + path;
    }

    private static Map<String, Object> subscription(String endpoint, PushTestKeys keys) {
        return Map.of("endpoint", endpoint, "keys", Map.of("p256dh", keys.p256dh(), "auth", keys.authKey()));
    }

    private static Received next() throws InterruptedException {
        Received r = RECEIVED.poll(10, TimeUnit.SECONDS);
        assertThat(r).as("a push message").isNotNull();
        return r;
    }

    @Test
    void theOpponentIsAskedToConfirmOnTheirPhone() throws Exception {
        assertThat(bob.api().get("/api/push/key").json().path("publicKey").asString()).isEqualTo(VAPID[0]);
        PushTestKeys phone = new PushTestKeys();
        assertThat(bob.api().post("/api/push/subscriptions", subscription(endpoint("/bob-phone"), phone)).status()).isEqualTo(204);
        assertThat(bob.api().post("/api/push/status", Map.of("endpoint", endpoint("/bob-phone"))).json().path("subscribed").asBoolean()).isTrue();
        assertThat(alice.api().post("/api/push/status", Map.of("endpoint", endpoint("/bob-phone"))).json().path("subscribed").asBoolean()).isFalse();

        long id = alice.api().post("/api/games", game(alice, bob, "WHITE_WIN")).json().path("id").asLong();
        Received r = next();
        assertThat(r.path()).isEqualTo("/bob-phone");
        assertThat(r.headers().get("content-encoding")).isEqualTo("aes128gcm");
        assertThat(r.headers().get("ttl")).isEqualTo("86400");
        String claims = PushTestKeys.verifyVapid(r.headers().get("authorization"), VAPID[0]);
        assertThat(claims).contains("\"aud\":\"http://127.0.0.1:" + SERVICE.getAddress().getPort() + "\"")
                .contains("\"sub\":\"mailto:admin@example.org\"");

        JsonNode message = JsonMapper.builder().build().readTree(phone.decrypt(r.body()));
        assertThat(message.path("title").asString()).isEqualTo("Real " + alice.username() + " registrerte et parti mot deg");
        assertThat(message.path("body").asString()).startsWith("Real " + alice.username() + " vant med hvit (1–0).");
        assertThat(message.path("url").asString()).isEqualTo("/games/" + id);
        assertThat(message.path("tag").asString()).isEqualTo("confirm-" + id);
        assertThat(RECEIVED.poll(500, TimeUnit.MILLISECONDS)).as("nothing to the one who logged it").isNull();
    }

    @Test
    void yourBrowsersAreInYourDataButNotTheirKeys() {
        PushTestKeys keys = new PushTestKeys();
        assertThat(bob.api().post("/api/push/subscriptions", subscription(endpoint("/bob-laptop"), keys)).status()).isEqualTo(204);
        Response export = bob.api().get("/api/users/me/export");
        JsonNode subs = export.json().path("pushSubscriptions");
        assertThat(subs).hasSize(1);
        assertThat(subs.get(0).path("endpoint").asString()).isEqualTo(endpoint("/bob-laptop"));
        assertThat(subs.get(0).path("createdAt").asString()).isNotBlank();
        assertThat(export.body()).doesNotContain(keys.p256dh(), keys.authKey());
        assertThat(alice.api().get("/api/users/me/export").json().path("pushSubscriptions")).isEmpty();
    }

    @Test
    void anAdminLoggingAGameAsksBothPlayers() throws Exception {
        bob.api().post("/api/push/subscriptions", subscription(endpoint("/bob"), new PushTestKeys()));
        alice.api().post("/api/push/subscriptions", subscription(endpoint("/alice"), new PushTestKeys()));
        admin.api().post("/api/games", game(alice, bob, "DRAW"));
        assertThat(java.util.Set.of(next().path(), next().path())).containsExactlyInAnyOrder("/alice", "/bob");
    }

    @Test
    void aBrowserThatIsGoneIsForgotten() throws Exception {
        bob.api().post("/api/push/subscriptions", subscription(endpoint(GONE + "bob"), new PushTestKeys()));
        alice.api().post("/api/games", game(alice, bob, "DRAW"));
        assertThat(next().path()).isEqualTo(GONE + "bob");
        Thread.sleep(300);
        assertThat(bob.api().post("/api/push/status", Map.of("endpoint", endpoint(GONE + "bob"))).json().path("subscribed").asBoolean()).isFalse();
    }

    @Test
    void turningOffAndTestNotifications() throws Exception {
        PushTestKeys laptop = new PushTestKeys();
        Response none = bob.api().post("/api/push/test");
        assertThat(none.status()).isEqualTo(409);
        assertThat(none.code()).isEqualTo("push.not_subscribed");

        bob.api().post("/api/push/subscriptions", subscription(endpoint("/laptop"), laptop));
        Response test = bob.api().post("/api/push/test");
        assertThat(test.json().path("sent").asInt()).isEqualTo(1);
        assertThat(JsonMapper.builder().build().readTree(laptop.decrypt(next().body())).path("title").asString()).isEqualTo("Varsler er på");

        // Someone else can't turn off Bob's browser
        assertThat(alice.api().post("/api/push/subscriptions/remove", Map.of("endpoint", endpoint("/laptop"))).status()).isEqualTo(204);
        assertThat(bob.api().post("/api/push/status", Map.of("endpoint", endpoint("/laptop"))).json().path("subscribed").asBoolean()).isTrue();
        assertThat(bob.api().post("/api/push/subscriptions/remove", Map.of("endpoint", endpoint("/laptop"))).status()).isEqualTo(204);
        alice.api().post("/api/games", game(alice, bob, "DRAW"));
        assertThat(RECEIVED.poll(500, TimeUnit.MILLISECONDS)).isNull();
    }

    @Test
    void onlyRealPushServicesAndRealKeys() {
        PushTestKeys k = new PushTestKeys();
        for (String bad : new String[] {"http://169.254.169.254/latest", "https://example.org/push", "https://fcm.googleapis.com.evil.example/x",
                "https://fcm.googleapis.com:8443/x", "ftp://fcm.googleapis.com/x", "not a url"}) {
            Response r = bob.api().post("/api/push/subscriptions", subscription(bad, k));
            assertThat(r.code()).as(bad).isEqualTo("push.bad_endpoint");
        }
        assertThat(bob.api().post("/api/push/subscriptions", Map.of("endpoint", "https://fcm.googleapis.com/fcm/send/abc",
                "keys", Map.of("p256dh", "AAAA", "auth", k.authKey()))).code()).isEqualTo("push.bad_keys");
        assertThat(bob.api().post("/api/push/subscriptions", Map.of("endpoint", "https://fcm.googleapis.com/fcm/send/abc")).code())
                .isEqualTo("push.bad_keys");
        assertThat(bob.api().post("/api/push/subscriptions", subscription("https://fcm.googleapis.com/fcm/send/abc", k)).status()).isEqualTo(204);
        assertThat(bob.api().post("/api/push/subscriptions", subscription("https://web.push.apple.com/QGx", k)).status()).isEqualTo(204);
        assertThat(bob.api().post("/api/push/subscriptions", subscription("https://updates.push.services.mozilla.com/wpush/v2/x", k)).status()).isEqualTo(204);
    }

    @Test
    void aMemberKeepsAtMostTenBrowsers() throws Exception {
        for (int i = 0; i < 12; i++) {
            bob.api().post("/api/push/subscriptions", subscription(endpoint("/b" + i), new PushTestKeys()));
        }
        assertThat(bob.api().post("/api/push/status", Map.of("endpoint", endpoint("/b0"))).json().path("subscribed").asBoolean()).isFalse();
        assertThat(bob.api().post("/api/push/status", Map.of("endpoint", endpoint("/b11"))).json().path("subscribed").asBoolean()).isTrue();
        assertThat(bob.api().post("/api/push/test").json().path("sent").asInt()).isEqualTo(10);
    }

    @Autowired
    DeadlineReminders reminders;

    @Test
    void aPlayerRunningOutOfTimeInADailyGameIsWarnedEvenWithoutGoogleChat() throws Exception {
        PushTestKeys phone = new PushTestKeys();
        alice.api().post("/api/push/subscriptions", subscription(endpoint("/alice-phone"), phone));
        long challenge = alice.api().post("/api/online/challenges", Map.of("kind", "DAILY", "daysPerMove", 1, "colour", "WHITE",
                "rated", true, "opponentId", bob.id())).json().path("id").asLong();
        long id = bob.api().post("/api/online/challenges/" + challenge + "/accept").json().path("id").asLong();
        alice.api().post("/api/online/games/" + id + "/moves", Map.of("uci", "e2e4", "ply", 0));
        bob.api().post("/api/online/games/" + id + "/moves", Map.of("uci", "e7e5", "ply", 1));
        // Alice's turn, started a week from now at noon: her six hours start the day after at 06:00 UTC
        java.time.Instant start = java.time.Instant.now().plus(7, java.time.temporal.ChronoUnit.DAYS)
                .truncatedTo(java.time.temporal.ChronoUnit.DAYS).plus(12, java.time.temporal.ChronoUnit.HOURS);
        jdbc.update("update online_games set turn_started_at = ? where id = ?", java.sql.Timestamp.from(start), id);
        java.time.Instant deadline = start.plus(1, java.time.temporal.ChronoUnit.DAYS);
        assertThat(reminders.remind(no.trafonsjakk.online.ReminderSchedule.remindAt(deadline, no.trafonsjakk.online.ReminderSchedule.ZONE)))
                .isEqualTo(1);
        JsonNode message;
        do {
            Received r = next();
            assertThat(r.path()).isEqualTo("/alice-phone");
            message = JsonMapper.builder().build().readTree(phone.decrypt(r.body()));
        } while (message.path("title").asString().startsWith("Ditt trekk"));
        assertThat(message.path("title").asString()).startsWith("Under ").endsWith(" igjen på trekket mot Real " + bob.username());
        assertThat(message.path("url").asString()).isEqualTo("/play/" + id);
    }

    @Test
    void deletingTheAccountForgetsItsBrowsers() throws Exception {
        bob.api().post("/api/push/subscriptions", subscription(endpoint("/bob"), new PushTestKeys()));
        assertThat(bob.api().post("/api/users/me/delete", Map.of("password", PASSWORD)).status()).isEqualTo(204);
        Integer left = jdbc.queryForObject("select count(*) from push_subscriptions", Integer.class);
        assertThat(left).isZero();
    }

    @Test
    void bothPlayersAreToldWhenTheirTournamentGameStarts() throws Exception {
        Player carol = registerMember(admin, "carol");
        PushTestKeys alicePhone = new PushTestKeys();
        PushTestKeys bobPhone = new PushTestKeys();
        alice.api().post("/api/push/subscriptions", subscription(endpoint("/alice"), alicePhone));
        bob.api().post("/api/push/subscriptions", subscription(endpoint("/bob"), bobPhone));
        Map<String, Object> body = new java.util.HashMap<>();
        body.put("name", "Julecupen");
        body.put("format", "SINGLE_ELIMINATION");
        body.put("participantIds", java.util.List.of(alice.id(), bob.id()));
        body.put("mode", "ONLINE");
        body.put("kind", "DAILY");
        body.put("daysPerMove", 3);
        long id = alice.api().post("/api/tournaments", body).json().path("summary").path("id").asLong();
        JsonNode started = alice.api().post("/api/tournaments/" + id + "/start").json();
        JsonNode m = started.path("rounds").get(0).path("matches").get(0);
        long gameId = m.path("onlineGameId").asLong();
        boolean aliceWhite = m.path("white").path("id").asLong() == alice.id();

        Map<String, JsonNode> byPath = new java.util.HashMap<>();
        for (int i = 0; i < 2; i++) {
            Received r = next();
            PushTestKeys keys = r.path().equals("/alice") ? alicePhone : bobPhone;
            byPath.put(r.path(), JsonMapper.builder().build().readTree(keys.decrypt(r.body())));
        }
        JsonNode toAlice = byPath.get("/alice");
        assertThat(toAlice.path("title").asString()).isEqualTo("Finalen i Julecupen");
        assertThat(toAlice.path("body").asString()).isEqualTo("Du har " + (aliceWhite ? "hvit" : "svart") + " mot Real "
                + bob.username() + " (3 dager per trekk). Trykk for å spille.");
        assertThat(toAlice.path("url").asString()).isEqualTo("/play/" + gameId);
        assertThat(toAlice.path("tag").asString()).isEqualTo("move-" + gameId);
        assertThat(byPath.get("/bob").path("body").asString()).startsWith("Du har " + (aliceWhite ? "svart" : "hvit"));
        assertThat(carol.id()).isPositive();
    }
}
