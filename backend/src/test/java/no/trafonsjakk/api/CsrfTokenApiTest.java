package no.trafonsjakk.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;
import no.trafonsjakk.support.ApiSession;
import no.trafonsjakk.support.ApiSession.Response;
import no.trafonsjakk.support.IntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * The CSRF token stays the same for the whole session and only changes when someone logs in or out.
 * <p>
 * Regression: Spring Security treated every cookie-authenticated request as a new login (the API is
 * stateless) and replaced the token on every response. A page that polls every second (an online game)
 * then had a new token every second, and a move sent just as a poll answer arrived went out with the
 * old token and was refused ("Økten må fornyes"), so players had to make the move again.
 */
class CsrfTokenApiTest extends IntegrationTest {

    Player admin;

    @BeforeEach
    void setUp() {
        admin = registerAdmin();
    }

    private static String token(ApiSession s) {
        return s.cookie("XSRF-TOKEN").orElseThrow();
    }

    @Test
    void staysTheSameWhileLoggedIn() {
        ApiSession s = admin.api();
        s.get("/api/auth/me");
        String before = token(s);
        for (int i = 0; i < 5; i++) {
            Response r = s.get("/api/online");
            assertThat(r.status()).isEqualTo(200);
            assertThat(r.setCookie("XSRF-TOKEN")).as("a poll must not hand out a new token").isEmpty();
        }
        Response post = s.post("/api/invites");
        assertThat(post.status()).isEqualTo(201);
        assertThat(post.setCookie("XSRF-TOKEN")).isEmpty();
        assertThat(token(s)).isEqualTo(before);
    }

    @Test
    void staysTheSameWhenTheLoginIsRefreshed() {
        ApiSession s = admin.api();
        s.get("/api/auth/me");
        String before = token(s);
        Response refreshed = s.post("/api/auth/refresh");
        assertThat(refreshed.status()).isEqualTo(204);
        assertThat(token(s)).isEqualTo(before);
        // And it still works afterwards
        assertThat(s.post("/api/invites").status()).isEqualTo(201);
    }

    @Test
    void aRequestMadeWithTheTokenFromBeforeOtherRequestsStillWorks() {
        // What a polling page does: read the token, other answers arrive, then the move is sent
        ApiSession s = admin.api();
        s.get("/api/auth/me");
        String read = token(s);
        s.get("/api/online");
        s.get("/api/games/pending");
        Response r = s.postWithCsrfHeader("/api/invites", read);
        assertThat(r.status()).as("%s", r).isEqualTo(201);
    }

    @Test
    void changesWhenSomeoneLogsIn() {
        // A token planted before login (by someone who could set cookies) is worthless afterwards
        ApiSession s = session();
        s.get("/api/auth/csrf");
        String anonymous = token(s);
        Response login = s.post("/api/auth/login", Map.of("username", admin.username(), "password", PASSWORD));
        assertThat(login.status()).isEqualTo(200);
        assertThat(token(s)).isNotEqualTo(anonymous);
        // The old one no longer passes
        assertThat(s.postWithCsrfHeader("/api/invites", anonymous).status()).isEqualTo(403);
        assertThat(s.post("/api/invites").status()).isEqualTo(201);
    }

    @Test
    void changesWhenSomeoneLogsOut() {
        ApiSession s = admin.api();
        s.get("/api/auth/me");
        String before = token(s);
        assertThat(s.post("/api/auth/logout").status()).isEqualTo(204);
        s.get("/api/auth/csrf");
        assertThat(token(s)).isNotEqualTo(before);
    }
}
