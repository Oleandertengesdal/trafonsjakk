package no.trafonsjakk.online;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.concurrent.ThreadLocalRandom;
import java.util.stream.Collectors;
import no.trafonsjakk.chess.ChessGame;
import no.trafonsjakk.chess.Color;
import no.trafonsjakk.common.ApiException;
import no.trafonsjakk.common.CurrentUser;
import no.trafonsjakk.game.GameDtos.RatingChange;
import no.trafonsjakk.game.GameDtos.RatingDelta;
import no.trafonsjakk.game.GameMode;
import no.trafonsjakk.game.GameService;
import no.trafonsjakk.online.OnlineDtos.ChallengeDto;
import no.trafonsjakk.online.OnlineDtos.ChallengeRequest;
import no.trafonsjakk.online.OnlineDtos.ChatMessageDto;
import no.trafonsjakk.online.OnlineDtos.ClockDto;
import no.trafonsjakk.online.OnlineDtos.Lobby;
import no.trafonsjakk.online.OnlineDtos.MoveRequest;
import no.trafonsjakk.online.OnlineDtos.OnlineGameDto;
import no.trafonsjakk.online.OnlineDtos.TimeControlDto;
import no.trafonsjakk.online.OnlineDtos.TournamentGameRef;
import no.trafonsjakk.online.OnlineDtos.Watch;
import no.trafonsjakk.online.OnlineDtos.WatchGameDto;
import no.trafonsjakk.push.PushEvents.ChallengeReceived;
import no.trafonsjakk.push.PushEvents.YourMove;
import no.trafonsjakk.rating.RatingHistory;
import no.trafonsjakk.rating.RatingHistoryRepository;
import no.trafonsjakk.rating.RatingService;
import no.trafonsjakk.rating.RatingService.Stakes;
import no.trafonsjakk.tournament.TournamentParticipantRepository;
import no.trafonsjakk.tournament.TournamentRepository;
import no.trafonsjakk.tournament.TournamentService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import no.trafonsjakk.user.PlayerRef;
import no.trafonsjakk.user.User;
import no.trafonsjakk.user.UserRepository;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Online games, with the server as arbiter: it checks every move against the rules ({@link ChessGame}),
 * keeps the clock ({@link Clock}) and ends the game when the board, the clock or the players do.
 * <p>
 * The free API has no WebSockets (and sleeps when idle), so the pages poll. Nothing ticks on the server:
 * a game whose time ran out is ended the next time anyone looks at it, makes a move, opens the lobby,
 * or when the sweep below runs. A rated game with a result then becomes an ordinary, confirmed game
 * ({@code mode = ONLINE}) and moves the online rating.
 * <p>
 * Each command runs in its own transaction with the game row locked. A move that turns out to be too
 * late still ends the game on time: that part is committed before the move is refused.
 */
@Service
public class OnlineGameService {

    static final Duration LIVE_CHALLENGE_LIFETIME = Duration.ofHours(1);
    static final Duration DAILY_CHALLENGE_LIFETIME = Duration.ofDays(7);
    static final int MAX_OPEN_CHALLENGES = 20;
    static final int RECENT_GAMES = 10;
    /** Advisory lock namespace: one player's games are started one at a time. */
    private static final int PLAYER_LOCK = 727_274;

    private final OnlineGameRepository onlineGames;
    private final OnlineChallengeRepository challenges;
    private final UserRepository users;
    private final GameService games;
    private final RatingService ratings;
    private final RatingHistoryRepository history;
    private final ApplicationEventPublisher events;
    private final OnlineChat chat;
    private final JdbcTemplate jdbc;
    private final TransactionTemplate tx;
    private final TransactionTemplate readOnly;
    private final TournamentService tournaments;
    private final TournamentRepository tournamentRows;
    private final TournamentParticipantRepository tournamentPlayers;
    private final java.util.concurrent.atomic.AtomicLong lastLazySweep = new java.util.concurrent.atomic.AtomicLong();
    /** Tests only: runs between reading a tournament's games and locking them (see {@link #lockTournamentGames}). */
    private volatile Runnable afterReadingTournamentGames = () -> { };

    private static final Logger log = LoggerFactory.getLogger(OnlineGameService.class);
    /** Reading a tournament's games and locking them is retried this often while new games keep appearing. */
    static final int LOCK_ATTEMPTS = 5;

