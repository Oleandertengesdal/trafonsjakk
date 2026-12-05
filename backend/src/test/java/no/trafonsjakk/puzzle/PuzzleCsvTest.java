package no.trafonsjakk.puzzle;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.StringReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.zip.GZIPInputStream;
import org.junit.jupiter.api.Test;

class PuzzleCsvTest {

    static final String HEADER = "id,fen,moves,rating,rating_deviation,popularity,plays,themes,game_url,opening_tags";

    @Test
    void parsesARow() {
        PuzzleCsv.Row r = PuzzleCsv.parse("00Sz9,1r4k1/p4ppp/4p3/p5n1/4P3/1P1N1PPq/QB3b1P/R5K1 w - - 0 30,d3f2 g5f3 g1h1 h3h2,"
                + "1008,82,90,819,kingsideAttack mate mateIn2 middlegame short,https://lichess.org/mJ2prRw1#59,"
                + "Sicilian_Defense Sicilian_Defense_Najdorf_Variation");
        assertThat(r.id()).isEqualTo("00Sz9");
        assertThat(r.fen()).isEqualTo("1r4k1/p4ppp/4p3/p5n1/4P3/1P1N1PPq/QB3b1P/R5K1 w - - 0 30");
        assertThat(r.moves()).containsExactly("d3f2", "g5f3", "g1h1", "h3h2");
        assertThat(r.rating()).isEqualTo(1008);
        assertThat(r.ratingDeviation()).isEqualTo(82);
        assertThat(r.popularity()).isEqualTo(90);
        assertThat(r.plays()).isEqualTo(819);
        assertThat(r.themes()).containsExactly("kingsideAttack", "mate", "mateIn2", "middlegame", "short");
        assertThat(r.gameUrl()).isEqualTo("https://lichess.org/mJ2prRw1#59");
        assertThat(r.openingTags()).containsExactly("Sicilian_Defense", "Sicilian_Defense_Najdorf_Variation");
    }

    @Test
    void emptyOptionalFields() {
        PuzzleCsv.Row r = PuzzleCsv.parse("abcde,8/8/8/8/8/8/k7/K7 w - - 0 1,a1b1 a2b2,1500,80,90,500,,,");
        assertThat(r.themes()).isEmpty();
        assertThat(r.gameUrl()).isNull();
        assertThat(r.openingTags()).isEmpty();
    }

    @Test
    void quotedFields() {
        assertThat(PuzzleCsv.fields("a,\"b,c\",\"say \"\"hi\"\"\",")).containsExactly("a", "b,c", "say \"hi\"", "");
    }

    @Test
    void rejectsBrokenRows() {
        assertThatThrownBy(() -> PuzzleCsv.parse("abcde,fen,a1b1 a2b2,1500,80,90,500,,"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> PuzzleCsv.parse("abcde,8/8/8/8/8/8/k7/K7 w - - 0 1,a1b1,1500,80,90,500,,,"))
                .as("needs the opponent's move and at least one answer").isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> PuzzleCsv.parse("abcde,8/8/8/8/8/8/k7/K7 w - - 0 1,a1b1 zz99,1500,80,90,500,,,"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> PuzzleCsv.parse("abcde,8/8/8/8/8/8/k7/K7 w - - 0 1,a1b1 a2b2,high,80,90,500,,,"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> PuzzleCsv.parse(",8/8/8/8/8/8/k7/K7 w - - 0 1,a1b1 a2b2,1500,80,90,500,,,"))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void readsAFileAndChecksTheHeader() throws IOException {
        String csv = HEADER + "\n"
                + "aaaaa,8/8/8/8/8/8/k7/K7 w - - 0 1,a1b1 a2b2,1500,80,90,500,endgame,,\n"
                + "\n"
                + "bbbbb,8/8/8/8/8/8/k7/K7 w - - 0 1,a1b1 a2b2 b1c1 b2c2,900,70,95,1000,mate mateIn2,https://lichess.org/x,\n";
        List<PuzzleCsv.Row> rows = new ArrayList<>();
        PuzzleCsv.read(new StringReader(csv), rows::add);
        assertThat(rows).extracting(PuzzleCsv.Row::id).containsExactly("aaaaa", "bbbbb");

        assertThatThrownBy(() -> PuzzleCsv.read(new StringReader("PuzzleId,FEN\n"), rows::add))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void theBundledFileParses() throws IOException {
        List<PuzzleCsv.Row> rows = new ArrayList<>();
        try (InputStream in = getClass().getResourceAsStream(PuzzleImporter.RESOURCE)) {
            assertThat(in).isNotNull();
            PuzzleCsv.read(new InputStreamReader(new GZIPInputStream(in), StandardCharsets.UTF_8), rows::add);
        }
        assertThat(rows).hasSize(19_398);
        assertThat(rows).allSatisfy(r -> assertThat(r.moves().size()).isGreaterThanOrEqualTo(2));
    }
}
