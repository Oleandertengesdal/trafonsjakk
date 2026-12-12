package no.trafonsjakk.notify;

import java.time.Instant;
import no.trafonsjakk.game.GameResult;
import no.trafonsjakk.tournament.TournamentFormat;

/** What the rest of the app tells the chat about. Published inside a transaction, sent once it has committed. */
public final class ChatEvents {

    private ChatEvents() {
    }

    /** A live game has started. Names are the players' real names. */
    public record LiveGameStarted(long liveId, String white, String black) {
    }

    /** A game has been logged (by hand, or by finishing a live game). {@code tournament} is null outside tournaments. */
    public record GameLogged(long gameId, String white, String black, GameResult result, Instant playedAt, String tournament) {
    }

    /**
     * {@code player} (real name) is running out of time to move in a daily game against {@code opponent}: their
     * move is due at {@code deadline}. {@code at} is when that was noticed.
     */
    public record DeadlineSoon(long onlineGameId, String player, String opponent, Instant deadline, Instant at) {
    }

    /**
     * A round of an online tournament has started: {@code games} games with {@code timeControl} ("10+5", "3d").
     * {@code totalRounds} names knockout rounds ("Finalen").
     */
    public record TournamentRoundStarted(long tournamentId, String tournament, TournamentFormat format, int round,
                                         int totalRounds, int games, String timeControl) {
    }

    /** An online tournament has finished. {@code winner}: real name, or null (nobody won the final). */
    public record TournamentFinished(long tournamentId, String tournament, String winner) {
    }
}
