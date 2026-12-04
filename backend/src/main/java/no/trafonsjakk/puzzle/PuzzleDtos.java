package no.trafonsjakk.puzzle;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import no.trafonsjakk.user.PlayerRef;

/** The puzzle API; the same shapes as the frontend's {@code api/types.ts} ("Puzzles"). */
public final class PuzzleDtos {

    private PuzzleDtos() {
    }

    // ---- requests -------------------------------------------------------------------------------------------

    /** {@code seconds}: how long the try took; fractions are rounded. */
    public record AttemptRequest(@NotNull Boolean solved, @NotNull @DecimalMin("0") Double seconds) {
    }

    public record RushRequest(@NotNull RushMode mode) {
    }

    /** The ids of the puzzles solved and missed, in the order they were played. */
    /** The answers in the order the puzzles were played: a prefix of the run, ending at the last miss at most. */
    public record RushFinishRequest(@NotNull @Size(max = RushLadder.LENGTH) List<@NotNull @Valid RushAnswer> results) {
    }

    public record RushAnswer(@NotNull String id, @NotNull Boolean solved) {
    }

    // ---- responses ------------------------------------------------------------------------------------------

    /** Lichess format: {@code fen} is before the opponent's move, which is {@code moves[0]}. */
    public record PuzzleDto(String id, String fen, List<String> moves, int rating, List<String> themes, String gameUrl,
                            List<String> openingTags) {
    }

    public record PuzzleRatingDto(int rating, int rd, boolean provisional, int attempts, int solved, int streak,
                                  int bestStreak) {
        static PuzzleRatingDto of(PuzzleRatingState s) {
            return new PuzzleRatingDto((int) Math.round(s.rating().rating()), (int) Math.round(s.rating().rd()),
                    s.provisional(), s.attempts(), s.solved(), s.streak(), s.bestStreak());
        }
    }

    /** {@code before} and {@code after} are equal when the attempt wasn't rated. */
    public record AttemptResult(boolean rated, boolean solved, int before, int after, PuzzleRatingDto rating) {
    }

    public record RushRunDto(long id, RushMode mode, Integer seconds, int lives, List<PuzzleDto> puzzles, Instant startedAt) {
    }

    public record RushResult(int score, int best, boolean newBest, int rank) {
    }

    public record HistoryPoint(Instant at, int rating) {
    }

    public record ThemeScore(String theme, int attempts, int solved) {
    }

    public record RushBest(RushMode mode, int score, Instant at) {
    }

    public record PuzzleStats(PuzzleRatingDto rating, List<HistoryPoint> history, List<ThemeScore> themes,
                              List<RushBest> rushBests) {
    }

    public record PuzzleTheme(String theme, int count) {
    }

    public record DailySolve(PlayerRef player, int seconds) {
    }

    public record DailyTry(boolean solved, int seconds) {
    }

    /** {@code mine}: your first try today, or null; {@code rated}: whether your next try is rated. */
    public record DailyPuzzle(LocalDate date, PuzzleDto puzzle, List<DailySolve> solvedBy, DailyTry mine, boolean rated) {
    }

    public record RatingRow(PlayerRef player, int rating, int rd, boolean provisional, int attempts, int solved) {
    }

    public record RushEntry(PlayerRef player, int score, Instant at) {
    }

    public record RushTable(RushMode mode, List<RushEntry> entries) {
    }

    public record PuzzleLeaderboard(List<RatingRow> ratings, List<RushTable> rush) {
    }
}