    public OnlineGameService(OnlineGameRepository onlineGames, OnlineChallengeRepository challenges, UserRepository users,
                             GameService games, RatingService ratings, RatingHistoryRepository history,
                             ApplicationEventPublisher events, OnlineChat chat, JdbcTemplate jdbc,
                             PlatformTransactionManager txManager, TournamentService tournaments,
                             TournamentRepository tournamentRows, TournamentParticipantRepository tournamentPlayers) {
        this.tournamentPlayers = tournamentPlayers;
        this.tournaments = tournaments;
        this.tournamentRows = tournamentRows;
        this.chat = chat;
        this.onlineGames = onlineGames;
        this.challenges = challenges;
        this.users = users;
        this.games = games;
        this.ratings = ratings;
        this.history = history;
        this.events = events;
        this.jdbc = jdbc;
        this.tx = new TransactionTemplate(txManager);
        this.readOnly = new TransactionTemplate(txManager);
        this.readOnly.setReadOnly(true);
    }

    // ---- reading ------------------------------------------------------------------------------------------

    public Lobby lobby(CurrentUser actor) {
        sweep();
        tournaments.sweepOnlineIfDue();
        Instant now = Instant.now();
        return readOnly.execute(s -> {
            List<OnlineChallenge> open = challenges.findOpen(now);
            List<ChallengeDto> toMe = new ArrayList<>();
            List<ChallengeDto> mine = new ArrayList<>();
            List<ChallengeDto> anyone = new ArrayList<>();
            for (OnlineChallenge c : open) {
                ChallengeDto dto = dto(c);
                if (c.getCreatedBy().getId() == actor.id()) {
                    mine.add(dto);
                } else if (c.getOpponent() == null) {
                    anyone.add(dto);
                } else if (c.getOpponent().getId() == actor.id()) {
                    toMe.add(dto);
                }
            }
            List<OnlineGame> active = onlineGames.findActive();
            List<OnlineGameDto> playing = dtos(active, actor, now, false);
            List<OnlineGameDto> myGames = playing.stream().filter(g -> g.myColour() != null).toList();
            List<OnlineGameDto> myTurn = myGames.stream().filter(g -> g.myColour() == g.turn())
                    .sorted(Comparator.comparingInt((OnlineGameDto g) -> g.timeControl().kind() == TimeControl.Kind.LIVE ? 0 : 1))
                    .toList();
            List<OnlineGameDto> recent = dtos(onlineGames.findEndedFor(actor.id(), PageRequest.of(0, RECENT_GAMES)), actor, now, false);
            return new Lobby(toMe, mine, anyone, myGames, myTurn, playing, recent);
        });
    }

    public OnlineGameDto get(long id, CurrentUser actor) {
        return get(id, actor, null).orElseThrow();
    }

    /**
     * The games being played, for watching: the position and the clock of each, without the moves or the
     * chat. Empty if the page already has {@code since}, the latest version: polled every two seconds by
     * everyone on the page, an unchanged answer costs one query and no body. Ends games whose time is up first.
     */
    public Optional<Watch> watch(CurrentUser actor, String since) {
        Instant now = Instant.now();
        List<OnlineGame> active = readOnly.execute(s -> onlineGames.findActive());
        if (active.stream().anyMatch(g -> due(g.clock(), now))) {
            sweep();
            active = readOnly.execute(s -> onlineGames.findActive());
        }
        String version = watchVersion(active);
        if (version.equals(since)) {
            return Optional.empty();
        }
        Instant at = Instant.now();
        Map<Long, TournamentGameRef> refs = refs(active);
        List<WatchGameDto> all = active.stream().map(g -> watchDto(g, actor, at, refs.get(g.getId()))).toList();
        List<WatchGameDto> live = all.stream().filter(g -> g.timeControl().kind() == TimeControl.Kind.LIVE)
                .sorted(Comparator.comparingInt((WatchGameDto g) -> -(g.white().rating() + g.black().rating()))
                        .thenComparingLong(WatchGameDto::id))
                .toList();
        List<WatchGameDto> daily = all.stream().filter(g -> g.timeControl().kind() == TimeControl.Kind.DAILY)
                .sorted(Comparator.comparing((WatchGameDto g) -> g.lastMoveAt() == null ? g.startedAt() : g.lastMoveAt())
                        .reversed().thenComparing(Comparator.comparingLong(WatchGameDto::id).reversed()))
                .toList();
        return Optional.of(new Watch(version, live, daily));
    }

