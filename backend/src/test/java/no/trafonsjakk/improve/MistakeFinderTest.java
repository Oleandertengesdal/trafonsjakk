package no.trafonsjakk.improve;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import java.util.ArrayList;
import java.util.List;
import no.trafonsjakk.analysis.GameAccuracy;
import no.trafonsjakk.analysis.GameAccuracy.Score;
import no.trafonsjakk.chess.Color;
import no.trafonsjakk.improve.MistakeFinder.Eval;
import no.trafonsjakk.improve.MistakeFinder.Found;
import no.trafonsjakk.improve.MistakeFinder.Judgement;
import org.junit.jupiter.api.Test;

class MistakeFinderTest {

    /** 1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6?? 4. Qxf7# */
    static final String SCHOLARS_MATE = "1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#";

    /** A centipawn score that gives White this chance of winning (the inverse of the website's curve). */
    static Score cpFor(double whiteWin) {
        double t = whiteWin / 50;
        return Score.cp((int) Math.round(-Math.log(2 / t - 1) / 0.00368208));
    }

    static double win(Score s) {
        return GameAccuracy.winPercent(s);
    }

    /** White's move from an even position to one where White has {@code after}. */
    static Judgement whiteDropsTo(double after) {
        return MistakeFinder.judge(Color.WHITE, Score.cp(0), cpFor(after));
    }

    @Test
    void theDropInTheMoversWinningChanceDecides() {
        assertThat(whiteDropsTo(50 - 9.8)).isNull();
        assertThat(whiteDropsTo(50 - 10.2)).isEqualTo(Judgement.INACCURACY);
        assertThat(whiteDropsTo(50 - 19.8)).isEqualTo(Judgement.INACCURACY);
        assertThat(whiteDropsTo(50 - 20.2)).isEqualTo(Judgement.MISTAKE);
        assertThat(whiteDropsTo(50 - 29.8)).isEqualTo(Judgement.MISTAKE);
        assertThat(whiteDropsTo(50 - 30.2)).isEqualTo(Judgement.BLUNDER);
        assertThat(whiteDropsTo(90)).as("getting better is never a mistake").isNull();
    }

    @Test
    void blacksDropIsMeasuredFromBlacksSide() {
        assertThat(MistakeFinder.judge(Color.BLACK, Score.cp(0), cpFor(50 + 25))).isEqualTo(Judgement.MISTAKE);
        assertThat(MistakeFinder.judge(Color.BLACK, Score.cp(0), cpFor(50 + 35))).isEqualTo(Judgement.BLUNDER);
        assertThat(MistakeFinder.judge(Color.BLACK, Score.cp(0), cpFor(50 - 35))).isNull();
    }

    @Test
    void allowingAForcedMateIsABlunderEvenWhenAlreadyLost() {
        // White is at 2.5 %: the drop to 0 is small, but now the mate is forced
        assertThat(MistakeFinder.judge(Color.WHITE, Score.cp(-1000), Score.mate(5, 'b'))).isEqualTo(Judgement.BLUNDER);
        assertThat(MistakeFinder.judge(Color.BLACK, Score.cp(1000), Score.mate(3, 'w'))).isEqualTo(Judgement.BLUNDER);
        // Already being mated: a slower or faster mate isn't "allowing" one
        assertThat(MistakeFinder.judge(Color.WHITE, Score.mate(3, 'b'), Score.mate(2, 'b'))).isNull();
    }

    @Test
    void losingAForcedMateIsAMistakeUnlessStillEasilyWon() {
        assertThat(win(Score.cp(600))).isGreaterThan(90);
        assertThat(MistakeFinder.judge(Color.WHITE, Score.mate(3, 'w'), Score.cp(600))).isNull();
        assertThat(win(Score.cp(450))).isBetween(80.0, 90.0);
        assertThat(MistakeFinder.judge(Color.WHITE, Score.mate(3, 'w'), Score.cp(450)))
                .as("a 16-point drop alone would only be an inaccuracy").isEqualTo(Judgement.MISTAKE);
        assertThat(MistakeFinder.judge(Color.WHITE, Score.mate(3, 'w'), Score.cp(0))).isEqualTo(Judgement.BLUNDER);
        assertThat(MistakeFinder.judge(Color.BLACK, Score.mate(2, 'b'), Score.cp(-450))).isEqualTo(Judgement.MISTAKE);
        // Keeping the mate, or delivering it, is fine
        assertThat(MistakeFinder.judge(Color.WHITE, Score.mate(3, 'w'), Score.mate(2, 'w'))).isNull();
        assertThat(MistakeFinder.judge(Color.WHITE, Score.mate(1, 'w'), Score.mate(0, 'w'))).isNull();
    }

    /** Even evaluations, the engine always suggesting {@code best}, except where changed. */
    static List<Eval> even(int positions) {
        List<Eval> out = new ArrayList<>();
        for (int i = 0; i < positions; i++) {
            out.add(new Eval(Score.cp(0), null));
        }
        return out;
    }

