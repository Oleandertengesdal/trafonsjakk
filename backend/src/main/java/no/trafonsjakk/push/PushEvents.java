package no.trafonsjakk.push;

import java.time.Instant;
import java.util.List;
import no.trafonsjakk.game.GameResult;
import no.trafonsjakk.tournament.TournamentFormat;

/** What the rest of the app tells members' devices about. Published inside a transaction, sent once it has committed. */
public final class PushEvents {

    private PushEvents() {
    }

    /** A game was logged and {@code recipients} (players other than whoever logged it) have to confirm it. */
    public record ConfirmationNeeded(long gameId, List<Long> recipients, String reporter, String white, String black,
                                     GameResult result) {
    }

    /** {@code recipient} was challenged to an online game ({@code timeControl}: "10+5", "3d"). */
    public record ChallengeReceived(long challengeId, long recipient, String challenger, String timeControl, boolean rated) {
    }

    /** It's {@code recipient}'s turn in a daily game (live games are played with the page open, so no message). */
    public record YourMove(long onlineGameId, long recipient, String opponent, String lastMove) {
    }

    /** {@code recipient}'s move in a daily game against {@code opponent} is due at {@code deadline}, noticed {@code at}. */
    public record DeadlineSoon(long onlineGameId, long recipient, String opponent, Instant deadline, Instant at) {
    }

    /**
     * A tournament game of {@code recipient}'s has started, against {@code opponent}, as White or Black. {@code game}:
     * 1, or which replay of a drawn knockout pairing it is.
     */
    public record TournamentGameStarted(long onlineGameId, long recipient, String tournament, TournamentFormat format,
                                        int round, int totalRounds, int game, String opponent, boolean white,
                                        String timeControl) {
    }
}
