package no.trafonsjakk.chess;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * The fair-play position key. The website computes the same keys: these FENs and keys are also in
 * {@code frontend/src/chess/fairPlay.test.ts}; change both together.
 */
class PositionKeyTest {

    @ParameterizedTest
    @CsvSource(delimiter = '|', textBlock = """
            rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1                      | 590555c8ebfb2ec8067345477efc61e5
            rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1                   | 44cb2e0399471f744e1c98bc59eff831
            rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1                    | 44cb2e0399471f744e1c98bc59eff831
            r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3              | 68ca1e5ebb57f9ed9f886df6cd9788f5
            r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w - - 6 5                 | 68ca1e5ebb57f9ed9f886df6cd9788f5
            r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 2 3              | 78c8b3995dd43da338a4fec41e2e2e27
            r1bqk2r/2ppbppp/p1n2n2/1p2p3/B3P3/5N2/PPPP1PPP/RNBQR1K1 w kq - 0 7            | a7f606a73d5f78e5cbc7fdc7faa1ba74
            rnbq1rk1/ppp1bpp1/4pn1p/3p2B1/2PP4/2N1PN2/PP3PPP/R2QKB1R w KQ - 0 7           | 178f15b9730e8b54d18872352e7a3be5
            """)
    void sharedTestVectors(String fen, String key) {
        assertThat(PositionKey.ofFen(fen)).isEqualTo(key);
        assertThat(PositionKey.of(Position.fromFen(fen))).isEqualTo(key);
    }

    @Test
    void onlyThePiecesAndTheSideToMoveCount() {
        // 1. e4 e5 2. Nf3 Nc6 with castling rights, and the same position after the kings walked out and back
        Position direct = ChessGame.fromMoveText("1. e4 e5 2. Nf3 Nc6").position();
        Position shuffled = ChessGame.fromMoveText("1. e4 e5 2. Ke2 Ke7 3. Ke1 Ke8 4. Nf3 Nc6").position();
        assertThat(shuffled.repetitionKey()).isNotEqualTo(direct.repetitionKey());
        assertThat(PositionKey.of(shuffled)).isEqualTo(PositionKey.of(direct));
        // Another move order
        assertThat(PositionKey.of(ChessGame.fromMoveText("1. Nf3 Nc6 2. e4 e5").position())).isEqualTo(PositionKey.of(direct));
        // The same pieces with the other side to move are another position
        assertThat(PositionKey.of(ChessGame.fromMoveText("1. e4 e5 2. Nf3").position())).isNotEqualTo(PositionKey.of(direct));
        assertThat(PositionKey.of(direct)).hasSize(32).matches("[0-9a-f]+");
    }
}
