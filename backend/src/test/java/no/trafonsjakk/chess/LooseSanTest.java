package no.trafonsjakk.chess;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/**
 * Moves written the way people (and other programs) write them, read as forgivingly as the website reads
 * them (chess.js without strict mode), so the server and the browser agree on what a game's moves are.
 */
class LooseSanTest {

    private static String read(String fen, String san) {
        return Position.fromFen(fen).parseSanLoosely(san).map(Move::uci).orElse(null);
    }

    private static final String START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

    @Test
    void readsOrdinaryNotationAsUsual() {
        assertThat(read(START, "Nf3")).isEqualTo("g1f3");
        assertThat(read(START, "e4")).isEqualTo("e2e4");
        assertThat(read(START, "e4!?")).isEqualTo("e2e4");
    }

    @Test
    void acceptsMoreDisambiguationThanNeeded() {
        assertThat(read(START, "Ngf3")).isEqualTo("g1f3");
        assertThat(read(START, "N1f3")).isEqualTo("g1f3");
        assertThat(read(START, "Ng1f3")).isEqualTo("g1f3");
        assertThat(read(START, "Ng1-f3")).isEqualTo("g1f3");
    }

    @Test
    void acceptsLongNotationAndAMissingCaptureOrPromotionSign() {
        assertThat(read(START, "e2e4")).isEqualTo("e2e4");
        assertThat(read(START, "e2-e4")).isEqualTo("e2e4");
        String capture = "rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2";
        assertThat(read(capture, "ed5")).isEqualTo("e4d5");
        assertThat(read(capture, "Pe4xd5")).isEqualTo("e4d5");
        String promote = "7k/1P6/8/8/8/8/8/4K3 w - - 0 1";
        assertThat(read(promote, "b8Q")).isEqualTo("b7b8q");
        assertThat(read(promote, "b8=N")).isEqualTo("b7b8n");
        assertThat(read(promote, "b8")).as("like chess.js: the piece must be named").isNull();
    }

    @Test
    void stillRefusesWhatIsAmbiguousOrIllegal() {
        String twoKnights = "4k3/8/8/8/8/8/8/1N2KN2 w - - 0 1"; // Nb1 and Nf1 can both go to d2
        assertThat(read(twoKnights, "Nd2")).isNull();
        assertThat(read(twoKnights, "Nbd2")).isEqualTo("b1d2");
        assertThat(read(START, "Nf4")).isNull();
        assertThat(read(START, "Ke2")).isNull();
        assertThat(read(START, "hello")).isNull();
        assertThat(read(START, null)).isNull();
    }
}
