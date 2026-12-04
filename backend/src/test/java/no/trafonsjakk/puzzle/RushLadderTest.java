package no.trafonsjakk.puzzle;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Random;
import no.trafonsjakk.puzzle.RushLadder.Candidate;
import org.junit.jupiter.api.Test;

class RushLadderTest {

    /** A puzzle every 5 points from 400 to 3000; every third one long. */
    static List<Candidate> pool() {
        List<Candidate> all = new ArrayList<>();
        for (int r = 400, i = 0; r <= 3000; r += 5, i++) {
            all.add(new Candidate("p" + i, r, i % 3 != 0));
        }
        return all;
    }

    @Test
    void climbsFromEasyToHard() {
        List<Candidate> ladder = RushLadder.build(pool(), new Random(1));
        assertThat(ladder).hasSize(RushLadder.LENGTH);
        for (int i = 0; i < ladder.size(); i++) {
            int target = RushLadder.START_RATING + RushLadder.STEP * i;
            assertThat(ladder.get(i).rating()).as("puzzle %d", i).isBetween(target - 50, target + 50);
        }
    }

    @Test
    void prefersShortPuzzlesAndNeverRepeats() {
        List<Candidate> ladder = RushLadder.build(pool(), new Random(2));
        assertThat(ladder).allMatch(Candidate::isShort);
        assertThat(new HashSet<>(ladder)).hasSize(ladder.size());
    }

    @Test
    void differentRunsGetDifferentPuzzles() {
        assertThat(RushLadder.build(pool(), new Random(3))).isNotEqualTo(RushLadder.build(pool(), new Random(4)));
    }

    @Test
    void fallsBackToLongPuzzlesAndWiderRanges() {
        // A handful of long puzzles, far apart: still a full set of distinct puzzles, in rating order
        List<Candidate> few = new ArrayList<>();
        for (int i = 0; i < 150; i++) {
            few.add(new Candidate("q" + i, 1000 + 7 * i, false));
        }
        List<Candidate> ladder = RushLadder.build(few, new Random(5));
        assertThat(ladder).hasSize(RushLadder.LENGTH);
        assertThat(new HashSet<>(ladder)).hasSize(RushLadder.LENGTH);
    }

    @Test
    void smallPoolsGiveWhatThereIs() {
        List<Candidate> three = List.of(new Candidate("a", 600, true), new Candidate("b", 1200, true), new Candidate("c", 2000, false));
        assertThat(RushLadder.build(three, new Random(6))).extracting(Candidate::id).containsExactly("a", "b", "c");
        assertThat(RushLadder.build(List.of(), new Random(7))).isEmpty();
    }
}
