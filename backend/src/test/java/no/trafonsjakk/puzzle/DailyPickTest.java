package no.trafonsjakk.puzzle;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

class DailyPickTest {

    static final List<String> IDS = IntStream.range(0, 5951).mapToObj(i -> "p" + i).toList();
    static final LocalDate DAY = LocalDate.of(2026, 12, 4);

    @Test
    void theSameDayGivesTheSamePuzzle() {
        assertThat(DailyPick.pick(DAY, IDS)).isEqualTo(DailyPick.pick(LocalDate.of(2026, 12, 4), List.copyOf(IDS)));
    }

    @Test
    void noRepeatsUntilEveryPuzzleHasBeenUsed() {
        Set<String> seen = new HashSet<>();
        for (int d = 0; d < IDS.size(); d++) {
            seen.add(DailyPick.pick(DAY.plusDays(d), IDS));
        }
        assertThat(seen).hasSize(IDS.size());
    }

    @Test
    void consecutiveDaysAreNotNeighbours() {
        int a = IDS.indexOf(DailyPick.pick(DAY, IDS));
        int b = IDS.indexOf(DailyPick.pick(DAY.plusDays(1), IDS));
        assertThat(Math.abs(a - b)).isGreaterThan(10);
    }

    @Test
    void worksForAnyListSize() {
        for (int n = 1; n < 50; n++) {
            List<String> ids = IDS.subList(0, n);
            Set<String> seen = new HashSet<>();
            for (int d = 0; d < n; d++) {
                seen.add(DailyPick.pick(DAY.plusDays(d), ids));
            }
            assertThat(seen).as("n = %d", n).hasSize(n);
        }
        assertThatThrownBy(() -> DailyPick.pick(DAY, List.of())).isInstanceOf(IllegalArgumentException.class);
    }
}
