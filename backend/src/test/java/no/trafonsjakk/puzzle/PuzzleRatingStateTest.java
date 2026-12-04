package no.trafonsjakk.puzzle;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import no.trafonsjakk.rating.Glicko2;
import org.junit.jupiter.api.Test;

class PuzzleRatingStateTest {

    static final Instant T0 = Instant.parse("2026-12-04T12:00:00Z");

    @Test
    void startsLikeEveryOtherRating() {
        PuzzleRatingState s = PuzzleRatingState.initial();
        assertThat(s.rating()).isEqualTo(Glicko2.Rating.initial());
        assertThat(s.provisional()).isTrue();
        assertThat(s.attempts()).isZero();
        assertThat(s.lastAttemptAt()).isNull();
    }

    @Test
    void theRatingMovesAsAGlickoGameAgainstThePuzzle() {
        PuzzleRatingState s = PuzzleRatingState.initial();
        PuzzleRatingState won = s.after(1600, 80, true, T0);
        Glicko2.Rating expected = new Glicko2().update(Glicko2.Rating.initial(),
                new Glicko2.Rating(1600, 80, Glicko2.DEFAULT_VOLATILITY), 1.0);
        assertThat(won.rating()).isEqualTo(expected);
        assertThat(won.lastAttemptAt()).isEqualTo(T0);

        assertThat(s.after(1600, 80, false, T0).rating().rating()).isLessThan(1500);
        assertThat(s.after(2200, 80, true, T0).rating().rating()).isGreaterThan(won.rating().rating());
    }

    @Test
    void countsAndStreaks() {
        PuzzleRatingState s = PuzzleRatingState.initial()
                .after(1500, 80, true, T0)
                .after(1500, 80, true, T0.plusSeconds(60))
                .after(1500, 80, false, T0.plusSeconds(120))
                .after(1500, 80, true, T0.plusSeconds(180));
        assertThat(s.attempts()).isEqualTo(4);
        assertThat(s.solved()).isEqualTo(3);
        assertThat(s.streak()).isEqualTo(1);
        assertThat(s.bestStreak()).isEqualTo(2);
    }

    @Test
    void uncertaintyGrowsWhileAway() {
        PuzzleRatingState s = PuzzleRatingState.initial();
        for (int i = 0; i < 30; i++) {
            s = s.after(1500, 80, i % 2 == 0, T0.plusSeconds(60L * i));
        }
        assertThat(s.provisional()).isFalse();
        Instant soon = T0.plusSeconds(60L * 30);
        Instant later = soon.plus(Duration.ofDays(365));
        double rdSoon = s.after(1500, 80, true, soon).rating().rd();
        double rdLater = s.after(1500, 80, true, later).rating().rd();
        assertThat(rdLater).isGreaterThan(rdSoon);
    }
}
