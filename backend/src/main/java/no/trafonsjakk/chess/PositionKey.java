package no.trafonsjakk.chess;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

/**
 * An opaque key for a position, for fair play ({@code no.trafonsjakk.online.FairPlay}): the SHA-256 of the
 * piece placement and the side to move only ("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b"), in hex,
 * cut to 16 bytes. Castling rights, en passant and the move counters are left out on purpose, so shuffling
 * a rook out and back (which only loses castling rights) or another move order still gives the same key.
 * <p>
 * The website computes the same key ({@code positionKey} in {@code frontend/src/chess/fairPlay.ts}); both
 * test suites check the same FENs against the same keys ({@code PositionKeyTest}, {@code fairPlay.test.ts}).
 */
public final class PositionKey {

    /** Hex characters kept: 16 bytes. */
    static final int LENGTH = 32;

    private PositionKey() {
    }

    public static String of(Position p) {
        return ofFen(p.fen());
    }

    /** The key of a FEN (only its first two fields are read). */
    public static String ofFen(String fen) {
        String[] f = fen.trim().split("\\s+");
        if (f.length < 2) {
            throw new IllegalArgumentException("Not a FEN: " + fen);
        }
        return hash(f[0] + " " + f[1]);
    }

    static String hash(String normalised) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(normalised.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest).substring(0, LENGTH);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
