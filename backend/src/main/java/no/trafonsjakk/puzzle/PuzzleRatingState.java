package no.trafonsjakk.puzzle;

import java.time.Duration;
import java.time.Instant;
import no.trafonsjakk.rating.Glicko2;
import no.trafonsjakk.rating.Glicko2.Rating;

/**
 * A player's puzzle rating and what it is built from. Each rated attempt is a Glicko-2 game against the
 * puzzle, which plays with its own (fixed) Lichess rating and deviation: solved is a win, failed a loss.
 * As with the other ratings, the uncertainty grows while the player is away.
 */
record PuzzleRatingState(Rating rating, int attempts, int solved, int streak, int bestStreak, Instant lastAttemptAt) {

    private static final Glicko2 GLICKO = new Glicko2();

    static PuzzleRatingState initial() {
        return new PuzzleRatingState(Rating.initial(), 0, 0, 0, 0, null);
    }

    boolean provisional() {
        return rating.provisional();
    }

    /** After a rated attempt at {@code at} on a puzzle rated {@code puzzleRating} ± {@code puzzleRd}. */
    PuzzleRatingState after(int puzzleRating, int puzzleRd, boolean solvedIt, Instant at) {
        Rating before = rating;
        if (lastAttemptAt != null && at.isAfter(lastAttemptAt)) {
            double days = Duration.between(lastAttemptAt, at).toMinutes() / (60.0 * 24.0);
            before = GLICKO.decay(rating, days / Glicko2.RATING_PERIOD_DAYS);
        }
        Rating puzzle = new Rating(puzzleRating, puzzleRd, Glicko2.DEFAULT_VOLATILITY);
        Rating next = GLICKO.update(before, puzzle, solvedIt ? 1.0 : 0.0);
        int newStreak = solvedIt ? streak + 1 : 0;
        return new PuzzleRatingState(next, attempts + 1, solved + (solvedIt ? 1 : 0), newStreak,
                Math.max(bestStreak, newStreak), at);
    }
}
