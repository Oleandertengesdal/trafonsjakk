package no.trafonsjakk.common;

import static org.assertj.core.api.Assertions.assertThat;

import ch.qos.logback.classic.Level;
import jakarta.servlet.RequestDispatcher;
import java.sql.SQLException;
import java.util.HashSet;
import java.util.Set;
import no.trafonsjakk.support.CapturedLog;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.transaction.CannotCreateTransactionException;

class ErrorResponsesTest {

    private static final String REF = "[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}";

    // These tests cause server errors on purpose. The handler logs them with a stack trace, as it should;
    // CapturedLog keeps that out of the build output (where it looked like a failure) and lets us check it.

    @Test
    void anUnexpectedErrorGetsAReferenceAndNothingElse() {
        try (CapturedLog log = CapturedLog.of(GlobalExceptionHandler.class)) {
            ResponseEntity<ProblemDetail> r = GlobalExceptionHandler.serverError(
                    new IllegalStateException("password_hash column is null for kari"), "GET /api/x");
            assertThat(r.getStatusCode().value()).isEqualTo(500);
            ProblemDetail pd = r.getBody();
            String ref = (String) pd.getProperties().get("ref");
            assertThat(pd.getProperties()).containsEntry("code", "server_error");
            assertThat(ref).matches(REF);
            assertThat(pd.getDetail()).endsWith(ref).doesNotContain("password", "kari");

            // The details are in the server log, under the same reference, so the error can be found
            assertThat(log.at(Level.ERROR)).singleElement().satisfies(e -> {
                assertThat(e.getFormattedMessage()).contains("[ref " + ref + "]", "GET /api/x");
                assertThat(e.getThrowableProxy().getClassName()).isEqualTo(IllegalStateException.class.getName());
                assertThat(e.getThrowableProxy().getMessage()).contains("kari");
            });
        }
    }

    @Test
    void referencesDontRepeat() {
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < 1000; i++) {
            seen.add(ErrorRef.next());
        }
        assertThat(seen).hasSizeGreaterThan(995).allMatch(ref -> ref.matches(REF));
    }

    @Test
    void aDatabaseThatDoesNotAnswerIsTemporary() {
        try (CapturedLog log = CapturedLog.of(GlobalExceptionHandler.class)) {
            databaseDown();
            assertThat(log.at(Level.WARN)).hasSize(1);
        }
    }

    private static void databaseDown() {
        assertThat(GlobalExceptionHandler.isDatabaseDown(new CannotCreateTransactionException("no connection"))).isTrue();
        assertThat(GlobalExceptionHandler.isDatabaseDown(
                new RuntimeException(new SQLException("Connection refused", "08001")))).isTrue();
        assertThat(GlobalExceptionHandler.isDatabaseDown(new SQLException("terminating connection", "57P01"))).isTrue();
        assertThat(GlobalExceptionHandler.isDatabaseDown(new SQLException("duplicate key", "23505"))).isFalse();
        assertThat(GlobalExceptionHandler.isDatabaseDown(new IllegalStateException())).isFalse();

        ResponseEntity<ProblemDetail> r = GlobalExceptionHandler.databaseDown(new CannotCreateTransactionException("x"), "GET /api/x");
        assertThat(r.getStatusCode().value()).isEqualTo(503);
        assertThat(r.getHeaders().getFirst(HttpHeaders.RETRY_AFTER)).isEqualTo("10");
        assertThat(r.getBody().getProperties()).containsEntry("code", "server.unavailable");
    }

    private static MockHttpServletRequest forwarded(Integer status, Throwable ex) {
        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/error");
        req.setAttribute(RequestDispatcher.ERROR_REQUEST_URI, "/api/games");
        if (status != null) {
            req.setAttribute(RequestDispatcher.ERROR_STATUS_CODE, status);
        }
        if (ex != null) {
            req.setAttribute(RequestDispatcher.ERROR_EXCEPTION, ex);
        }
        return req;
    }

    @Test
    void errorsOutsideSpringMvcGetTheSameShape() {
        try (CapturedLog log = CapturedLog.of(GlobalExceptionHandler.class)) {
            errorsOutsideSpringMvc();
            assertThat(log.at(Level.ERROR)).singleElement()
                    .satisfies(e -> assertThat(e.getFormattedMessage()).contains("GET /api/games"));
            assertThat(log.at(Level.WARN)).singleElement()
                    .satisfies(e -> assertThat(e.getFormattedMessage()).contains("Database unavailable", "timed out"));
        }
    }

    private static void errorsOutsideSpringMvc() {
        ProblemErrorController controller = new ProblemErrorController();

        ResponseEntity<ProblemDetail> crash = controller.error(forwarded(500, new NullPointerException()));
        assertThat(crash.getStatusCode().value()).isEqualTo(500);
        assertThat(crash.getBody().getProperties()).containsEntry("code", "server_error").containsKey("ref");

        ResponseEntity<ProblemDetail> dbDown = controller.error(forwarded(500,
                new IllegalStateException(new SQLException("Connection attempt timed out", "08001"))));
        assertThat(dbDown.getStatusCode().value()).isEqualTo(503);
        assertThat(dbDown.getBody().getProperties()).containsEntry("code", "server.unavailable");

        ResponseEntity<ProblemDetail> badRequest = controller.error(forwarded(400, null));
        assertThat(badRequest.getStatusCode().value()).isEqualTo(400);
        assertThat(badRequest.getBody().getProperties()).containsEntry("code", "request.malformed");

        ResponseEntity<ProblemDetail> direct = controller.error(new MockHttpServletRequest("GET", "/error"));
        assertThat(direct.getStatusCode().value()).isEqualTo(404);
        assertThat(direct.getBody().getProperties()).containsEntry("code", "not_found");
    }
}
