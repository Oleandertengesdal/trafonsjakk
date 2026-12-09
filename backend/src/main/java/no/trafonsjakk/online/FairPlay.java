package no.trafonsjakk.online;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HexFormat;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Collectors;
import no.trafonsjakk.analysis.MoveText;
import no.trafonsjakk.chess.Move;
import no.trafonsjakk.chess.Position;
import no.trafonsjakk.chess.PositionKey;
import org.springframework.stereotype.Component;

/**
 * Fair play: no engine anywhere in the app on a position that an online game being played is in.
 * <p>
 * The locked positions are each active online game's current position and the {@value #RECENT} before
 * it (so stepping a move back doesn't get round it), counted from the {@value #MIN_PLIES}th half-move:
 * before that a position is an opening that many games share. A position is known by its
 * {@link PositionKey} (pieces and side to move only, so another move order or a rook shuffled out and
 * back is the same position).
 * <ul>
 * <li>The website asks for the keys ({@code GET /api/online/locked-positions}) whenever it is about to
 * start Stockfish, and keeps asking while an engine view is open; the engine refuses a locked position
 * before Stockfish sees it, and the whole-game review leaves such positions out.</li>
 * <li>The server never hands out an engine verdict on a locked position: a saved analysis comes back without
 * the evaluations of locked positions, the "Improve your game" exercises leave out mistakes made in or into
 * one, and an analysis can't be saved for a game that goes through one (an honest browser can't have it).</li>
 * </ul>
 * Logging, recording and finishing games is never refused: two members can play the same line over the
 * board as an online game is being played. Not stopped (no website can): someone running another chess
 * program on the side.
 */
@Component
public class FairPlay {

    /** Positions before this half-move are openings everyone shares: never locked. */
    public static final int MIN_PLIES = 8;
    /** Positions locked behind the current one. */
    public static final int RECENT = 2;

    /** The keys of the locked positions, and a short fingerprint of them that changes when they do. */
    public record Locked(String version, Set<String> keys) {
        public boolean contains(String key) {
            return keys.contains(key);
        }

        public boolean isEmpty() {
            return keys.isEmpty();
        }
    }

    private record Cached(String games, Locked locked) {
    }

    private final OnlineGameRepository onlineGames;
    private volatile Cached cached = new Cached("", new Locked(version(Set.of()), Set.of()));

    public FairPlay(OnlineGameRepository onlineGames) {
        this.onlineGames = onlineGames;
    }

    /** The positions the engine is off for now. One small query; the moves are only replayed when a game has moved. */
    public Locked locked() {
        List<PlayingMoves> playing = onlineGames.findPlaying(MIN_PLIES);
        String games = playing.stream().map(g -> g.id() + ":" + g.version()).collect(Collectors.joining(","));
        Cached c = cached;
        if (c.games().equals(games)) {
            return c.locked();
        }
        TreeSet<String> keys = new TreeSet<>();
        for (PlayingMoves g : playing) {
            keys.addAll(lockedKeys(g.moves()));
        }
        Locked locked = new Locked(version(keys), Collections.unmodifiableSortedSet(keys));
        cached = new Cached(games, locked);
        return locked;
    }

    /** The keys that one game being played locks: its last positions from the {@value #MIN_PLIES}th half-move on. */
    static List<String> lockedKeys(String moves) {
        List<Position> all = positions(moves);
        List<String> out = new ArrayList<>();
        int last = all.size() - 1;
        for (int ply = Math.max(MIN_PLIES, last - RECENT); ply <= last; ply++) {
            out.add(PositionKey.of(all.get(ply)));
        }
        return out;
    }

    /**
     * Which positions of a game's moves (0 = the start, i = after i half-moves) are locked now; empty when none
     * are, which is nearly always, and then without replaying the moves.
     */
    public Set<Integer> lockedPlies(String moveText) {
        Locked locked = locked();
        if (locked.isEmpty()) {
            return Set.of();
        }
        Set<Integer> out = new LinkedHashSet<>();
        List<Position> all = positions(moveText);
        for (int i = 0; i < all.size(); i++) {
            if (locked.contains(PositionKey.of(all.get(i)))) {
                out.add(i);
            }
        }
        return out;
    }

    /** Whether the engine is off for this position (a FEN). */
    public boolean isLocked(String fen) {
        Locked locked = locked();
        return !locked.isEmpty() && locked.contains(PositionKey.ofFen(fen));
    }

    /** The start and every position the moves lead to, read as loosely as the website reads them, up to the first move that isn't legal. */
    private static List<Position> positions(String moveText) {
        List<Position> out = new ArrayList<>();
        Position p = Position.start();
        out.add(p);
        for (String token : MoveText.tokens(moveText)) {
            Optional<Move> m = p.parseSanLoosely(token);
            if (m.isEmpty()) {
                m = p.parseUci(token);
            }
            if (m.isEmpty()) {
                break; // the rest can't be replayed, so the website can't show it either
            }
            p = p.play(m.get());
            out.add(p);
        }
        return out;
    }

    private static String version(Set<String> keys) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(String.join(",", keys).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest, 0, 8);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
