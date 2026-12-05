package no.trafonsjakk.puzzle;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import no.trafonsjakk.common.ApiException;
import no.trafonsjakk.common.CurrentUser;
import no.trafonsjakk.puzzle.PuzzleCatalog.Difficulty;
import no.trafonsjakk.puzzle.PuzzleDtos.AttemptRequest;
import no.trafonsjakk.puzzle.PuzzleDtos.AttemptResult;
import no.trafonsjakk.puzzle.PuzzleDtos.DailyPuzzle;
import no.trafonsjakk.puzzle.PuzzleDtos.DailySolve;
import no.trafonsjakk.puzzle.PuzzleDtos.DailyTry;
import no.trafonsjakk.puzzle.PuzzleDtos.PuzzleDto;
import no.trafonsjakk.puzzle.PuzzleDtos.PuzzleRatingDto;
import no.trafonsjakk.user.PlayerRef;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The puzzle trainer and the puzzle of the day. Only a player's first try at a puzzle is rated, wherever
 * it was made (trainer or daily); later tries are kept, unrated, and don't touch the streak.
 */
@Service
public class PuzzleService {

    /** The club's day, for the puzzle of the day. */
    static final ZoneId ZONE = ZoneId.of("Europe/Oslo");
    /** Long enough on screen to have had a real look at a puzzle (see {@link #next}). */
    static final Duration LOOKED_AT = Duration.ofSeconds(15);
    static final int MAX_SECONDS = 3600;

    private final PuzzleCatalog catalog;
    private final PuzzleRatings ratings;
    private final JdbcTemplate jdbc;

    public PuzzleService(PuzzleCatalog catalog, PuzzleRatings ratings, JdbcTemplate jdbc) {
        this.catalog = catalog;
        this.ratings = ratings;
        this.jdbc = jdbc;
    }

    /**
     * A puzzle near the player's rating they have never tried; {@code theme} null or blank: any. Never
     * today's daily puzzle (that would give it away).
     * <p>
     * The puzzle handed out last comes back until it's played, as long as it fits the theme asked for, so
     * reloading the page doesn't skip it. Asking for another theme gives a new one; if the player had the
     * old one in front of them for a while ({@link #LOOKED_AT}), it counts as missed: otherwise switching
     * theme back and forth would skip every hard puzzle for free.
     */
    @Transactional
    public PuzzleDto next(CurrentUser actor, String theme) {
        String t = theme == null || theme.isBlank() ? null : theme.strip();
        if (t != null && !catalog.isTheme(t)) {
            throw ApiException.badRequest("puzzle.unknown_theme", "There are no puzzles with that theme").with("theme", t);
        }
        Instant now = now();
        ratings.lock(actor.id());
        Optional<Handed> handed = jdbc.query("""
                select r.current_puzzle, r.current_served_at from puzzle_ratings r
                where r.user_id = ? and r.current_puzzle is not null
                  and not exists (select 1 from puzzle_attempts a where a.user_id = r.user_id and a.puzzle_id = r.current_puzzle)""",
                (rs, i) -> new Handed(rs.getString(1), rs.getTimestamp(2).toInstant()), actor.id()).stream().findFirst();
        if (handed.isPresent()) {
            PuzzleDto puzzle = catalog.find(handed.get().id()).orElseThrow(PuzzleService::notFound);
            if (t == null || puzzle.themes().contains(t)) {
                return puzzle;
            }
            Duration shown = Duration.between(handed.get().at(), now);
            if (shown.compareTo(LOOKED_AT) >= 0) {
                record(actor.id(), puzzle.id(), false, shown.toSeconds(), now);
            }
        }
        int rating = (int) Math.round(ratings.find(actor.id()).rating().rating());
        PuzzleDto picked = catalog.next(actor.id(), rating, t, dailyId(today(now)).orElse(null))
                .orElseThrow(() -> ApiException.notFound("puzzle.none_left", "You have tried every puzzle there is"));
        jdbc.update("update puzzle_ratings set current_puzzle = ?, current_served_at = ? where user_id = ?", picked.id(),
                Timestamp.from(now), actor.id());
        return picked;
    }

    private record Handed(String id, Instant at) {
    }

    @Transactional
    public AttemptResult attempt(CurrentUser actor, String puzzleId, AttemptRequest req) {
        return record(actor.id(), puzzleId, req.solved(), Math.round(req.seconds()), now());
    }