    /** Which games are being played and each one's version, as a short fingerprint. */
    private static String watchVersion(List<OnlineGame> active) {
        String ids = active.stream().sorted(Comparator.comparingLong(OnlineGame::getId))
                .map(g -> g.getId() + ":" + g.getVersion()).collect(Collectors.joining(","));
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(ids.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash, 0, 12);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static WatchGameDto watchDto(OnlineGame g, CurrentUser actor, Instant now, TournamentGameRef tournament) {
        Clock c = g.clock();
        ChessGame board = g.board();
        return new WatchGameDto(g.getId(), PlayerRef.of(g.getWhite(), GameMode.ONLINE),
                PlayerRef.of(g.getBlack(), GameMode.ONLINE), g.isRated(), TimeControlDto.of(g.timeControl()),
                g.getPlies(), g.getLastMove(), board.position().fen(), board.position().turn(), ClockDto.of(g, now),
                g.colourOf(actor.id()), g.getStartedAt(), g.getPlies() == 0 ? null : c.turnStartedAt(), tournament);
    }

    /** The tournament of each game started for one, by game id. */
    private Map<Long, TournamentGameRef> refs(Collection<OnlineGame> list) {
        Map<Long, Long> matchIds = new HashMap<>();
        for (OnlineGame g : list) {
            if (g.getTournamentMatchId() != null) {
                matchIds.put(g.getId(), g.getTournamentMatchId());
            }
        }
        return matchIds.isEmpty() ? Map.of() : tournaments.refsFor(matchIds);
    }

    /**
     * The game, or empty if the page already has {@code since}, the latest version, and the clock hasn't
     * run out since: a page polling every second then costs one small query and no reply body.
     */
    public Optional<OnlineGameDto> get(long id, CurrentUser actor, Long since) {
        Instant now = Instant.now();
        OnlineGame peek = readOnly.execute(s -> onlineGames.findWithPlayers(id).orElseThrow(OnlineGameService::notFound));
        markPresent(peek, actor);
        if (peek.active() && due(peek.clock(), now)) {
            tx.executeWithoutResult(s -> settle(lockGame(id), Instant.now()));
        } else if (since != null && since == peek.getVersion()) {
            return Optional.empty();
        }
        return Optional.of(readOnly.execute(s -> dto(loadGame(id), actor, Instant.now())));
    }

    /**
     * Tournament games: a player opening the game has shown up, which matters if White never makes a first move
     * (Black then wins by forfeit; with neither there, nobody does). Once per player and game: a conditional UPDATE
     * that doesn't change the version, so pages polling for changes aren't disturbed. Only before the first-move
     * deadline: afterwards the game is settled as it stood.
     */
    private void markPresent(OnlineGame g, CurrentUser actor) {
        if (!g.inTournament() || !g.active()) {
            return;
        }
        // Only while the first moves can still come: opening the game after White's window has passed doesn't count
        Instant by = g.clock().firstMoveBy();
        if (by == null || !Instant.now().isBefore(by)) {
            return;
        }
        Color c = g.colourOf(actor.id());
        if (c == null || g.present(c)) {
            return;
        }
        String column = c == Color.WHITE ? "white_present" : "black_present";
        jdbc.update("UPDATE online_games SET " + column + " = TRUE WHERE id = ? AND NOT " + column, g.getId());
    }

    /** Ends games whose time is up. Also run by the lobby, so it's right even if the scheduler never ran. */
    public void sweep() {
        Instant now = Instant.now();
        List<Long> due = readOnly.execute(s -> onlineGames.findActive().stream()
                .filter(g -> due(g.clock(), now)).map(OnlineGame::getId).toList());
        for (Long id : due) {
            // One game that can't be settled mustn't stop the others, or the page that asked
            try {
                tx.executeWithoutResult(s -> settle(lockGame(id), Instant.now()));
            } catch (RuntimeException e) {
                log.warn("Online game {}: couldn't settle it", id, e);
            }
        }
    }

    /** {@link #sweep}, at most every 15 seconds: for pages that poll often (an online tournament's page). */
    public void sweepIfDue() {
        long now = System.currentTimeMillis();
        long last = lastLazySweep.get();
        if (now - last < 15_000 || !lastLazySweep.compareAndSet(last, now)) {
            return;
        }
        sweep();
    }

    /**
     * Every minute: ends games whose time is up, withdraws players whose account is gone from online tournaments, then lets online tournaments catch up (start at their start time,
     * recover a round a crash left half done; see {@link TournamentService#sweepOnline}).
     */
    @Scheduled(fixedDelayString = "PT1M", initialDelayString = "PT1M")
    public void scheduledSweep() {
        try {
            sweep();
        } finally {
            tournamentPlayers.findInactiveInRunningOnline().forEach(this::withdrawInactive);
            tournaments.sweepOnline(Instant.now());
        }
    }

    private static boolean due(Clock c, Instant now) {
        return c.abortDue(now) || c.timedOut(now) != null;
    }

    /** Ends the game if its time is up. Returns whether it did. Call with the row locked. */
    private boolean settle(OnlineGame g, Instant now) {
        if (!g.active()) {
            return false;
        }
        Clock c = g.clock();
        if (c.abortDue(now)) {
            if (g.inTournament()) {
                noFirstMove(g, c.toMove(), now);
            } else {
                g.abort(now);
            }
            return true;
        }
        Color flagged = c.timedOut(now);
        if (flagged != null) {
            finish(g, Ending.timeout(g.board().position(), flagged), now);
            return true;
        }
        return false;
    }

    /**
     * A tournament game where {@code late} didn't make their first move in time: they lose by forfeit, unless White
     * never moved and Black never showed up either, when neither gets the point.
     */
    private void noFirstMove(OnlineGame g, Color late, Instant now) {
        if (late == Color.WHITE && !g.present(Color.BLACK)) {
            g.noShow(now);
            tournaments.onlineGameEnded(g.getId());
        } else {
            finish(g, Ending.forfeit(late), now);
        }
    }

    // ---- challenges ---------------------------------------------------------------------------------------

    public ChallengeDto challenge(ChallengeRequest req, CurrentUser actor) {
        TimeControl tc;
        try {
            tc = req.timeControl();
        } catch (IllegalArgumentException e) {
            throw ApiException.badRequest("online.bad_time_control", e.getMessage());
        }
        return tx.execute(s -> create(actor.id(), req.opponentId(), req.colour(), req.rated(), tc));
    }

    private ChallengeDto create(long creatorId, Long opponentId, OnlineChallenge.Colour colour, boolean rated, TimeControl tc) {
        if (opponentId != null && opponentId == creatorId) {
            throw ApiException.badRequest("game.same_player", "You can't challenge yourself");
        }
        Instant now = Instant.now();
        if (challenges.countOpenBy(creatorId, now) >= MAX_OPEN_CHALLENGES) {
            throw ApiException.conflict("online.too_many_challenges", "You have too many open challenges");
        }
        User creator = activeUser(creatorId);
        User opponent = opponentId == null ? null : activeUser(opponentId);
        Instant expires = now.plus(tc.live() ? LIVE_CHALLENGE_LIFETIME : DAILY_CHALLENGE_LIFETIME);
        OnlineChallenge c = challenges.save(new OnlineChallenge(creator, opponent, colour, rated, tc, now, expires));
        if (opponent != null) {
            events.publishEvent(new ChallengeReceived(c.getId(), opponent.getId(), creator.getRealName(), tc.label(), rated));
        }
        return dto(c);
    }

    public OnlineGameDto accept(long challengeId, CurrentUser actor) {
        long id = tx.execute(s -> {
            OnlineChallenge c = lockChallenge(challengeId);
            Instant now = Instant.now();
            if (!c.openAt(now)) {
                throw closed();
            }
            if (c.getCreatedBy().getId() == actor.id()) {
                throw ApiException.badRequest("online.own_challenge", "That's your own challenge");
            }
            if (c.getOpponent() != null && c.getOpponent().getId() != actor.id()) {
                throw ApiException.forbidden("online.not_for_you", "That challenge is for someone else");
            }
            long creatorId = c.getCreatedBy().getId();
            TimeControl tc = c.timeControl();
            if (tc.live()) {
                // One clock game at a time: lock both players (in id order, so two accepts can't deadlock),
                // end any game whose time ran out, then check
                List<Long> ids = List.of(Math.min(creatorId, actor.id()), Math.max(creatorId, actor.id()));
                ids.forEach(u -> jdbc.execute("SELECT pg_advisory_xact_lock(" + PLAYER_LOCK + ", " + u.intValue() + ")"));
                for (Long active : onlineGames.findActiveIdsFor(ids)) {
                    settle(lockGame(active), now);
                }
                onlineGames.flush();
                if (onlineGames.anyLiveActiveFor(ids)) {
                    throw ApiException.conflict("online.already_playing", "One of you is already playing a game with a clock");
                }
                // Settling may have recomputed ratings, which detaches everything loaded so far
                c = lockChallenge(challengeId);
            }
            User creator = activeUser(creatorId);
            User taker = activeUser(actor.id());
            boolean creatorWhite = switch (c.getColour()) {
                case WHITE -> true;
                case BLACK -> false;
                case RANDOM -> ThreadLocalRandom.current().nextBoolean();
            };
            OnlineGame g = onlineGames.save(new OnlineGame(creatorWhite ? creator : taker, creatorWhite ? taker : creator,
                    creator, c.getId(), c.isRated(), tc, now));
            c.accept(g.getId());
            return g.getId();
        });
        return readOnly.execute(s -> dto(loadGame(id), actor, Instant.now()));
    }

    public void decline(long challengeId, CurrentUser actor) {
        tx.executeWithoutResult(s -> {
            OnlineChallenge c = lockChallenge(challengeId);
            if (c.getOpponent() == null || c.getOpponent().getId() != actor.id()) {
                throw ApiException.forbidden("online.not_for_you", "Only the person challenged can decline");
            }
            if (!c.openAt(Instant.now())) {
                throw closed();
            }
            c.decline();
        });
    }

    public void cancel(long challengeId, CurrentUser actor) {
        tx.executeWithoutResult(s -> {
            OnlineChallenge c = lockChallenge(challengeId);
            if (c.getCreatedBy().getId() != actor.id() && !actor.admin()) {
                throw ApiException.forbidden("online.not_yours", "Only whoever made the challenge can withdraw it");
            }
            if (!c.openAt(Instant.now())) {
                throw closed();
            }
            c.cancel();
        });
    }

    /** The same game again with colours swapped, as a challenge to the opponent. */
    public ChallengeDto rematch(long gameId, CurrentUser actor) {
        return tx.execute(s -> {
            OnlineGame g = loadGame(gameId);
            Color mine = g.colourOf(actor.id());
            if (mine == null) {
                throw notAPlayer();
            }
            if (g.active()) {
                throw ApiException.conflict("online.still_playing", "The game isn't over yet");
            }
            OnlineChallenge.Colour colour = mine == Color.WHITE ? OnlineChallenge.Colour.BLACK : OnlineChallenge.Colour.WHITE;
            return create(actor.id(), g.player(mine.other()).getId(), colour, g.isRated(), g.timeControl());
        });
    }

    // ---- playing ------------------------------------------------------------------------------------------

    public OnlineGameDto move(long id, MoveRequest req, CurrentUser actor) {
        return command(id, actor, (g, me, now) -> {
            Clock clock = g.clock();
            if (req.ply() != g.getPlies()) {
                throw ApiException.conflict("online.out_of_date", "The board has changed since that move was made");
            }
            if (clock.toMove() != me) {
                throw ApiException.conflict("online.not_your_turn", "It's not your move");
            }
            if (clock.wouldFlag(now, req.thinkMs())) {
                finish(g, Ending.timeout(g.board().position(), me), now);
                return Result.GAME_OVER;
            }
            ChessGame board = g.board();
            if (board.play(req.uci()).isEmpty()) {
                throw ApiException.badRequest("online.illegal_move", "That move isn't legal here").with("move", req.uci());
            }
            g.moved(board, clock.afterMove(now, req.thinkMs()));
            Ending ending = Ending.onBoard(board);
            if (ending != null) {
                finish(g, ending, now);
            } else if (!g.timeControl().live()) {
                User mover = g.player(me);
                events.publishEvent(new YourMove(g.getId(), g.player(me.other()).getId(), mover.getRealName(),
                        board.sans().getLast()));
            }
            return Result.OK;
        });
    }

    public OnlineGameDto resign(long id, CurrentUser actor) {
        return command(id, actor, (g, me, now) -> {
            // Before both have moved there's nothing to lose yet: the game is just called off (not in a tournament)
            if (g.clock().abortable() && !g.inTournament()) {
                g.abort(now);
            } else {
                finish(g, Ending.resignation(me), now);
            }
            return Result.OK;
        });
    }

    public OnlineGameDto abort(long id, CurrentUser actor) {
        return command(id, actor, (g, me, now) -> {
            if (g.inTournament()) {
                throw ApiException.conflict("online.tournament_game", "A tournament game can't be called off: resign instead");
            }
            if (!g.clock().abortable()) {
                throw ApiException.conflict("online.cannot_abort", "Both players have moved: resign or offer a draw instead");
            }
            g.abort(now);
            return Result.OK;
        });
    }

    public OnlineGameDto offerDraw(long id, CurrentUser actor) {
        return command(id, actor, (g, me, now) -> {
            requireDrawAllowed(g);
            long opponent = g.player(me.other()).getId();
            if (Objects.equals(g.getDrawOfferBy(), opponent)) {
                finish(g, Ending.agreement(), now); // both want a draw
            } else if (!Objects.equals(g.getDrawOfferBy(), actor.id())) {
                g.offerDraw(actor.id());
            }
            return Result.OK;
        });
    }

    public OnlineGameDto acceptDraw(long id, CurrentUser actor) {
        return command(id, actor, (g, me, now) -> {
            if (!Objects.equals(g.getDrawOfferBy(), g.player(me.other()).getId())) {
                throw noDrawOffer();
            }
            requireDrawAllowed(g);
            finish(g, Ending.agreement(), now);
            return Result.OK;
        });
    }

    public OnlineGameDto declineDraw(long id, CurrentUser actor) {
        return command(id, actor, (g, me, now) -> {
            if (!Objects.equals(g.getDrawOfferBy(), g.player(me.other()).getId())) {
                throw noDrawOffer();
            }
            g.clearDrawOffer();
            return Result.OK;
        });
    }

    /** A message from one player to the other. Also after the game. */
    public OnlineGameDto say(long id, String text, CurrentUser actor) {
        tx.executeWithoutResult(s -> {
            OnlineGame g = lockGame(id);
            if (g.colourOf(actor.id()) == null) {
                throw ApiException.forbidden("online.not_a_player", "Only the players can chat");
            }
            chat.say(id, actor.id(), text, Instant.now());
            g.chatted();
        });
        return readOnly.execute(s -> dto(loadGame(id), actor, Instant.now()));
    }

    private enum Result { OK, GAME_OVER }

    @FunctionalInterface
    private interface Command {
        Result apply(OnlineGame game, Color me, Instant now);
    }

    /**
     * Runs a player's command on a locked, up-to-date game: settles the clock first, so a game whose
     * time ran out ends (and stays ended) even though the command is then refused.
     */
    private OnlineGameDto command(long id, CurrentUser actor, Command command) {
        Result result = tx.execute(s -> {
            OnlineGame g = lockGame(id);
            Color me = g.colourOf(actor.id());
            if (me == null) {
                throw notAPlayer();
            }
            Instant now = Instant.now();
            if (settle(g, now) || !g.active()) {
                return Result.GAME_OVER;
            }
            return command.apply(g, me, now);
        });
        if (result == Result.GAME_OVER) {
            throw ApiException.conflict("online.game_over", "This game has ended");
        }
        return readOnly.execute(s -> dto(loadGame(id), actor, Instant.now()));
    }

    /**
     * Ends the game with a result. A rated game becomes a confirmed game and the online ratings are
     * recomputed, which clears the persistence context: callers reload the game afterwards. A tournament game's
     * result goes into the tournament (before the ratings: the same lock order everywhere, game → tournament →
     * ratings). A tournament game is only rated once both players have moved (not a forfeit or an early resignation).
     */
    private void finish(OnlineGame g, Ending ending, Instant now) {
        g.finish(ending, now);
        boolean rated = g.isRated() && (!g.inTournament() || (g.getPlies() >= 2 && ending.reason() != EndReason.FORFEIT));
        if (rated) {
            long gameId = games.recordOnline(g.getWhite().getId(), g.getBlack().getId(), g.getCreatedBy().getId(),
                    ending.result(), now, g.getMoves(), g.timeControl().label(), g.getTournamentMatchId());
            g.becameGame(gameId);
        }
        if (g.inTournament()) {
            tournaments.onlineGameEnded(g.getId());
        }
        if (rated) {
            ratings.recomputeFrom(now);
        }
    }

    // ---- tournaments --------------------------------------------------------------------------------------

    /**
     * Leaves a running online tournament ({@code playerId}: someone else, by the organiser or an admin). Their game
     * being played is lost (by resignation, or by forfeit before both have moved) and their remaining pairings are
     * forfeited (see {@link TournamentService#withdraw}). The game is locked before the tournament, as when a game ends.
     */
    public void withdraw(long tournamentId, Long playerId, CurrentUser actor) {
        long who = playerId == null ? actor.id() : playerId;
        inTournamentTransaction(() -> {
            List<Long> playing = lockTournamentGames(tournamentId,
                    () -> onlineGames.findActiveIdsInTournamentFor(tournamentId, who));
            tournaments.withdraw(tournamentId, playerId, actor);
            Instant now = Instant.now();
            for (Long id : playing) {
                OnlineGame g = lockGame(id); // a finished game may have cleared the persistence context
                if (settle(g, now) || !g.active()) {
                    continue;
                }
                finish(g, Ending.withdrawal(g.colourOf(who)), now);
            }
        });
    }

    /**
     * Withdraws someone whose account was disabled or deleted from every online tournament being played, as if they
     * had withdrawn themselves: they can't make a move, so their opponents shouldn't have to wait for one. Call
     * after the account change has been committed (each tournament has its own transaction). One that fails is
     * logged and left to the minute sweep.
     */
    public void withdrawInactive(long userId) {
        CurrentUser self = new CurrentUser(userId, "", false);
        for (Long tournamentId : tournamentPlayers.findRunningOnlineFor(userId)) {
            try {
                withdraw(tournamentId, null, self);
            } catch (RuntimeException e) {
                log.warn("Online tournament {}: couldn't withdraw inactive player {}", tournamentId, userId, e);
            }
        }
    }

    /** Cancels an online tournament: its games being played are called off without a result. */
    public void cancelTournament(long tournamentId, CurrentUser actor) {
        inTournamentTransaction(() -> {
            List<Long> playing = lockTournamentGames(tournamentId, () -> onlineGames.findActiveIdsInTournament(tournamentId));
            tournaments.cancel(tournamentId, actor);
            Instant now = Instant.now();
            for (Long id : playing) {
                OnlineGame g = lockGame(id);
                if (g.active()) {
                    g.abort(now);
                }
            }
        });
    }

    /** Thrown inside the transaction when new games appeared before the tournament was locked: start over. */
    private static final class GamesChanged extends RuntimeException {
        GamesChanged() {
            super(null, null, false, false);
        }
    }

    /** Runs {@code work} in a transaction, again (from the start) if it found that the tournament's games changed. */
    private void inTournamentTransaction(Runnable work) {
        for (int attempt = 1; ; attempt++) {
            try {
                tx.executeWithoutResult(s -> work.run());
                return;
            } catch (GamesChanged e) {
                if (attempt >= LOCK_ATTEMPTS) {
                    throw ApiException.conflict("tournament.busy", "The tournament is changing right now. Try again.");
                }
            }
        }
    }

    /**
     * Locks the games {@code read} finds, then the tournament (game → tournament, the order used everywhere), and
     * reads again: a round started in between (its last game ended at that moment) brings games that aren't locked,
     * so the transaction is started over ({@link GamesChanged}). Once the tournament is locked no new game can appear.
     */
    private List<Long> lockTournamentGames(long tournamentId, java.util.function.Supplier<List<Long>> read) {
        List<Long> ids = read.get();
        afterReadingTournamentGames.run();
        ids.forEach(this::lockGame);
        tournamentRows.findByIdForUpdate(tournamentId)
                .orElseThrow(() -> ApiException.notFound("tournament.not_found", "Tournament not found"));
        if (!new java.util.HashSet<>(ids).containsAll(read.get())) {
            throw new GamesChanged();
        }
        return ids;
    }

    /** Tests only: something to run between reading a tournament's games and locking them, to provoke a race. */
    public void afterReadingTournamentGames(Runnable hook) {
        this.afterReadingTournamentGames = hook == null ? () -> { } : hook;
    }

    /** A tournament game: no draw before both players have moved (a draw there would be a result without a game). */
    private static void requireDrawAllowed(OnlineGame g) {
        if (g.inTournament() && g.getPlies() < 2) {
            throw ApiException.conflict("online.draw_too_early", "In a tournament game, a draw needs a move from each player first");
        }
    }

    // ---- helpers ------------------------------------------------------------------------------------------

    private OnlineGame lockGame(long id) {
        return onlineGames.findByIdForUpdate(id).orElseThrow(OnlineGameService::notFound);
    }

    private OnlineGame loadGame(long id) {
        return onlineGames.findWithPlayers(id).orElseThrow(OnlineGameService::notFound);
    }

    private OnlineChallenge lockChallenge(long id) {
        return challenges.findByIdForUpdate(id)
                .orElseThrow(() -> ApiException.notFound("online.challenge_not_found", "Challenge not found"));
    }

    private User activeUser(long id) {
        return users.findById(id).filter(User::isEnabled)
                .orElseThrow(() -> ApiException.badRequest("player.unknown_or_disabled", "Unknown or disabled player"));
    }

    private static ChallengeDto dto(OnlineChallenge c) {
        return new ChallengeDto(c.getId(), PlayerRef.of(c.getCreatedBy(), GameMode.ONLINE),
                PlayerRef.of(c.getOpponent(), GameMode.ONLINE), c.getColour(), c.isRated(),
                TimeControlDto.of(c.timeControl()), c.getCreatedAt(), c.getExpiresAt());
    }

    /** One game, with what only its own page needs: the chat and what's at stake. */
    private OnlineGameDto dto(OnlineGame g, CurrentUser actor, Instant now) {
        return dtos(List.of(g), actor, now, true).getFirst();
    }

    private List<OnlineGameDto> dtos(Collection<OnlineGame> list, CurrentUser actor, Instant now, boolean detail) {
        Map<Long, TournamentGameRef> refs = refs(list);
        List<Long> gameIds = list.stream().map(OnlineGame::getGameId).filter(Objects::nonNull).toList();
        Map<Long, List<RatingHistory>> byGame = gameIds.isEmpty() ? new HashMap<>()
                : history.findByGameIdIn(gameIds).stream().collect(Collectors.groupingBy(RatingHistory::getGameId));
        return list.stream().map(g -> {
            Clock c = g.clock();
            ChessGame board = g.board();
            ClockDto clock = ClockDto.of(g, now);
            Color mine = g.colourOf(actor.id());
            boolean player = detail && mine != null;
            Stakes stakes = player && g.isRated() && g.active()
                    ? ratings.onlineStakes(actor.id(), g.player(mine.other()).getId(), now) : null;
            List<ChatMessageDto> messages = player ? chat.messages(g.getId()) : List.of();
            return new OnlineGameDto(g.getId(), PlayerRef.of(g.getWhite(), GameMode.ONLINE),
                    PlayerRef.of(g.getBlack(), GameMode.ONLINE), g.isRated(), TimeControlDto.of(g.timeControl()),
                    g.getStatus(), g.getResult(), g.getEndReason(), g.getMoves(), g.getPlies(), g.getLastMove(),
                    board.position().fen(), board.position().turn(), clock, g.getDrawOfferBy(), mine,
                    mine != null && c.abortable() && !g.inTournament(), g.getGameId(), ratingChange(g, byGame.get(g.getGameId())),
                    stakes, messages, g.getStartedAt(), g.getEndedAt(), g.getVersion(), refs.get(g.getId()));
        }).toList();
    }

    private static RatingChange ratingChange(OnlineGame g, List<RatingHistory> rows) {
        if (rows == null) {
            return null;
        }
        RatingDelta white = null;
        RatingDelta black = null;
        for (RatingHistory h : rows) {
            RatingDelta d = new RatingDelta((int) Math.round(h.getRatingBefore()), (int) Math.round(h.getRatingAfter()));
            if (h.getUserId().equals(g.getWhite().getId())) {
                white = d;
            } else if (h.getUserId().equals(g.getBlack().getId())) {
                black = d;
            }
        }
        return white == null || black == null ? null : new RatingChange(white, black);
    }

    private static ApiException notFound() {
        return ApiException.notFound("online.not_found", "Online game not found");
    }

    private static ApiException notAPlayer() {
        return ApiException.forbidden("online.not_a_player", "Only the players can do that");
    }

    private static ApiException closed() {
        return ApiException.conflict("online.challenge_closed", "That challenge has been taken, withdrawn or has expired");
    }

    private static ApiException noDrawOffer() {
        return ApiException.conflict("online.no_draw_offer", "Your opponent hasn't offered a draw");
    }
}
