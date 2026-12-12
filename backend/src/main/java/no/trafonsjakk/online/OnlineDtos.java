package no.trafonsjakk.online;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import no.trafonsjakk.chess.Color;
import no.trafonsjakk.game.GameDtos.RatingChange;
import no.trafonsjakk.game.GameResult;
import no.trafonsjakk.rating.RatingService.Stakes;
import no.trafonsjakk.tournament.TournamentFormat;
import no.trafonsjakk.user.PlayerRef;

public final class OnlineDtos {

    private OnlineDtos() {
    }

    // ---- requests -------------------------------------------------------------------------------------------

    /**
     * {@code opponentId} null: an open challenge anyone can take. {@code colour}: the colour the creator plays.
     * Live games give {@code initialSeconds} + {@code incrementSeconds}; daily games {@code daysPerMove}.
     */
    public record ChallengeRequest(Long opponentId, @NotNull OnlineChallenge.Colour colour, @NotNull Boolean rated,
                                   @NotNull TimeControl.Kind kind, Integer initialSeconds, Integer incrementSeconds,
                                   Integer daysPerMove) {
        TimeControl timeControl() {
            return kind == TimeControl.Kind.LIVE
                    ? TimeControl.live(orZero(initialSeconds), orZero(incrementSeconds))
                    : TimeControl.daily(orZero(daysPerMove));
        }

        private static int orZero(Integer i) {
            return i == null ? 0 : i;
        }
    }

    /**
     * {@code uci}: "e2e4", "e7e8q". {@code ply}: how many half-moves the board had when the move was made,
     * so a repeated or stale request isn't played twice. {@code thinkMs}: how long the player thought, by
     * the phone's own count (see {@link Clock#LAG_ALLOWANCE}).
     */
    public record MoveRequest(@NotNull @Pattern(regexp = "^[a-h][1-8][a-h][1-8][qrbn]?$") String uci,
                              @NotNull @Min(0) Integer ply, @Min(0) @Max(86_400_000L * 14) Long thinkMs) {
    }

    /** A chat message; trimmed, 1–{@value OnlineChat#MAX_LENGTH} characters (checked by the service). */
    public record ChatRequest(@NotNull @Size(max = 2000) String text) {
    }

    // ---- responses ------------------------------------------------------------------------------------------

    public record TimeControlDto(TimeControl.Kind kind, int initialSeconds, int incrementSeconds, int daysPerMove,
                                 String label) {
        public static TimeControlDto of(TimeControl tc) {
            return tc == null ? null
                    : new TimeControlDto(tc.kind(), tc.initialSeconds(), tc.incrementSeconds(), tc.daysPerMove(), tc.label());
        }
    }

    /** {@code opponent} null: open to anyone. Players carry their online rating. */
    public record ChallengeDto(long id, PlayerRef createdBy, PlayerRef opponent, OnlineChallenge.Colour colour,
                               boolean rated, TimeControlDto timeControl, Instant createdAt, Instant expiresAt) {
    }

    /**
     * The clock as of {@code serverTime}: the page counts down from there itself. {@code firstMoveBy}:
     * while the game can still be called off, when the next first move has to come (or it's cancelled).
     * {@code deadline}: daily games, when the side to move has to have moved.
     */
    public record ClockDto(long whiteMs, long blackMs, boolean running, Color toMove, Instant serverTime,
                           Instant firstMoveBy, Instant deadline) {
        public static ClockDto of(OnlineGame g, Instant now) {
            Clock c = g.clock();
            return new ClockDto(c.remainingMs(Color.WHITE, now), c.remainingMs(Color.BLACK, now), c.running(),
                    c.toMove(), now, c.firstMoveBy(), c.running() ? c.deadline() : null);
        }
    }

    /**
     * The tournament a game belongs to: its name, the round ({@code totalRounds} for naming it: "Final"), and for
     * knockout replays which game of the pairing it is ({@code game}: 1 for the first; {@code armageddon}: a draw
     * sends Black through).
     */
    public record TournamentGameRef(long id, String name, TournamentFormat format, long matchId, int round,
                                    int totalRounds, int game, boolean armageddon) {
    }

    public record ChatMessageDto(long id, long authorId, String text, Instant sentAt) {
    }

    /**
     * An online game. {@code myColour}: the colour of whoever is asking, or null for a spectator. {@code tournament}:
     * the tournament it was started for, or null.
     * {@code gameId}: the confirmed game it became (rated games with a result). {@code version} changes
     * whenever anything does (chat included), so a page that polls can skip redrawing.
     * <p>
     * Only on a single game, for its players: {@code stakes}, how their online rating would move with each
     * result (rated games being played), and {@code chat}, the conversation (empty in lists).
     */
    public record OnlineGameDto(long id, PlayerRef white, PlayerRef black, boolean rated, TimeControlDto timeControl,
                                OnlineGame.Status status, GameResult result, EndReason endReason, String moves,
                                int plies, String lastMove, String fen, Color turn, ClockDto clock, Long drawOfferBy,
                                Color myColour, boolean canAbort, Long gameId, RatingChange ratingChange,
                                Stakes stakes, List<ChatMessageDto> chat, Instant startedAt, Instant endedAt,
                                long version, TournamentGameRef tournament) {
    }

    /**
     * A game being played, as the "Watch" page shows it: the position, whose move it is and the clock, and
     * nothing more. No move list, chat, draw offers or rating stakes. {@code myColour}: the caller's colour,
     * or null. {@code lastMoveAt}: null before the first move.
     */
    public record WatchGameDto(long id, PlayerRef white, PlayerRef black, boolean rated, TimeControlDto timeControl,
                               int plies, String lastMove, String fen, Color turn, ClockDto clock, Color myColour,
                               Instant startedAt, Instant lastMoveAt, TournamentGameRef tournament) {
    }

    /**
     * The games being played. {@code live}: clock games, the strongest pair first. {@code daily}: the latest
     * move first. {@code version} changes whenever any of them does (or one starts or ends): a page that polls
     * sends it back as {@code since} and gets 204 while it's current.
     */
    /** The positions the engine is off for, as keys (see {@link FairPlay}), sorted; {@code version} changes with them. */
    public record LockedPositions(String version, List<String> keys) {
    }

    public record Watch(String version, List<WatchGameDto> live, List<WatchGameDto> daily) {
    }

    /**
     * Everything for the "Play" page. {@code myTurn}: my games where it's my move (daily games first
     * need this). {@code playing}: every game being played, for watching. {@code recent}: my last games.
     */
    public record Lobby(List<ChallengeDto> challengesToMe, List<ChallengeDto> myChallenges,
                        List<ChallengeDto> openChallenges, List<OnlineGameDto> myGames, List<OnlineGameDto> myTurn,
                        List<OnlineGameDto> playing, List<OnlineGameDto> recent) {
    }
}
