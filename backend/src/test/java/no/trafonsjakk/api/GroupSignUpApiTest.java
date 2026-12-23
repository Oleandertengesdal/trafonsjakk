package no.trafonsjakk.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;

import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.IntStream;
import no.trafonsjakk.support.ApiSession;
import no.trafonsjakk.support.IntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * A whole group signing up at once with one code, on a server where hashing a password takes a second (Render's
 * free instance). The hashing must not hold a database connection or the code's lock, or they'd queue one by one.
 */
class GroupSignUpApiTest extends IntegrationTest {

    static final int PEOPLE = 12;
    static final Duration HASHING = Duration.ofSeconds(1);

    @MockitoSpyBean
    PasswordEncoder encoder;

    @Test
    void aGroupCanSignUpAtTheSameTimeWithoutQueueingForTheDatabase() throws Exception {
        Player admin = registerAdmin();
        String code = admin.api().post("/api/invites", Map.of("maxUses", PEOPLE - 1, "validHours", 1)).json().path("code").asString();
        ConcurrentLinkedQueue<Boolean> insideTransaction = new ConcurrentLinkedQueue<>();
        doAnswer(call -> {
            insideTransaction.add(TransactionSynchronizationManager.isActualTransactionActive());
            Thread.sleep(HASHING);
            return call.callRealMethod();
        }).when(encoder).encode(any());

        long start = System.nanoTime();
        List<Integer> statuses;
        try (ExecutorService pool = Executors.newFixedThreadPool(PEOPLE)) {
            List<Future<Integer>> all = IntStream.range(0, PEOPLE).mapToObj(i -> pool.submit(() -> new ApiSession(port)
                    .post("/api/auth/register", Map.of("username", "guest_" + i, "realName", "Guest " + i, "password", PASSWORD,
                            "inviteCode", code)).status())).toList();
            statuses = new java.util.ArrayList<>();
            for (Future<Integer> f : all) {
                statuses.add(f.get());
            }
        }
        Duration took = Duration.ofNanos(System.nanoTime() - start);

        assertThat(insideTransaction).hasSize(PEOPLE).containsOnly(false);
        // One by one it would take PEOPLE seconds and more
        assertThat(took).isLessThan(HASHING.multipliedBy(PEOPLE));
        // The code still lets in exactly as many as it says
        assertThat(statuses.stream().filter(s -> s == 201)).hasSize(PEOPLE - 1);
        assertThat(statuses.stream().filter(s -> s == 400)).hasSize(1);
        assertThat(jdbc.queryForObject("select count(*) from users", Integer.class)).isEqualTo(PEOPLE);
    }
}