    /**
     * Stores a try, rated if it's the player's first at this puzzle. {@code seconds} is capped at an hour: a
     * puzzle left open on a phone overnight still counts, rather than being refused and coming back.
     */
    private AttemptResult record(long userId, String puzzleId, boolean solved, long seconds, Instant now) {
        Difficulty puzzle = catalog.difficulty(puzzleId).orElseThrow(PuzzleService::notFound);
        PuzzleRatingState before = ratings.lock(userId);
        boolean rated = !triedBefore(userId, puzzleId);
        PuzzleRatingState after = rated ? before.after(puzzle.rating(), puzzle.rd(), solved, now) : before;
        String source = puzzleId.equals(dailyId(today(now)).orElse(null)) ? "DAILY" : "TRAINER";
        jdbc.update("""
                insert into puzzle_attempts (user_id, puzzle_id, solved, rated, seconds, rating_before, rating_after,
                                             source, attempted_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                userId, puzzleId, solved, rated, (int) Math.min(MAX_SECONDS, seconds), before.rating().rating(),
                after.rating().rating(), source, Timestamp.from(now));
        if (rated) {
            ratings.save(userId, after);
        }
        return new AttemptResult(rated, solved, (int) Math.round(before.rating().rating()),
                (int) Math.round(after.rating().rating()), PuzzleRatingDto.of(after));
    }

    private boolean triedBefore(long userId, String puzzleId) {
        return Boolean.TRUE.equals(jdbc.queryForObject(
                "select exists (select 1 from puzzle_attempts where user_id = ? and puzzle_id = ?)", Boolean.class,
                userId, puzzleId));
    }

    private static Instant now() {
        return Instant.now().truncatedTo(ChronoUnit.MICROS);
    }

    // ---- the puzzle of the day ----------------------------------------------------------------------------

    /**
     * The same puzzle for everyone all day. {@code solvedBy}: who solved it today on their first try at it
     * ever (rated), first first; {@code mine}: the player's own first try today; {@code rated}: whether the
     * player's next try is rated (they have never tried it).
     */
    @Transactional(readOnly = true)
    public DailyPuzzle daily(CurrentUser actor) {
        Instant now = Instant.now();
        LocalDate day = today(now);
        String id = dailyId(day).orElseThrow(PuzzleService::notFound);
        PuzzleDto puzzle = catalog.find(id).orElseThrow(PuzzleService::notFound);

        record FirstTry(PlayerRef player, boolean enabled, boolean solved, boolean rated, int seconds) {
        }
        List<FirstTry> tries = jdbc.query("""
                select * from (
                    select distinct on (a.user_id) a.solved, a.rated, a.seconds, a.attempted_at, a.id, u.enabled, %s
                    from puzzle_attempts a
                    join users u on u.id = a.user_id
                    left join puzzle_ratings r on r.user_id = a.user_id
                    where a.puzzle_id = ? and a.attempted_at >= ? and a.attempted_at < ?
                    order by a.user_id, a.attempted_at, a.id) first_tries
                order by attempted_at, id""".formatted(PuzzleRatings.PLAYER_COLUMNS),
                (rs, i) -> new FirstTry(PuzzleRatings.player(rs), rs.getBoolean("enabled"), rs.getBoolean("solved"),
                        rs.getBoolean("rated"), rs.getInt("seconds")),
                id, Timestamp.from(day.atStartOfDay(ZONE).toInstant()),
                Timestamp.from(day.plusDays(1).atStartOfDay(ZONE).toInstant()));

        List<DailySolve> solvedBy = new ArrayList<>();
        DailyTry mine = null;
        for (FirstTry t : tries) {
            if (t.player().id() == actor.id()) {
                mine = new DailyTry(t.solved(), t.seconds());
            }
            // Only real first tries: someone who had seen it before had it easy
            if (t.solved() && t.rated() && t.enabled()) {
                solvedBy.add(new DailySolve(t.player(), t.seconds()));
            }
        }
        return new DailyPuzzle(day, puzzle, solvedBy, mine, !triedBefore(actor.id(), id));
    }

    private static LocalDate today(Instant now) {
        return LocalDate.ofInstant(now, ZONE);
    }

    private Optional<String> dailyId(LocalDate day) {
        List<String> candidates = catalog.dailyCandidates();
        return candidates.isEmpty() ? Optional.empty() : Optional.of(DailyPick.pick(day, candidates));
    }

    private static ApiException notFound() {
        return ApiException.notFound("puzzle.not_found", "No such puzzle");
    }
}
