package no.trafonsjakk.puzzle;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import no.trafonsjakk.common.CurrentUser;
import no.trafonsjakk.puzzle.PuzzleDtos.HistoryPoint;
import no.trafonsjakk.puzzle.PuzzleDtos.PuzzleLeaderboard;
import no.trafonsjakk.puzzle.PuzzleDtos.PuzzleRatingDto;
import no.trafonsjakk.puzzle.PuzzleDtos.PuzzleStats;
import no.trafonsjakk.puzzle.PuzzleDtos.RatingRow;
import no.trafonsjakk.puzzle.PuzzleDtos.RushBest;
import no.trafonsjakk.puzzle.PuzzleDtos.RushEntry;
import no.trafonsjakk.puzzle.PuzzleDtos.RushTable;
import no.trafonsjakk.puzzle.PuzzleDtos.ThemeScore;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** A player's puzzle statistics, and the group's puzzle leaderboards. */
@Service
public class PuzzleStatsService {

    static final int HISTORY = 100;
    static final int THEMES = 20;
    static final int RUSH_TOP = 10;

    private final PuzzleRatings ratings;
    private final JdbcTemplate jdbc;

    public PuzzleStatsService(PuzzleRatings ratings, JdbcTemplate jdbc) {
        this.ratings = ratings;
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    public PuzzleStats me(CurrentUser actor) {
        long id = actor.id();
        List<HistoryPoint> history = jdbc.query("""
                select attempted_at, rating_after from (
                    select attempted_at, rating_after, id from puzzle_attempts where user_id = ? and rated
                    order by attempted_at desc, id desc limit ?) recent
                order by attempted_at, id""",
                (rs, i) -> new HistoryPoint(rs.getTimestamp("attempted_at").toInstant(),
                        (int) Math.round(rs.getDouble("rating_after"))), id, HISTORY);
        List<ThemeScore> themes = jdbc.query("""
                select t.theme, count(*) as attempts, count(*) filter (where a.solved) as solved
                from puzzle_attempts a join puzzles p on p.id = a.puzzle_id cross join unnest(p.themes) as t(theme)
                where a.user_id = ? and a.rated
                group by t.theme order by attempts desc, t.theme limit ?""",
                (rs, i) -> new ThemeScore(rs.getString("theme"), rs.getInt("attempts"), rs.getInt("solved")), id, THEMES);
        List<RushBest> bests = new ArrayList<>(jdbc.query("""
                select distinct on (mode) mode, score, finished_at from puzzle_rush_runs
                where user_id = ? and finished_at is not null
                order by mode, score desc, finished_at""",
                (rs, i) -> new RushBest(RushMode.valueOf(rs.getString("mode")), rs.getInt("score"),
                        rs.getTimestamp("finished_at").toInstant()), id));
        bests.sort(Comparator.comparing(RushBest::mode));
        return new PuzzleStats(PuzzleRatingDto.of(ratings.find(id)), history, themes, bests);
    }

    /**
     * Ratings: every active player with a rated attempt, highest first. Rush: each player's best in each mode
     * (the earliest, if they matched it later), top {@value #RUSH_TOP}.
     */
    @Transactional(readOnly = true)
    public PuzzleLeaderboard leaderboard() {
        List<RatingRow> rows = jdbc.query("""
                select %s, r.attempts, r.solved from puzzle_ratings r join users u on u.id = r.user_id
                where u.enabled and r.attempts > 0
                order by r.rating desc, u.id""".formatted(PuzzleRatings.PLAYER_COLUMNS),
                (rs, i) -> {
                    var player = PuzzleRatings.player(rs);
                    return new RatingRow(player, player.rating(), player.rd(), player.provisional(),
                            rs.getInt("attempts"), rs.getInt("solved"));
                });
        List<RushTable> rush = new ArrayList<>();
        for (RushMode mode : RushMode.values()) {
            rush.add(new RushTable(mode, jdbc.query("""
                    select %s, best.score, best.finished_at from (
                        select distinct on (user_id) user_id, score, finished_at from puzzle_rush_runs
                        where mode = ? and finished_at is not null
                        order by user_id, score desc, finished_at) best
                    join users u on u.id = best.user_id
                    left join puzzle_ratings r on r.user_id = best.user_id
                    where u.enabled
                    order by best.score desc, best.finished_at
                    limit ?""".formatted(PuzzleRatings.PLAYER_COLUMNS),
                    (rs, i) -> new RushEntry(PuzzleRatings.player(rs), rs.getInt("score"),
                            rs.getTimestamp("finished_at").toInstant()),
                    mode.name(), RUSH_TOP)));
        }
        return new PuzzleLeaderboard(rows, rush);
    }
}
