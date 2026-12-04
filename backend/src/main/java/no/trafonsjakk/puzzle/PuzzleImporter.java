package no.trafonsjakk.puzzle;

import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.zip.GZIPInputStream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Loads the bundled puzzle set into {@code puzzles} at startup, before the server takes requests (so no one
 * is served from an empty or half-filled table, and the catalog's cached lists are built from the whole set).
 * Puzzles already there are kept; a bundle with more puzzles than the table adds the new ones. All in one
 * transaction, so a failed import leaves nothing behind and is tried again at the next start.
 */
@Component
public class PuzzleImporter implements SmartInitializingSingleton {

    static final String RESOURCE = "/puzzles/lichess-puzzles.csv.gz";

    private static final Logger log = LoggerFactory.getLogger(PuzzleImporter.class);
    private static final int BATCH = 1000;
    private static final String INSERT = """
            insert into puzzles (id, fen, moves, rating, rating_deviation, popularity, plays, themes, game_url, opening_tags)
            values (?, ?, ?, ?, ?, ?, ?, string_to_array(?, ' '), ?, string_to_array(?, ' '))
            on conflict (id) do nothing""";

    private final JdbcTemplate jdbc;
    private final TransactionTemplate tx;

    public PuzzleImporter(JdbcTemplate jdbc, PlatformTransactionManager txManager) {
        this.jdbc = jdbc;
        this.tx = new TransactionTemplate(txManager);
    }

    /** Runs once all beans (Flyway included) are ready, and before the web server starts. */
    @Override
    public void afterSingletonsInstantiated() {
        try {
            importMissing();
        } catch (RuntimeException e) {
            log.warn("Importing the puzzles failed", e);
        }
    }

    /** Returns the number of puzzles read from the bundle (0 if the table already had at least as many). */
    public int importMissing() {
        Integer have = jdbc.queryForObject("select count(*) from puzzles", Integer.class);
        if (have != null && have >= bundled()) {
            return 0;
        }
        long start = System.nanoTime();
        Integer count = tx.execute(s -> {
            try (InputStream raw = PuzzleImporter.class.getResourceAsStream(RESOURCE)) {
                if (raw == null) {
                    throw new IllegalStateException("Missing " + RESOURCE);
                }
                return insertAll(new InputStreamReader(new GZIPInputStream(raw, 1 << 16), StandardCharsets.UTF_8));
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
        });
        log.info("Imported {} puzzles in {} ms", count, (System.nanoTime() - start) / 1_000_000);
        return count == null ? 0 : count;
    }

    /** The number of puzzles in the bundle (a quick count of its lines, without the header). */
    static int bundled() {
        try (InputStream raw = PuzzleImporter.class.getResourceAsStream(RESOURCE)) {
            if (raw == null) {
                throw new IllegalStateException("Missing " + RESOURCE);
            }
            int lines = 0;
            byte[] buffer = new byte[1 << 16];
            try (InputStream in = new GZIPInputStream(raw, 1 << 16)) {
                for (int n; (n = in.read(buffer)) > 0; ) {
                    for (int i = 0; i < n; i++) {
                        if (buffer[i] == '\n') {
                            lines++;
                        }
                    }
                }
            }
            return lines - 1;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private int insertAll(InputStreamReader in) throws IOException {
        List<Object[]> batch = new ArrayList<>(BATCH);
        int[] total = {0};
        PuzzleCsv.read(in, row -> {
            batch.add(new Object[]{row.id(), row.fen(), String.join(" ", row.moves()), row.rating(), row.ratingDeviation(),
                    row.popularity(), row.plays(), String.join(" ", row.themes()), row.gameUrl(),
                    String.join(" ", row.openingTags())});
            if (batch.size() == BATCH) {
                total[0] += flush(batch);
            }
        });
        return total[0] + flush(batch);
    }

    private int flush(List<Object[]> batch) {
        int n = batch.size();
        if (n > 0) {
            jdbc.batchUpdate(INSERT, batch);
            batch.clear();
        }
        return n;
    }
}
