package no.trafonsjakk.improve;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import no.trafonsjakk.analysis.GameAccuracy;
import no.trafonsjakk.analysis.GameAccuracy.Score;
import no.trafonsjakk.analysis.MoveText;
import no.trafonsjakk.chess.Color;
import no.trafonsjakk.chess.Move;
import no.trafonsjakk.chess.Position;

/**
 * The mistakes and blunders in a game, from its saved engine analysis, judged exactly as the website's game
 * review judges them ({@code reviewGame} in {@code frontend/src/chess/analysis.ts}). Pure functions.
 */
public final class MistakeFinder {

    /** Lichess's thresholds: how many percentage points of winning chance a move gives away. */
    private static final double INACCURACY = 10;
    private static final double MISTAKE = 20;
    private static final double BLUNDER = 30;
    /** Losing a forced mate is forgiven while the position stays this easily won. */
    private static final double STILL_WON = 90;

    public enum Judgement { INACCURACY, MISTAKE, BLUNDER }

    /** The engine's view of one position: the score from White's side and its move (UCI), null when it has none. */
    public record Eval(Score score, String best) {
    }

    /**
     * A move that went wrong. {@code fen} is the position before it, {@code lastMove} the move that led there
     * (null before the first). The winning chances are the mover's, 0–100.
     */
    public record Found(int ply, Color side, String fen, String lastMove, String playedUci, String playedSan,
                        String bestUci, String bestSan, Judgement judgement, double winBefore, double winAfter) {
    }

    private MistakeFinder() {
    }

    /** Whether the move text replays as legal chess, read the same way as {@link #find}: worth analysing. */
    public static boolean replays(String moveText) {
        List<String> tokens = MoveText.tokens(moveText);
        if (tokens.isEmpty()) {
            return false;
        }
        Position position = Position.start();
        for (String token : tokens) {
            Optional<Move> move = read(position, token);
            if (move.isEmpty()) {
                return false;
            }
            position = position.play(move.get());
        }
        return true;
    }

    /**
     * Every mistake and blunder by either side (not inaccuracies), in order. {@code evals} has one entry per
     * position: the start, then after every move. Empty when the moves can't be replayed or the analysis doesn't
     * fit them. Moves without an engine move to compare with are left out.
     */
    public static List<Found> find(String moveText, List<Eval> evals) {
        List<String> tokens = MoveText.tokens(moveText);
        if (tokens.isEmpty() || evals.size() != tokens.size() + 1) {
            return List.of();
        }
        List<Found> out = new ArrayList<>();
        Position position = Position.start();
        String lastMove = null;
        for (int ply = 1; ply <= tokens.size(); ply++) {
            Optional<Move> played = read(position, tokens.get(ply - 1));
            if (played.isEmpty()) {
                return List.of();
            }
            Move move = played.get();
            Eval before = evals.get(ply - 1);
            Color side = position.turn();
            Optional<Move> best = position.parseUci(before.best());
            if (best.isPresent() && !best.get().equals(move)) {
                Judgement j = judge(side, before.score(), evals.get(ply).score());
                if (j == Judgement.MISTAKE || j == Judgement.BLUNDER) {
                    out.add(new Found(ply, side, position.fen(), lastMove, move.uci(), position.san(move), best.get().uci(),
                            position.san(best.get()), j, forSide(side, before.score()), forSide(side, evals.get(ply).score())));
                }
            }
            position = position.play(move);
            lastMove = move.uci();
        }
        return out;
    }

    /** How bad a move by {@code side} was, from the evaluations before and after it; null if it wasn't. */
    static Judgement judge(Color side, Score before, Score after) {
        double winAfter = forSide(side, after);
        double drop = forSide(side, before) - winAfter;
        Color other = side.other();
        Integer mateAgainstBefore = mateFor(before, other);
        Integer mateAgainstAfter = mateFor(after, other);
        boolean allowedMate = mateAgainstBefore == null && mateAgainstAfter != null && mateAgainstAfter > 0;
        Integer hadMate = mateFor(before, side);
        boolean missedMate = hadMate != null && hadMate > 0 && mateFor(after, side) == null;

        Judgement j = drop >= BLUNDER ? Judgement.BLUNDER
                : drop >= MISTAKE ? Judgement.MISTAKE
                : drop >= INACCURACY ? Judgement.INACCURACY
                : null;
        if (missedMate && winAfter < STILL_WON && j != Judgement.BLUNDER) {
            j = Judgement.MISTAKE;
        }
        if (allowedMate) {
            j = Judgement.BLUNDER;
        }
        return j;
    }

    /** A stored move in standard notation, or in long notation ("e2e4"), which the website also reads. */
    private static Optional<Move> read(Position position, String token) {
        // As forgiving as the website, which reads the moves with chess.js in non-strict mode
        Optional<Move> m = position.parseSanLoosely(token);
        return m.isPresent() ? m : position.parseUci(token);
    }

    private static double forSide(Color side, Score s) {
        double white = GameAccuracy.winPercent(s);
        return side == Color.WHITE ? white : 100 - white;
    }

    private static Integer mateFor(Score s, Color who) {
        return s.mate() != null && s.mateBy() == (who == Color.WHITE ? 'w' : 'b') ? s.mate() : null;
    }
}
