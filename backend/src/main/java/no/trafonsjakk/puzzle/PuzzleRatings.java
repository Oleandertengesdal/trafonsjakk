package no.trafonsjakk.puzzle;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import no.trafonsjakk.rating.Glicko2;
import no.trafonsjakk.rating.Glicko2.Rating;
import no.trafonsjakk.user.PlayerRef;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

/** Players' puzzle ratings ({@code puzzle_ratings}). A player without a row has the starting rating. */
@Repository
public class PuzzleRatings {

    /**
     * The player columns for {@link #player}: join {@code users u} and left join {@code puzzle_ratings r}.
     * In puzzle lists a player carries their puzzle rating.
     */
    static final String PLAYER_COLUMNS = "u.id as player_id, u.username, u.real_name, "
            + "coalesce(r.rating, " + Glicko2.DEFAULT_RATING + ") as player_rating, "
            + "coalesce(r.rd, " + Glicko2.DEFAULT_RD + ") as player_rd";

    private static final RowMapper<PuzzleRatingState> MAPPER = (rs, i) -> new PuzzleRatingState(
            new Rating(rs.getDouble("rating"), rs.getDouble("rd"), rs.getDouble("volatility")),
            rs.getInt("attempts"), rs.getInt("solved"), rs.getInt("streak"), rs.getInt("best_streak"),
            rs.getTimestamp("last_attempt_at") == null ? null : rs.getTimestamp("last_attempt_at").toInstant());

    private final JdbcTemplate jdbc;

    public PuzzleRatings(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    PuzzleRatingState find(long userId) {
        return jdbc.query("select * from puzzle_ratings where user_id = ?", MAPPER, userId).stream().findFirst()
                .orElseGet(PuzzleRatingState::initial);
    }

    /** The player's rating, locked until the transaction ends: one player's attempts are rated one at a time. */
    PuzzleRatingState lock(long userId) {
        jdbc.update("insert into puzzle_ratings (user_id) values (?) on conflict (user_id) do nothing", userId);
        return jdbc.queryForObject("select * from puzzle_ratings where user_id = ? for update", MAPPER, userId);
    }

    void save(long userId, PuzzleRatingState s) {
        jdbc.update("""
                update puzzle_ratings set rating = ?, rd = ?, volatility = ?, attempts = ?, solved = ?, streak = ?,
                       best_streak = ?, last_attempt_at = ? where user_id = ?""",
                s.rating().rating(), s.rating().rd(), s.rating().volatility(), s.attempts(), s.solved(), s.streak(),
                s.bestStreak(), s.lastAttemptAt() == null ? null : Timestamp.from(s.lastAttemptAt()), userId);
    }

    /** A player from a row with {@link #PLAYER_COLUMNS}. */
    static PlayerRef player(ResultSet rs) throws SQLException {
        double rd = rs.getDouble("player_rd");
        return new PlayerRef(rs.getLong("player_id"), rs.getString("username"), rs.getString("real_name"),
                (int) Math.round(rs.getDouble("player_rating")), (int) Math.round(rd), rd > Glicko2.PROVISIONAL_RD);
    }
}
