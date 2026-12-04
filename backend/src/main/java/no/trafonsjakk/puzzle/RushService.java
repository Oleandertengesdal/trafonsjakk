package no.trafonsjakk.puzzle;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;
import no.trafonsjakk.common.ApiException;
import no.trafonsjakk.common.CurrentUser;
import no.trafonsjakk.puzzle.PuzzleDtos.PuzzleDto;
import no.trafonsjakk.puzzle.PuzzleDtos.RushAnswer;
import no.trafonsjakk.puzzle.PuzzleDtos.RushFinishRequest;
import no.trafonsjakk.puzzle.PuzzleDtos.RushResult;
import no.trafonsjakk.puzzle.PuzzleDtos.RushRunDto;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Puzzle Rush. The page plays the whole run on its own (no round trip per puzzle) and hands in which
 * puzzles it solved and missed at the end; the server checks that this fits the run it served: the
 * player's own, handed in once, only puzzles from the run, no more misses than lives, and for timed modes
 * in time. Rush doesn't touch the puzzle rating.
 */
@Service
public class RushService {

    static final int LIVES = 3;
    /** Time allowed after a timed run's clock runs out, for the page to hand it in. */
    static final Duration GRACE = Duration.ofSeconds(30);

    private record Run(long id, long userId, RushMode mode, List<String> puzzleIds, Instant startedAt, boolean finished) {
    }

    private final PuzzleCatalog catalog;
    private final JdbcTemplate jdbc;

    public RushService(PuzzleCatalog catalog, JdbcTemplate jdbc) {
        this.catalog = catalog;
        this.jdbc = jdbc;
    }

    @Transactional
    public RushRunDto start(CurrentUser actor, RushMode mode) {
        List<String> ids = RushLadder.build(catalog.rushPool(), ThreadLocalRandom.current()).stream()
                .map(RushLadder.Candidate::id).toList();
        List<PuzzleDto> puzzles = catalog.findAll(ids);
        Instant now = Instant.now().truncatedTo(ChronoUnit.MICROS);
        Long id = jdbc.queryForObject("""
                insert into puzzle_rush_runs (user_id, mode, puzzle_ids, started_at)
                values (?, ?, string_to_array(?, ' '), ?) returning id""", Long.class,
                actor.id(), mode.name(), String.join(" ", puzzles.stream().map(PuzzleDto::id).toList()), Timestamp.from(now));
        return new RushRunDto(id, mode, mode.seconds(), LIVES, puzzles, now);
    }

    @Transactional
    public RushResult finish(CurrentUser actor, long runId, RushFinishRequest req) {
        Run run = jdbc.query("select * from puzzle_rush_runs where id = ? for update",
                (rs, i) -> new Run(rs.getLong("id"), rs.getLong("user_id"), RushMode.valueOf(rs.getString("mode")),
                        List.of((String[]) rs.getArray("puzzle_ids").getArray()), rs.getTimestamp("started_at").toInstant(),
                        rs.getTimestamp("finished_at") != null), runId).stream().findFirst()
                .orElseThrow(() -> ApiException.notFound("puzzle.rush_not_found", "No such Puzzle Rush run"));
        if (run.userId() != actor.id()) {
            throw ApiException.forbidden("puzzle.rush_not_yours", "That run is someone else's");
        }
        if (run.finished()) {
            throw ApiException.conflict("puzzle.rush_finished", "That run has already been handed in");
        }
        Instant now = Instant.now();
        if (run.mode().seconds() != null
                && now.isAfter(run.startedAt().plusSeconds(run.mode().seconds()).plus(GRACE))) {
            throw ApiException.conflict("puzzle.rush_expired", "That run's time ran out long ago");
        }
        check(run, req.results());

        int score = (int) req.results().stream().filter(RushAnswer::solved).count();
        Integer previous = jdbc.queryForObject("""
                select max(score) from puzzle_rush_runs where user_id = ? and mode = ? and finished_at is not null""",
                Integer.class, actor.id(), run.mode().name());
        jdbc.update("update puzzle_rush_runs set score = ?, finished_at = ? where id = ?", score, Timestamp.from(now), run.id());
        int best = previous == null ? score : Math.max(previous, score);
        boolean newBest = previous == null ? score > 0 : score > previous;
        return new RushResult(score, best, newBest, rank(run.mode(), best));
    }

    /**
     * The answers are the run's puzzles in the order they were served, none skipped, and nothing after the
     * last life was lost: a run can only be handed in the way it could have been played.
     */
    private static void check(Run run, List<RushAnswer> results) {
        if (results.size() > run.puzzleIds().size()) {
            throw invalid();
        }
        int misses = 0;
        for (int i = 0; i < results.size(); i++) {
            if (misses == LIVES || !results.get(i).id().equals(run.puzzleIds().get(i))) {
                throw invalid();
            }
            if (!results.get(i).solved()) {
                misses++;
            }
        }
    }

    private static ApiException invalid() {
        return ApiException.badRequest("puzzle.rush_invalid", "Those answers don't fit the run");
    }

    /** Place of a best score among the active players' bests in a mode (1 = top; ties share a place). */
    private int rank(RushMode mode, int best) {
        Integer above = jdbc.queryForObject("""
                select count(*) from (
                    select user_id, max(score) as best from puzzle_rush_runs
                    where mode = ? and finished_at is not null group by user_id) b
                join users u on u.id = b.user_id
                where u.enabled and b.best > ?""", Integer.class, mode.name(), best);
        return 1 + (above == null ? 0 : above);
    }
}
