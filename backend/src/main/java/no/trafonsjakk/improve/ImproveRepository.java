package no.trafonsjakk.improve;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import no.trafonsjakk.game.GameMode;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

/** A player's analysed games and their tries at the positions they went wrong in ({@code improve_attempts}). */
@Repository
public class ImproveRepository {

    /** A confirmed game with moves, and its saved analysis ({@code analysisHash} and {@code evals} null without one). */
    public record GameRow(long gameId, long whiteId, long blackId, GameMode mode, Instant playedAt, String moves,
                          String analysisHash, String evals) {
    }

    /** One position as the player has tried it, on the moves with {@code movesHash}. */
    public record TryKey(long gameId, int ply, String movesHash) {
    }

    public record Tries(int attempts, boolean solved) {
        static final Tries NONE = new Tries(0, false);
    }

    private static final RowMapper<GameRow> GAME_ROW = (rs, i) -> new GameRow(rs.getLong("id"), rs.getLong("white_id"),
            rs.getLong("black_id"), GameMode.valueOf(rs.getString("mode")), rs.getTimestamp("played_at").toInstant(),
            rs.getString("moves"), rs.getString("moves_hash"), rs.getString("evals"));

    private static final String GAMES = """
            select g.id, g.white_id, g.black_id, g.mode, g.played_at, g.moves, a.moves_hash, a.evals
            from games g
            left join game_analyses a on a.game_id = g.id
            where g.status = 'CONFIRMED' and g.moves is not null and (g.white_id = ? or g.black_id = ?)
            """;

    private final JdbcTemplate jdbc;

    public ImproveRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** The player's confirmed games with moves, newest first. */
    public List<GameRow> games(long userId) {
        return jdbc.query(GAMES + " order by g.played_at desc, g.id desc", GAME_ROW, userId, userId);
    }

    /** One of them. */
    public Optional<GameRow> game(long userId, long gameId) {
        return jdbc.query(GAMES + " and g.id = ?", GAME_ROW, userId, userId, gameId).stream().findFirst();
    }

    public Map<TryKey, Tries> tries(long userId) {
        Map<TryKey, Tries> out = new HashMap<>();
        jdbc.query("""
                select game_id, ply, moves_hash, count(*) as attempts, bool_or(solved) as solved
                from improve_attempts where user_id = ? group by game_id, ply, moves_hash""",
                rs -> {
                    out.put(new TryKey(rs.getLong("game_id"), rs.getInt("ply"), rs.getString("moves_hash")),
                            new Tries(rs.getInt("attempts"), rs.getBoolean("solved")));
                }, userId);
        return out;
    }

    public Tries tries(long userId, TryKey key) {
        return jdbc.queryForObject("""
                select count(*) as attempts, coalesce(bool_or(solved), false) as solved
                from improve_attempts where user_id = ? and game_id = ? and ply = ? and moves_hash = ?""",
                (rs, i) -> new Tries(rs.getInt("attempts"), rs.getBoolean("solved")),
                userId, key.gameId(), key.ply(), key.movesHash());
    }

    public void insert(long userId, TryKey key, boolean solved, Instant at) {
        jdbc.update("insert into improve_attempts (user_id, game_id, ply, moves_hash, solved, attempted_at) values (?, ?, ?, ?, ?, ?)",
                userId, key.gameId(), key.ply(), key.movesHash(), solved, Timestamp.from(at));
    }
}