    static List<Eval> scholarsMateEvals() {
        List<Eval> e = even(8);
        e.set(0, new Eval(Score.cp(30), "e2e4"));
        e.set(1, new Eval(Score.cp(30), "c7c5"));
        e.set(2, new Eval(Score.cp(30), "g1f3"));
        e.set(3, new Eval(Score.cp(-120), "b8c6")); // 2. Qh5 is only an inaccuracy
        e.set(4, new Eval(Score.cp(-120), "g8f6"));
        e.set(5, new Eval(Score.cp(50), "d8e7"));
        e.set(6, new Eval(Score.mate(1, 'w'), "h5f7"));
        e.set(7, new Eval(Score.mate(0, 'w'), null));
        return e;
    }

    @Test
    void findsTheBlunderWithThePositionBeforeItAndTheEnginesMove() {
        List<Found> found = MistakeFinder.find(SCHOLARS_MATE, scholarsMateEvals());
        assertThat(found).hasSize(1);
        Found f = found.getFirst();
        assertThat(f.ply()).isEqualTo(6);
        assertThat(f.side()).isEqualTo(Color.BLACK);
        assertThat(f.fen()).isEqualTo("r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3");
        assertThat(f.lastMove()).isEqualTo("f1c4");
        assertThat(f.playedUci()).isEqualTo("g8f6");
        assertThat(f.playedSan()).isEqualTo("Nf6");
        assertThat(f.bestUci()).isEqualTo("d8e7");
        assertThat(f.bestSan()).isEqualTo("Qe7");
        assertThat(f.judgement()).isEqualTo(Judgement.BLUNDER);
        assertThat(f.winBefore()).isCloseTo(100 - win(Score.cp(50)), within(1e-9));
        assertThat(f.winAfter()).isZero();
    }

    @Test
    void theEnginesOwnMoveIsNeverAMistake() {
        List<Eval> e = scholarsMateEvals();
        // 3... Nf6 was the engine's choice: no matter what the numbers say
        e.set(5, new Eval(Score.cp(50), "g8f6"));
        assertThat(MistakeFinder.find(SCHOLARS_MATE, e)).isEmpty();
    }

    @Test
    void positionsWithoutAnEngineMoveAreSkipped() {
        List<Eval> e = scholarsMateEvals();
        e.set(5, new Eval(Score.cp(50), null));
        assertThat(MistakeFinder.find(SCHOLARS_MATE, e)).isEmpty();
        // Nor an engine move that isn't legal there (a broken analysis)
        e.set(5, new Eval(Score.cp(50), "a1a8"));
        assertThat(MistakeFinder.find(SCHOLARS_MATE, e)).isEmpty();
    }

    @Test
    void theFirstMoveHasNoMoveBeforeIt() {
        List<Eval> e = even(3);
        e.set(0, new Eval(Score.cp(0), "e2e4"));
        e.set(1, new Eval(Score.cp(-400), "e7e5"));
        List<Found> found = MistakeFinder.find("1. f3 e5", e);
        assertThat(found).hasSize(1);
        Found f = found.getFirst();
        assertThat(f.ply()).isEqualTo(1);
        assertThat(f.side()).isEqualTo(Color.WHITE);
        assertThat(f.lastMove()).isNull();
        assertThat(f.fen()).isEqualTo("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
        assertThat(f.playedUci()).isEqualTo("f2f3");
        assertThat(f.bestSan()).isEqualTo("e4");
        assertThat(f.winBefore()).isEqualTo(50);
        assertThat(f.judgement()).isEqualTo(Judgement.BLUNDER);
    }

    @Test
    void castlingAndPromotionAreWrittenAsTheEngineWritesThem() {
        String moves = "1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O";
        List<Eval> e = even(8);
        e.set(6, new Eval(Score.cp(0), "e1g1"));
        e.set(7, new Eval(Score.cp(-900), null));
        assertThat(MistakeFinder.find(moves, e)).as("O-O is e1g1, the engine's move").isEmpty();
        e.set(6, new Eval(Score.cp(0), "d2d3"));
        Found f = MistakeFinder.find(moves, e).getFirst();
        assertThat(f.playedUci()).isEqualTo("e1g1");
        assertThat(f.playedSan()).isEqualTo("O-O");
    }

    @Test
    void movesInOtherNotationsAreReadLikeTheWebsiteReadsThem() {
        String moves = "[Event \"Club\"]\n1.e4 {good} e5 2. Qh5?! (2. Nf3) Nc6 3. Bc4 Nf6?? 4. Qxf7# 1-0";
        assertThat(MistakeFinder.find(moves, scholarsMateEvals())).extracting(Found::ply).containsExactly(6);
    }

    @Test
    void anAnalysisThatDoesntFitTheMovesGivesNothing() {
        assertThat(MistakeFinder.find(SCHOLARS_MATE, scholarsMateEvals().subList(0, 7))).isEmpty();
        assertThat(MistakeFinder.find("1. e4 e5 2. Ke3 Nc6 3. Bc4 Nf6 4. Qxf7#", scholarsMateEvals())).isEmpty();
        assertThat(MistakeFinder.find(null, List.of(new Eval(Score.cp(0), "e2e4")))).isEmpty();
    }

    @Test
    void knowsWhetherAMoveTextCanBeReplayed() {
        assertThat(MistakeFinder.replays("1. e4 e5 2. Nf3 Nc6")).isTrue();
        assertThat(MistakeFinder.replays("1. e4 e5 2. Ke3 Nc6 3. Ke5")).isFalse();
        assertThat(MistakeFinder.replays("")).isFalse();
        assertThat(MistakeFinder.replays(null)).isFalse();
    }
}
