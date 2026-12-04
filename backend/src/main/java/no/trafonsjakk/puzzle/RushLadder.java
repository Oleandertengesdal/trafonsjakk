package no.trafonsjakk.puzzle;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.random.RandomGenerator;

/**
 * The puzzles of a Puzzle Rush run: {@value #LENGTH} distinct puzzles from easy to hard, the n-th one rated
 * about {@value #START_RATING} + {@value #STEP}·n. Short puzzles (at most {@value #SHORT_MOVES} moves to find)
 * are preferred: a rush is about speed. More puzzles than anyone gets through.
 */
final class RushLadder {

    static final int LENGTH = 100;
    static final int START_RATING = 600;
    static final int STEP = 20;
    static final int SHORT_MOVES = 3;

    /** How far from the target rating to look first; doubled until something is found. */
    private static final int FIRST_WINDOW = 50;
    /** A short puzzle further than this from the target loses to a long one that is closer. */
    private static final int SHORT_WINDOW = 200;

    /** {@code isShort}: at most {@link #SHORT_MOVES} moves for the solver. */
    record Candidate(String id, int rating, boolean isShort) {
        static boolean isShort(int moveCount) {
            // The first move is the opponent's; the solver has every second one after it
            return moveCount / 2 <= SHORT_MOVES;
        }
    }

    private RushLadder() {
    }

    static List<Candidate> build(List<Candidate> pool, RandomGenerator random) {
        List<Candidate> sorted = pool.stream().sorted(Comparator.comparingInt(Candidate::rating)).toList();
        List<Candidate> shortOnes = sorted.stream().filter(Candidate::isShort).toList();
        Set<String> used = new HashSet<>();
        List<Candidate> ladder = new ArrayList<>(LENGTH);
        for (int i = 0; i < LENGTH && used.size() < sorted.size(); i++) {
            int target = START_RATING + STEP * i;
            Candidate c = near(shortOnes, target, SHORT_WINDOW, used, random);
            if (c == null) {
                c = near(sorted, target, Integer.MAX_VALUE, used, random);
            }
            if (c == null) {
                break;
            }
            used.add(c.id());
            ladder.add(c);
        }
        // Each pick is random within its window, so neighbours can come out of order (sorting keeps every
        // puzzle within the window of its place)
        ladder.sort(Comparator.comparingInt(Candidate::rating));
        return ladder;
    }

    /** A random unused candidate within a window around {@code target}, widened up to {@code maxWindow}. */
    private static Candidate near(List<Candidate> sorted, int target, int maxWindow, Set<String> used, RandomGenerator random) {
        for (long window = FIRST_WINDOW; ; window *= 2) {
            long w = Math.min(window, maxWindow);
            List<Candidate> found = new ArrayList<>();
            for (int i = lowerBound(sorted, target - w); i < sorted.size() && sorted.get(i).rating() <= target + w; i++) {
                if (!used.contains(sorted.get(i).id())) {
                    found.add(sorted.get(i));
                }
            }
            if (!found.isEmpty()) {
                return found.get(random.nextInt(found.size()));
            }
            if (w >= maxWindow || w > 10_000) {
                return null;
            }
        }
    }

    private static int lowerBound(List<Candidate> sorted, long rating) {
        int lo = 0;
        int hi = sorted.size();
        while (lo < hi) {
            int mid = (lo + hi) >>> 1;
            if (sorted.get(mid).rating() < rating) {
                lo = mid + 1;
            } else {
                hi = mid;
            }
        }
        return lo;
    }
}
