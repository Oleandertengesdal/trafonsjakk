package no.trafonsjakk.online;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import org.junit.jupiter.api.Test;

class DeadlineTextTest {

    @Test
    void timeLeftIsRoundedUpToWholeHours() {
        assertThat(DeadlineText.timeLeft(Duration.ofHours(6))).isEqualTo("under 6 timer");
        assertThat(DeadlineText.timeLeft(Duration.ofHours(6).minusSeconds(30))).isEqualTo("under 6 timer");
        assertThat(DeadlineText.timeLeft(Duration.ofHours(5).plusMinutes(1))).isEqualTo("under 6 timer");
        assertThat(DeadlineText.timeLeft(Duration.ofHours(5))).isEqualTo("under 5 timer");
        assertThat(DeadlineText.timeLeft(Duration.ofHours(14).plusMinutes(59))).isEqualTo("under 15 timer");
        assertThat(DeadlineText.timeLeft(Duration.ofMinutes(61))).isEqualTo("under 2 timer");
        assertThat(DeadlineText.timeLeft(Duration.ofMinutes(60))).isEqualTo("under én time");
        assertThat(DeadlineText.timeLeft(Duration.ofMinutes(3))).isEqualTo("under én time");
        assertThat(DeadlineText.timeLeft(Duration.ZERO)).isEqualTo("under én time");
    }

    @Test
    void theDeadlineInNorwegianTime() {
        ZoneId oslo = ZoneId.of("Europe/Oslo");
        assertThat(DeadlineText.due(Instant.parse("2026-12-13T20:30:00Z"), oslo)).isEqualTo("kl. 21:30 (søndag)");
        assertThat(DeadlineText.due(Instant.parse("2026-07-06T05:05:00Z"), oslo)).isEqualTo("kl. 07:05 (mandag)");
        assertThat(DeadlineText.due(Instant.parse("2026-12-11T23:00:00Z"), oslo)).isEqualTo("kl. 00:00 (lørdag)");
    }
}
