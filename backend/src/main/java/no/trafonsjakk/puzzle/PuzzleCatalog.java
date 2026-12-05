package no.trafonsjakk.puzzle;

import java.sql.Array;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Supplier;
import no.trafonsjakk.puzzle.PuzzleDtos.PuzzleDto;
import no.trafonsjakk.puzzle.PuzzleDtos.PuzzleTheme;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

/**
 * The puzzles themselves. They never change while the app runs, so the lists derived from all of them
 * (themes, daily candidates, the rush pool) are worked out once and kept; never while the table is still
 * empty, though, in case a request comes in before the import has finished.
 */
@Repository
public class PuzzleCatalog {

    /** How far from the player's rating to look for a new puzzle, in turn; then anywhere. */
    private static final int[] WINDOWS = {100, 200, 400, 800, 1600};
    static final int DAILY_MIN_POPULARITY = 90;
    static final int DAILY_MIN_RATING = 1300;
    static final int DAILY_MAX_RATING = 2000;

    private static final String COLUMNS = "p.id, p.fen, p.moves, p.rating, p.themes, p.game_url, p.opening_tags";
    private static final RowMapper<PuzzleDto> MAPPER = (rs, i) -> new PuzzleDto(rs.getString("id"), rs.getString("fen"),
            List.of(rs.getString("moves").split(" ")), rs.getInt("rating"), strings(rs.getArray("themes")),
            rs.getString("game_url"), strings(rs.getArray("opening_tags")));

    /** What a rated attempt is played against. */
    record Difficulty(int rating, int rd) {
    }

    private final JdbcTemplate jdbc;
    private final Lazy<List<PuzzleTheme>> themes;
    private final Lazy<Set<String>> themeNames;
    private final Lazy<List<String>> dailyCandidates;
    private final Lazy<List<RushLadder.Candidate>> rushPool;

    public PuzzleCatalog(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
        this.themes = new Lazy<>(() -> List.copyOf(jdbc.query("""
                select t.theme, count(*) as n from puzzles p cross join unnest(p.themes) as t(theme)
                group by t.theme order by n desc, t.theme""", (rs, i) -> new PuzzleTheme(rs.getString("theme"), rs.getInt("n")))));
        this.themeNames = new Lazy<>(() -> Set.copyOf(themes().stream().map(PuzzleTheme::theme).toList()));
        this.dailyCandidates = new Lazy<>(() -> List.copyOf(jdbc.queryForList(
                "select id from puzzles where popularity >= ? and rating between ? and ? order by id", String.class,
                DAILY_MIN_POPULARITY, DAILY_MIN_RATING, DAILY_MAX_RATING)));
        this.rushPool = new Lazy<>(() -> List.copyOf(jdbc.query(
                "select id, rating, array_length(string_to_array(moves, ' '), 1) as n from puzzles",
                (rs, i) -> new RushLadder.Candidate(rs.getString("id"), rs.getInt("rating"),
                        RushLadder.Candidate.isShort(rs.getInt("n"))))));
    }

    public Optional<PuzzleDto> find(String id) {
        return jdbc.query("select " + COLUMNS + " from puzzles p where p.id = ?", MAPPER, id).stream().findFirst();
    }

    Optional<Difficulty> difficulty(String id) {
        return jdbc.query("select rating, rating_deviation from puzzles where id = ?",
                (rs, i) -> new Difficulty(rs.getInt("rating"), rs.getInt("rating_deviation")), id).stream().findFirst();
    }

    /** The puzzles with these ids, in the same order (unknown ids are left out). */
    List<PuzzleDto> findAll(List<String> ids) {
        Map<String, PuzzleDto> byId = new HashMap<>();
        for (PuzzleDto p : jdbc.query("select " + COLUMNS + " from puzzles p where p.id = any(string_to_array(?, ' '))",
                MAPPER, String.join(" ", ids))) {
            byId.put(p.id(), p);
        }
        return ids.stream().map(byId::get).filter(p -> p != null).toList();
    }

    /**
     * A random puzzle the player has never tried, as close to {@code rating} as there is: within ±100 if
     * possible, otherwise ever wider. {@code theme} null: any. {@code except}: a puzzle to leave out (today's
     * daily), or null.
     */
    Optional<PuzzleDto> next(long userId, int rating, String theme, String except) {
        String where = " where not exists (select 1 from puzzle_attempts a where a.user_id = ? and a.puzzle_id = p.id)"
                + " and p.id is distinct from ?"
                + (theme == null ? "" : " and p.themes @> array[?]::text[]");
        List<Object> args = new ArrayList<>();
        args.add(userId);
        args.add(except);
        if (theme != null) {
            args.add(theme);
        }
        for (int w : WINDOWS) {
            List<Object> bounded = new ArrayList<>(args);
            bounded.add(rating - w);
            bounded.add(rating + w);
            Optional<PuzzleDto> found = random(where + " and p.rating between ? and ?", bounded);
            if (found.isPresent()) {
                return found;
            }
        }
        return random(where, args);
    }

    private Optional<PuzzleDto> random(String where, List<Object> args) {
        return jdbc.query("select " + COLUMNS + " from puzzles p" + where + " order by random() limit 1", MAPPER,
                args.toArray()).stream().findFirst();
    }

    /** Every theme with its number of puzzles, most common first. */
    public List<PuzzleTheme> themes() {
        return themes.get();
    }

    boolean isTheme(String theme) {
        return themeNames.get().contains(theme);
    }

    /** Puzzles fit to be the puzzle of the day: well liked, neither too easy nor too hard. In id order. */
    List<String> dailyCandidates() {
        return dailyCandidates.get();
    }

    List<RushLadder.Candidate> rushPool() {
        return rushPool.get();
    }

    private static List<String> strings(Array array) throws SQLException {
        if (array == null) {
            return List.of();
        }
        return List.of((String[]) array.getArray());
    }

    /** Worked out on first use, and kept once there is something to keep. */
    private static final class Lazy<T extends Collection<?>> {
        private final Supplier<T> load;
        private volatile T value;

        Lazy(Supplier<T> load) {
            this.load = load;
        }

        T get() {
            T v = value;
            if (v == null) {
                v = load.get();
                if (!v.isEmpty()) {
                    value = v;
                }
            }
            return v;
        }
    }
}
