package no.trafonsjakk.tournament;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import no.trafonsjakk.common.validation.PlainText;
import no.trafonsjakk.game.GameResult;
import no.trafonsjakk.game.GameStatus;
import no.trafonsjakk.chess.Color;
import no.trafonsjakk.online.EndReason;
import no.trafonsjakk.online.OnlineDtos.ClockDto;
import no.trafonsjakk.online.OnlineDtos.TimeControlDto;
import no.trafonsjakk.online.OnlineGame;
import no.trafonsjakk.online.TimeControl;
import no.trafonsjakk.user.PlayerRef;

public final class TournamentDtos {

    private TournamentDtos() {
    }

    /**
     * {@code mode}: {@code OTB} (default) or {@code ONLINE}. Online tournaments give the clock as a challenge does
     * ({@code kind} LIVE with {@code initialSeconds} + {@code incrementSeconds}, or DAILY with {@code daysPerMove}),
     * whether the games are {@code rated} (default yes), whether the next round starts by itself ({@code autoAdvance},
     * default yes) and, for clock tournaments, an optional {@code startsAt}, with {@code autoStart} to begin then.
     */
    public record CreateTournamentRequest(
            @NotBlank @Size(max = 80) @PlainText String name,
            @NotNull TournamentFormat format,
            Boolean doubleRoundRobin,
            @NotNull @Size(max = 32, message = "at most 32 players") List<Long> participantIds,
            /** Swiss only: how many rounds (1–15, and fewer than the players); default from the number of players. */
            @Min(1) @Max(15) Integer rounds,
            PlayMode mode,
            TimeControl.Kind kind,
            Integer initialSeconds,
            Integer incrementSeconds,
            Integer daysPerMove,
            Boolean rated,
            Boolean autoAdvance,
            Instant startsAt,
            Boolean autoStart) {

        /** The request without the online fields (as before online tournaments). */
        public CreateTournamentRequest(String name, TournamentFormat format, Boolean doubleRoundRobin,
                                       List<Long> participantIds, Integer rounds) {
            this(name, format, doubleRoundRobin, participantIds, rounds, null, null, null, null, null, null, null, null, null);
        }

        /** Optional in the request; only meaningful for round-robins. */
        public boolean isDouble() {
            return Boolean.TRUE.equals(doubleRoundRobin);
        }

        public boolean online() {
            return mode == PlayMode.ONLINE;
        }

        /** Throws {@link IllegalArgumentException} for a clock that isn't allowed. */
        TimeControl timeControl() {
            if (kind == null) {
                throw new IllegalArgumentException("Choose a time control");
            }
            return kind == TimeControl.Kind.LIVE
                    ? TimeControl.live(orZero(initialSeconds), orZero(incrementSeconds))
                    : TimeControl.daily(orZero(daysPerMove));
        }

        private static int orZero(Integer i) {
            return i == null ? 0 : i;
        }
    }

    public record ParticipantsRequest(
            @NotNull @Size(max = 32, message = "at most 32 players") List<Long> participantIds) {
    }

    /**
     * {@code mode}: over the board or online. Online only: {@code timeControl}, {@code rated}, {@code autoAdvance},
     * {@code startsAt} / {@code autoStart} (clock tournaments), and {@code onlineRound}, the round being played.
     */
    public record TournamentSummary(long id, String name, TournamentFormat format, TournamentStatus status,
                                    boolean doubleRoundRobin, Integer swissRounds, int participantCount, PlayerRef createdBy,
                                    PlayerRef winner, Instant createdAt, Instant startedAt, Instant completedAt,
                                    PlayMode mode, TimeControlDto timeControl, boolean rated, boolean autoAdvance,
                                    Instant startsAt, boolean autoStart, Integer onlineRound) {
    }

    /** {@code withdrawn}: left an online tournament while it was running (their remaining games were forfeited). */
    public record ParticipantDto(PlayerRef player, Integer seed, boolean withdrawn) {
    }

    /**
     * The latest online game of a pairing (online tournaments), as a live card shows it: the position, whose move it is
     * and the clock, or how it ended. {@code number}: 1 for the first game; a drawn knockout game is replayed with the
     * colours reversed, and from game {@value TournamentService#ARMAGEDDON_FROM} a draw sends Black through
     * ({@code armageddon}).
     */
    public record MatchOnlineDto(long id, OnlineGame.Status status, GameResult result, EndReason endReason,
                                 PlayerRef white, PlayerRef black, String fen, String lastMove, Color turn, int plies,
                                 ClockDto clock, int number, boolean armageddon, Instant startedAt, Instant endedAt) {
    }

    public record MatchGameDto(long id, long whiteId, long blackId, GameResult result, GameStatus status,
                               Instant playedAt) {
    }

    /**
     * {@code forfeit}: who lost without playing (online). {@code onlineGameId} / {@code online}: the pairing's latest
     * online game (online tournaments), null before its round has started.
     */
    public record MatchDto(long id, int round, int board, PlayerRef white, PlayerRef black, MatchStatus status,
                           GameResult result, PlayerRef winner, List<MatchGameDto> games, Long openGameId,
                           boolean needsReplay, Forfeit forfeit, Long onlineGameId, MatchOnlineDto online) {
    }

    public record RoundDto(int number, String name, List<MatchDto> matches) {
    }

    /** {@code byes} and {@code buchholz} are for Swiss tournaments (0 and null otherwise). */
    public record StandingDto(int rank, PlayerRef player, int played, int wins, int draws, int losses,
                              double points, double sonnebornBerger, int byes, Double buchholz, boolean withdrawn) {
    }

    /**
     * Online tournaments: {@code nextRound} is the round the organiser can start now ({@code canStartNextRound}: when
     * starting rounds by hand and the current one is finished), {@code canWithdraw} whether the caller can leave.
     */
    public record TournamentDetail(TournamentSummary summary, List<ParticipantDto> participants,
                                   List<RoundDto> rounds, List<StandingDto> standings, Integer currentRound,
                                   int totalRounds, int completedMatches, int totalMatches,
                                   boolean canManage, boolean canJoin, boolean joined,
                                   boolean canStartNextRound, Integer nextRound, boolean canWithdraw) {
    }

    /** Organiser or admin withdrawing someone else; empty (or no body) to withdraw yourself. */
    public record WithdrawRequest(Long playerId) {
    }

    public record MyMatchDto(long matchId, long tournamentId, String tournamentName, TournamentFormat format,
                             int round, int totalRounds, String roundName, PlayerRef white, PlayerRef black,
                             boolean needsReplay) {
    }
}
