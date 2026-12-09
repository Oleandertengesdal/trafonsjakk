package no.trafonsjakk.rating;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import no.trafonsjakk.game.GameMode;
import no.trafonsjakk.user.PlayerRef;
import no.trafonsjakk.user.User;
import no.trafonsjakk.user.UserRepository;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Leaderboards, one per rating pool (over the board, online). Players with at least {@link #RANKED_MIN_GAMES}
 * games in the pool are ranked by rating; the others follow, unranked. A rating can still be uncertain
 * (RD above 110, shown as "?") when it is ranked: in a small club, where many games are between players of
 * very different strength, the uncertainty shrinks slowly, and ranking only certain ratings left players with
 * a dozen games and the best results below someone with a lower rating. The online table only lists players
 * with an online game.
 * Wins, draws, losses and the recent trend are counted by the database, so a request never loads the
 * games themselves (or their moves).
 */
@Service
public class LeaderboardService {

    public record Row(Integer rank, PlayerRef player, int games, int wins, int draws, int losses,
                      Instant lastPlayedAt, int trend) {
    }

    private static final int TREND_GAMES = 5;

    /** Games in a pool before a player gets a rank in it. */
    public static final int RANKED_MIN_GAMES = 5;

    /** Wins, draws and losses per player over all confirmed games of one mode. */
    private static final String RECORD_SQL = """
            select user_id,
                   count(*) filter (where score = 1)   as wins,
                   count(*) filter (where score = 0.5) as draws,
                   count(*) filter (where score = 0)   as losses
            from (select white_id as user_id,
                         case result when 'WHITE_WIN' then 1 when 'DRAW' then 0.5 else 0 end as score
                  from games where status = 'CONFIRMED' and mode = ?
                  union all
                  select black_id as user_id,
                         case result when 'BLACK_WIN' then 1 when 'DRAW' then 0.5 else 0 end as score
                  from games where status = 'CONFIRMED' and mode = ?) scores
            group by user_id""";

    /** Per player: the rating after their latest game and the rating before the first of their last few. */
    private static final String TREND_SQL = """
            select user_id,
                   max(rating_after) filter (where rn = 1)    as last_after,
                   max(rating_before) filter (where rn = span) as first_before
            from (select user_id, rating_before, rating_after,
                         row_number() over (partition by user_id order by played_at desc, game_id desc) as rn,
                         least(count(*) over (partition by user_id), ?) as span
                  from rating_history where pool = ?) recent
            where rn <= span
            group by user_id""";

    /** Empty when the player is disabled or hasn't played enough games. */
    private static final String RANK_SQL = """
            select 1 + (select count(*) from users o
                        where o.enabled and o.rated_games >= ? and o.rating > u.rating) as rank
            from users u
            where u.id = ? and u.enabled and u.rated_games >= ?""";

    private static final String ONLINE_RANK_SQL = """
            select 1 + (select count(*) from users o
                        where o.enabled and o.online_rated_games >= ? and o.online_rating > u.online_rating) as rank
            from users u
            where u.id = ? and u.enabled and u.online_rated_games >= ?""";

    private final UserRepository users;
    private final JdbcTemplate jdbc;

    public LeaderboardService(UserRepository users, JdbcTemplate jdbc) {
        this.users = users;
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    public List<Row> leaderboard() {
        return leaderboard(GameMode.OTB);
    }

    @Transactional(readOnly = true)
    public List<Row> leaderboard(GameMode pool) {
        boolean online = pool == GameMode.ONLINE;
        Map<Long, int[]> wdl = new HashMap<>();
        jdbc.query(RECORD_SQL, rs -> {
            wdl.put(rs.getLong("user_id"), new int[]{rs.getInt("wins"), rs.getInt("draws"), rs.getInt("losses")});
        }, pool.name(), pool.name());
        Map<Long, Integer> trends = new HashMap<>();
        jdbc.query(TREND_SQL, rs -> {
            trends.put(rs.getLong("user_id"), (int) Math.round(rs.getDouble("last_after") - rs.getDouble("first_before")));
        }, TREND_GAMES, pool.name());

        List<User> all = new ArrayList<>(users.findByEnabledTrueOrderByRatingDesc());
        if (online) {
            all.removeIf(u -> u.getOnlineRatedGames() == 0);
            all.sort(Comparator.comparing((User u) -> u.getOnlineRatedGames() < RANKED_MIN_GAMES)
                    .thenComparing(Comparator.comparingDouble(User::getOnlineRating).reversed()));
        } else {
            all.sort(Comparator.comparing((User u) -> u.getRatedGames() < RANKED_MIN_GAMES)
                    .thenComparing(Comparator.comparingDouble(User::getRating).reversed()));
        }

        // Competition ranking ("1, 2, 2, 4"), as rankOf counts it: equal ratings share a rank
        List<Row> rows = new ArrayList<>(all.size());
        int ranked = 0;
        int rank = 0;
        double previous = Double.NaN;
        for (User u : all) {
            int[] r = wdl.getOrDefault(u.getId(), new int[3]);
            int played = online ? u.getOnlineRatedGames() : u.getRatedGames();
            Integer rk = null;
            if (played >= RANKED_MIN_GAMES) {
                double rating = online ? u.getOnlineRating() : u.getRating();
                ranked++;
                if (rating != previous) {
                    rank = ranked;
                    previous = rating;
                }
                rk = rank;
            }
            rows.add(new Row(rk, PlayerRef.of(u, pool), r[0] + r[1] + r[2], r[0], r[1], r[2],
                    online ? u.getOnlineLastGameAt() : u.getLastGameAt(), trends.getOrDefault(u.getId(), 0)));
        }
        return rows;
    }

    /** Rank on the over-the-board table, or null with too few games or when disabled. */
    @Transactional(readOnly = true)
    public Integer rankOf(long userId) {
        List<Integer> rank = jdbc.query(RANK_SQL, (rs, i) -> rs.getInt("rank"),
                RANKED_MIN_GAMES, userId, RANKED_MIN_GAMES);
        return rank.isEmpty() ? null : rank.getFirst();
    }

    /** Rank on the online table, or null with too few online games or when disabled. */
    @Transactional(readOnly = true)
    public Integer onlineRankOf(long userId) {
        List<Integer> rank = jdbc.query(ONLINE_RANK_SQL, (rs, i) -> rs.getInt("rank"),
                RANKED_MIN_GAMES, userId, RANKED_MIN_GAMES);
        return rank.isEmpty() ? null : rank.getFirst();
    }
}
