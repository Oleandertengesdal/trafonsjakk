package no.trafonsjakk.puzzle;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.Reader;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;
import java.util.regex.Pattern;

/**
 * Reads the bundled puzzle set: CSV with the header {@value #HEADER}, as written by
 * {@code scripts/build_puzzles.py} from the Lichess puzzle database. Moves, themes and opening tags are
 * space-separated; the game link and the opening tags may be empty.
 */
final class PuzzleCsv {

    static final String HEADER = "id,fen,moves,rating,rating_deviation,popularity,plays,themes,game_url,opening_tags";

    private static final Pattern UCI = Pattern.compile("[a-h][1-8][a-h][1-8][qrbn]?");

    record Row(String id, String fen, List<String> moves, int rating, int ratingDeviation, int popularity, int plays,
               List<String> themes, String gameUrl, List<String> openingTags) {
    }

    private PuzzleCsv() {
    }

    /** Every row of the file, in order. Throws {@link IllegalArgumentException} on a bad header or row. */
    static void read(Reader in, Consumer<Row> rows) throws IOException {
        BufferedReader lines = in instanceof BufferedReader b ? b : new BufferedReader(in);
        String header = lines.readLine();
        if (header == null || !header.strip().equals(HEADER)) {
            throw new IllegalArgumentException("Unexpected header: " + header);
        }
        int n = 1;
        for (String line = lines.readLine(); line != null; line = lines.readLine()) {
            n++;
            if (line.isBlank()) {
                continue;
            }
            try {
                rows.accept(parse(line));
            } catch (IllegalArgumentException e) {
                throw new IllegalArgumentException("Line " + n + ": " + e.getMessage(), e);
            }
        }
    }

    static Row parse(String line) {
        List<String> f = fields(line);
        if (f.size() != 10) {
            throw new IllegalArgumentException("Expected 10 fields, got " + f.size());
        }
        String id = f.get(0).strip();
        if (id.isEmpty() || id.length() > 10) {
            throw new IllegalArgumentException("Bad id: " + id);
        }
        List<String> moves = words(f.get(2));
        if (moves.size() < 2 || !moves.stream().allMatch(m -> UCI.matcher(m).matches())) {
            throw new IllegalArgumentException("Bad moves: " + f.get(2));
        }
        String url = f.get(8).strip();
        return new Row(id, f.get(1).strip(), moves, number(f.get(3)), number(f.get(4)), number(f.get(5)), number(f.get(6)),
                words(f.get(7)), url.isEmpty() ? null : url, words(f.get(9)));
    }

    /** Splits one CSV line; fields may be quoted, with "" for a quote inside. */
    static List<String> fields(String line) {
        List<String> out = new ArrayList<>();
        StringBuilder cur = new StringBuilder();
        boolean quoted = false;
        for (int i = 0; i < line.length(); i++) {
            char c = line.charAt(i);
            if (quoted) {
                if (c == '"' && i + 1 < line.length() && line.charAt(i + 1) == '"') {
                    cur.append('"');
                    i++;
                } else if (c == '"') {
                    quoted = false;
                } else {
                    cur.append(c);
                }
            } else if (c == '"') {
                quoted = true;
            } else if (c == ',') {
                out.add(cur.toString());
                cur.setLength(0);
            } else {
                cur.append(c);
            }
        }
        out.add(cur.toString());
        return out;
    }

    private static List<String> words(String s) {
        String t = s.strip();
        return t.isEmpty() ? List.of() : List.of(t.split("\\s+"));
    }

    private static int number(String s) {
        try {
            return Integer.parseInt(s.strip());
        } catch (NumberFormatException e) {
            throw new IllegalArgumentException("Not a number: " + s);
        }
    }
}
