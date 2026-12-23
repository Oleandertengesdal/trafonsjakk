package no.trafonsjakk.tournament;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.function.Function;
import java.util.function.ToDoubleFunction;
import java.util.stream.Collectors;
import no.trafonsjakk.chess.Color;
import no.trafonsjakk.common.ApiException;
import no.trafonsjakk.common.CurrentUser;
import no.trafonsjakk.game.Game;
import no.trafonsjakk.game.GameMode;
import no.trafonsjakk.game.GameRepository;
import no.trafonsjakk.game.GameResult;
import no.trafonsjakk.game.GameStatus;
import no.trafonsjakk.notify.ChatEvents;
import no.trafonsjakk.online.EndReason;
import no.trafonsjakk.online.OnlineDtos.ClockDto;
import no.trafonsjakk.online.OnlineDtos.TimeControlDto;
import no.trafonsjakk.online.OnlineDtos.TournamentGameRef;
import no.trafonsjakk.online.OnlineGame;
import no.trafonsjakk.online.OnlineGameRepository;
import no.trafonsjakk.online.TimeControl;
import no.trafonsjakk.push.PushEvents;
import no.trafonsjakk.tournament.TournamentDtos.CreateTournamentRequest;
import no.trafonsjakk.tournament.TournamentDtos.MatchDto;
import no.trafonsjakk.tournament.TournamentDtos.MatchGameDto;
import no.trafonsjakk.tournament.TournamentDtos.MatchOnlineDto;
import no.trafonsjakk.tournament.TournamentDtos.MyMatchDto;
import no.trafonsjakk.tournament.TournamentDtos.ParticipantDto;
import no.trafonsjakk.tournament.TournamentDtos.RoundDto;
import no.trafonsjakk.tournament.TournamentDtos.StandingDto;
import no.trafonsjakk.tournament.TournamentDtos.TournamentDetail;
import no.trafonsjakk.tournament.TournamentDtos.TournamentSummary;
import no.trafonsjakk.user.PlayerRef;
import no.trafonsjakk.user.User;
import no.trafonsjakk.user.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Tournament lifecycle and the event-driven bracket/standings engine.
 * See docs/ARCHITECTURE.md §3.5, and §3.5a for online tournaments (the rounds are played as online games that this
 * service starts, and whose results {@link #onlineGameEnded} records).
 */
@Service
public class TournamentService {

    private static final Logger log = LoggerFactory.getLogger(TournamentService.class);

    static final int MAX_PLAYERS = 32;
    /** Knockout: from this game of a pairing (after two draws), a draw sends Black through. */
    public static final int ARMAGEDDON_FROM = 3;
    /** A clock tournament can be planned this far ahead. */
    static final java.time.Duration MAX_PLANNED = java.time.Duration.ofDays(366);
    /** A tournament set to start by itself does so up to this long after its start time; later, the organiser starts it. */
    public static final java.time.Duration AUTO_START_GRACE = java.time.Duration.ofMinutes(15);

    private final TournamentRepository tournaments;
    private final TournamentParticipantRepository participants;
    private final TournamentMatchRepository matches;
    private final GameRepository games;
    private final UserRepository users;
    private final OnlineGameRepository onlineGames;
    private final ApplicationEventPublisher events;
    private final TransactionTemplate tx;

    public TournamentService(TournamentRepository tournaments, TournamentParticipantRepository participants,
                             TournamentMatchRepository matches, GameRepository games, UserRepository users,
                             OnlineGameRepository onlineGames, ApplicationEventPublisher events,
                             PlatformTransactionManager txManager) {
        this.tournaments = tournaments;
        this.participants = participants;
        this.matches = matches;
        this.games = games;
        this.users = users;
        this.onlineGames = onlineGames;
        this.events = events;
        this.tx = new TransactionTemplate(txManager);
    }

    // ---- queries -------------------------------------------------------------------------------

    @Transactional(readOnly = true)
    public List<TournamentSummary> list() {
        Map<Long, Integer> counts = new HashMap<>();
        for (Object[] row : participants.countPerTournament()) {
            counts.put((Long) row[0], ((Number) row[1]).intValue());
        }
        return tournaments.findAllByOrderByCreatedAtDesc().stream()
                .map(t -> summary(t, counts.getOrDefault(t.getId(), 0)))
                .toList();
    }

    @Transactional(readOnly = true)
    public TournamentDetail get(long id, CurrentUser actor) {
        return detail(load(id), actor);
    }

    @Transactional(readOnly = true)
    public List<MyMatchDto> myMatches(CurrentUser actor) {
        List<MyMatchDto> out = new ArrayList<>();
        Map<Long, Integer> totalRounds = new HashMap<>();
        for (TournamentMatch m : matches.findReadyForUser(actor.id())) {
            Tournament t = m.getTournament();
            // Online pairings are started and recorded by the server: nothing to log
            if (t.online() || games.existsOpenForMatch(m.getId())) {
                continue;
            }
            int total = t.getFormat() == TournamentFormat.SWISS && t.getSwissRounds() != null ? t.getSwissRounds()
                    : totalRounds.computeIfAbsent(t.getId(), matches::maxRound);
            List<Game> played = games.findByMatchId(m.getId());
            boolean replay = needsReplay(t, m, played);
            // A drawn knockout game is replayed with the colours of the last game reversed
            User white = m.getWhite();
            User black = m.getBlack();
            if (replay) {
                Game last = played.stream().filter(g -> g.getStatus() == GameStatus.CONFIRMED).reduce((a, b) -> b)
                        .orElseThrow();
                white = last.getBlack();
                black = last.getWhite();
            }
            out.add(new MyMatchDto(m.getId(), t.getId(), t.getName(), t.getFormat(), m.getRoundNumber(), total,
                    roundName(t, m.getRoundNumber(), total), PlayerRef.of(white), PlayerRef.of(black), replay));
        }
        return out;
    }

    // ---- registration --------------------------------------------------------------------------

    @Transactional
    public TournamentDetail create(CreateTournamentRequest req, CurrentUser actor) {
        String name = req.name().trim();
        if (name.isEmpty()) {
            throw ApiException.badRequest("tournament.name_required", "Give the tournament a name");
        }
        boolean doubleRr = req.format() == TournamentFormat.ROUND_ROBIN && req.isDouble();
        User creator = users.findById(actor.id()).orElseThrow(() -> ApiException.unauthorized("auth.not_logged_in", "Not logged in"));
        Tournament t = new Tournament(name, req.format(), doubleRr, creator);
        if (req.format() == TournamentFormat.SWISS) {
            t.setSwissRounds(req.rounds());
        }
        if (req.online()) {
            playOnline(t, req);
        }
        t = tournaments.save(t);
        for (User u : validPlayers(req.participantIds())) {
            participants.save(new TournamentParticipant(t, u));
        }
        return detail(t, actor);
    }

    private static void playOnline(Tournament t, CreateTournamentRequest req) {
        TimeControl tc;
        try {
            tc = req.timeControl();
        } catch (IllegalArgumentException e) {
            throw ApiException.badRequest("tournament.bad_time_control", e.getMessage());
        }
        Instant startsAt = req.startsAt();
        boolean autoStart = Boolean.TRUE.equals(req.autoStart());
        if (startsAt != null && !tc.live()) {
            throw ApiException.badRequest("tournament.start_time_live_only", "Only clock tournaments have a start time");
        }
        Instant now = Instant.now();
        if (startsAt != null && startsAt.isBefore(now.minusSeconds(60))) {
            throw ApiException.badRequest("tournament.start_in_past", "The start time has already passed");
        }
        if (startsAt != null && startsAt.isAfter(now.plus(MAX_PLANNED))) {
            throw ApiException.badRequest("tournament.start_too_far", "The start time is too far ahead");
        }
        if (autoStart && startsAt == null) {
            throw ApiException.badRequest("tournament.auto_start_needs_time", "Give a start time to start by itself");
        }
        t.playOnline(tc, !Boolean.FALSE.equals(req.rated()), !Boolean.FALSE.equals(req.autoAdvance()), startsAt, autoStart);
    }

    @Transactional
    public TournamentDetail setParticipants(long id, List<Long> ids, CurrentUser actor) {
        Tournament t = loadForUpdate(id);
        requireManage(t, actor);
        requireStatus(t, TournamentStatus.REGISTRATION);
        participants.deleteByTournamentId(id);
        participants.flush();
        for (User u : validPlayers(ids)) {
            participants.save(new TournamentParticipant(t, u));
        }
        return detail(t, actor);
    }

    @Transactional
    public TournamentDetail join(long id, CurrentUser actor) {
        Tournament t = loadForUpdate(id);
        requireStatus(t, TournamentStatus.REGISTRATION);
        List<TournamentParticipant> ps = participants.findByTournamentId(id);
        if (ps.stream().anyMatch(p -> p.getUser().getId() == actor.id())) {
            throw ApiException.conflict("tournament.already_joined", "You're already in this tournament");
        }
        if (ps.size() >= MAX_PLAYERS) {
            throw ApiException.conflict("tournament.full", "This tournament is full");
        }
        User me = users.findById(actor.id()).orElseThrow(() -> ApiException.unauthorized("auth.not_logged_in", "Not logged in"));
        participants.save(new TournamentParticipant(t, me));
        return detail(t, actor);
    }

    @Transactional
    public TournamentDetail leave(long id, CurrentUser actor) {
        Tournament t = loadForUpdate(id);
        requireStatus(t, TournamentStatus.REGISTRATION);
        TournamentParticipant.Key key = new TournamentParticipant.Key(id, actor.id());
        if (!participants.existsById(key)) {
            throw ApiException.conflict("tournament.not_joined", "You're not in this tournament");
        }
        participants.deleteById(key);
        participants.flush();
        return detail(t, actor);
    }

    @Transactional
    public TournamentDetail cancel(long id, CurrentUser actor) {
        Tournament t = loadForUpdate(id);
        requireManage(t, actor);
        if (t.getStatus() != TournamentStatus.REGISTRATION && t.getStatus() != TournamentStatus.IN_PROGRESS) {
            throw ApiException.conflict("tournament.finished", "This tournament has already finished");
        }
        t.cancel(Instant.now());
        return detail(t, actor);
    }

    // ---- start: seeding + fixture generation ---------------------------------------------------

    @Transactional
    public TournamentDetail start(long id, CurrentUser actor) {
        Tournament t = loadForUpdate(id);
        requireManage(t, actor);
        requireStatus(t, TournamentStatus.REGISTRATION);
        startNow(t);
        return detail(t, actor);
    }

    static int minPlayers(TournamentFormat format) {
        return format == TournamentFormat.SINGLE_ELIMINATION ? 2 : 3;
    }

    /** Seeds the players, makes the fixtures and, online, starts the first round's games. Call with the row locked. */
    private void startNow(Tournament t) {
        long id = t.getId();
        List<TournamentParticipant> ps = new ArrayList<>(participants.findByTournamentId(id));
        // Someone whose account was disabled or deleted after they joined can't play: they're left out
        List<TournamentParticipant> inactive = ps.stream().filter(p -> !p.getUser().isEnabled()).toList();
        ps.removeAll(inactive);
        int n = ps.size();
        int min = minPlayers(t.getFormat());
        if (n < min) {
            throw ApiException.conflict("tournament.min_players", "Need at least " + min + " players to start").with("min", min);
        }
        participants.deleteAll(inactive);
        participants.flush();

        // By the rating the games are played for: online or over the board
        ToDoubleFunction<User> rating = t.online() ? TournamentService::onlineSeedRating : User::getRating;
        ps.sort(Comparator.comparingDouble((TournamentParticipant p) -> -rating.applyAsDouble(p.getUser()))
                .thenComparing(p -> p.getUser().getUsername().toLowerCase(Locale.ROOT)));
        Map<Long, User> byId = new HashMap<>();
        List<Long> seeded = new ArrayList<>(n);
        for (int i = 0; i < n; i++) {
            TournamentParticipant p = ps.get(i);
            p.setSeed(i + 1);
            byId.put(p.getUser().getId(), p.getUser());
            seeded.add(p.getUser().getId());
        }

        if (t.getFormat() == TournamentFormat.ROUND_ROBIN) {
            for (RoundRobinScheduler.Pairing p : RoundRobinScheduler.schedule(seeded, t.isDoubleRoundRobin())) {
                matches.save(new TournamentMatch(t, p.round(), p.board(), byId.get(p.white()), byId.get(p.black()),
                        MatchStatus.READY));
            }
        } else if (t.getFormat() == TournamentFormat.SWISS) {
            int requested = t.getSwissRounds() == null ? SwissPairing.defaultRounds(n) : t.getSwissRounds();
            t.setSwissRounds(Math.max(1, Math.min(requested, SwissPairing.maxRounds(n))));
            pairNextSwissRound(t, List.of());
        } else {
            generateBracket(t, seeded, byId);
        }
        Instant now = Instant.now();
        t.start(now);
        if (t.online()) {
            matches.flush();
            beginRound(t, 1, now);
        }
    }

    /** The online rating, or before a first online game what it will start from: the over-the-board one (RatingService). */
    private static double onlineSeedRating(User u) {
        return u.getOnlineRatedGames() > 0 ? u.getOnlineRating() : u.getRating();
    }

    private void generateBracket(Tournament t, List<Long> seeded, Map<Long, User> byId) {
        int n = seeded.size();
        int rounds = KnockoutBracket.roundCount(n);
        Map<String, TournamentMatch> grid = new HashMap<>();

        for (KnockoutBracket.Slot s : KnockoutBracket.firstRound(seeded)) {
            TournamentMatch m;
            if (s.isBye()) {
                User solo = byId.get(s.soloPlayer());
                m = new TournamentMatch(t, 1, s.board(), solo, null, MatchStatus.BYE);
                m.setWinner(solo);
            } else {
                m = new TournamentMatch(t, 1, s.board(), byId.get(s.white()), byId.get(s.black()), MatchStatus.READY);
            }
            grid.put(key(1, s.board()), matches.save(m));
        }
        for (int r = 2; r <= rounds; r++) {
            for (int b = 0; b < KnockoutBracket.matchesInRound(n, r); b++) {
                grid.put(key(r, b), matches.save(new TournamentMatch(t, r, b, null, null, MatchStatus.WAITING)));
            }
        }
        // Byes advance immediately
        if (rounds > 1) {
            for (int b = 0; b < KnockoutBracket.matchesInRound(n, 1); b++) {
                TournamentMatch m = grid.get(key(1, b));
                if (m.getStatus() == MatchStatus.BYE) {
                    place(grid.get(key(2, KnockoutBracket.nextBoard(b))), m.getWinner(),
                            KnockoutBracket.advancesAsWhite(b));
                }
            }
        }
    }

    private static String key(int round, int board) {
        return round + ":" + board;
    }

    private static void place(TournamentMatch next, User player, boolean asWhite) {
        if (asWhite) {
            next.setWhite(player);
        } else {
            next.setBlack(player);
        }
        if (next.getWhite() != null && next.getBlack() != null) {
            next.setStatus(MatchStatus.READY);
        }
    }

    // ---- live updates --------------------------------------------------------------------------

    /**
     * Recomputes one match's outcome from its confirmed games and applies the difference to the
     * bracket/tournament. Called whenever a linked game is confirmed, corrected or voided.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void reevaluateMatch(long matchId) {
        // Lock the tournament before reading any of its matches: results confirmed at the same moment
        // must not each see the other's match as unfinished (stuck standings) or race for a bracket slot.
        Long tournamentId = matches.findTournamentId(matchId).orElse(null);
        if (tournamentId == null) {
            return;
        }
        tournaments.findByIdForUpdate(tournamentId);
        TournamentMatch m = matches.findById(matchId).orElse(null);
        if (m == null || m.getStatus() == MatchStatus.BYE) {
            return;
        }
        Tournament t = m.getTournament();
        if (t.getStatus() != TournamentStatus.IN_PROGRESS && t.getStatus() != TournamentStatus.COMPLETED) {
            return;
        }
        if (t.online()) {
            return; // the server recorded the online game's result itself (onlineGameEnded); a rating correction doesn't change it
        }
        List<Game> confirmed = games.findByMatchId(matchId).stream()
                .filter(g -> g.getStatus() == GameStatus.CONFIRMED)
                .toList();

        if (t.getFormat() == TournamentFormat.ROUND_ROBIN || t.getFormat() == TournamentFormat.SWISS) {
            Game first = confirmed.isEmpty() ? null : confirmed.getFirst();
            m.setResult(first == null ? null : resultForMatch(first, m));
            m.setWinner(first == null ? null : first.winner());
            m.setStatus(first == null ? MatchStatus.READY : MatchStatus.COMPLETED);
            matches.flush();
            if (t.getFormat() == TournamentFormat.SWISS) {
                updateSwiss(t);
            } else {
                updateRoundRobinCompletion(t);
            }
            return;
        }

        Game decisive = confirmed.stream().filter(g -> g.getResult().isDecisive()).findFirst().orElse(null);
        User newWinner = decisive == null ? null : decisive.winner();
        Long oldId = m.getWinner() == null ? null : m.getWinner().getId();
        Long newId = newWinner == null ? null : newWinner.getId();

        if (!Objects.equals(oldId, newId)) {
            int totalRounds = matches.maxRound(t.getId());
            if (m.getRoundNumber() == totalRounds) {
                if (newWinner != null) {
                    t.complete(newWinner, Instant.now());
                } else {
                    t.reopen();
                }
            } else {
                TournamentMatch next = matches.findSlot(t.getId(), m.getRoundNumber() + 1,
                                KnockoutBracket.nextBoard(m.getBoardNumber()))
                        .orElseThrow(() -> new IllegalStateException("Bracket slot missing"));
                boolean asWhite = KnockoutBracket.advancesAsWhite(m.getBoardNumber());
                if (oldId != null) {
                    if (next.getStatus() == MatchStatus.COMPLETED || games.existsActiveForMatch(next.getId())) {
                        throw ApiException.conflict("match.next_round_started", "The next round has already started. "
                                + "Void the games played after this one first.");
                    }
                    if (asWhite) {
                        next.setWhite(null);
                    } else {
                        next.setBlack(null);
                    }
                    next.setStatus(MatchStatus.WAITING);
                }
                if (newWinner != null) {
                    place(next, newWinner, asWhite);
                }
            }
        }
        m.setWinner(newWinner);
        m.setResult(decisive == null ? null : resultForMatch(decisive, m));
        m.setStatus(newWinner != null ? MatchStatus.COMPLETED : MatchStatus.READY);
    }

    /**
     * Swiss: when every game of the latest round has a result, pair the next one, or finish the tournament
     * after the last (or when no pairing without a rematch is left). A result taken back reopens it.
     */
    private void updateSwiss(Tournament t) {
        List<TournamentMatch> all = matches.findByTournamentId(t.getId());
        int latest = all.stream().mapToInt(TournamentMatch::getRoundNumber).max().orElse(0);
        boolean latestDone = all.stream().filter(x -> x.getRoundNumber() == latest)
                .allMatch(x -> x.getStatus() == MatchStatus.COMPLETED || x.getStatus() == MatchStatus.BYE);
        boolean allDone = all.stream().allMatch(x -> x.getStatus() == MatchStatus.COMPLETED || x.getStatus() == MatchStatus.BYE);
        if (!allDone) {
            if (t.getStatus() == TournamentStatus.COMPLETED) {
                t.reopen();
            }
            return;
        }
        if (latestDone && latest < t.getSwissRounds() && t.getStatus() == TournamentStatus.IN_PROGRESS && pairNextSwissRound(t, all)) {
            return;
        }
        if (t.getStatus() == TournamentStatus.IN_PROGRESS) {
            List<SwissStandings.Standing> table = swissStandings(t, all);
            t.complete(table.isEmpty() ? null : users.getReferenceById(table.getFirst().playerId()), Instant.now());
        }
    }

    /** Pairs the next Swiss round from the results so far; false if no pairing without a rematch exists. */
    private boolean pairNextSwissRound(Tournament t, List<TournamentMatch> sofar) {
        // Players who withdrew from an online tournament aren't paired any more
        List<TournamentParticipant> ps = participants.findByTournamentId(t.getId()).stream()
                .filter(p -> !p.withdrawn()).toList();
        if (ps.size() < 2) {
            return false;
        }
        Map<Long, Integer> seeds = new HashMap<>();
        Map<Long, User> byId = new HashMap<>();
        for (TournamentParticipant p : ps) {
            seeds.put(p.getUser().getId(), p.getSeed() == null ? Integer.MAX_VALUE : p.getSeed());
            byId.put(p.getUser().getId(), p.getUser());
        }
        Map<Long, Double> scores = new HashMap<>();
        swissStandings(t, sofar).forEach(s -> scores.put(s.playerId(), s.points()));
        List<SwissPairing.Player> players = new ArrayList<>();
        for (Long id : seeds.keySet()) {
            Set<Long> played = new HashSet<>();
            int whites = 0;
            int blacks = 0;
            Boolean lastWhite = null;
            int lastRound = 0;
            boolean hadBye = false;
            for (TournamentMatch m : sofar) {
                if (m.getStatus() == MatchStatus.BYE) {
                    hadBye |= m.getWhite() != null && m.getWhite().getId().equals(id);
                    continue;
                }
                boolean white = m.getWhite() != null && m.getWhite().getId().equals(id);
                boolean black = m.getBlack() != null && m.getBlack().getId().equals(id);
                if (!white && !black) {
                    continue;
                }
                played.add(white ? m.getBlack().getId() : m.getWhite().getId());
                if (white) {
                    whites++;
                } else {
                    blacks++;
                }
                if (m.getRoundNumber() > lastRound) {
                    lastRound = m.getRoundNumber();
                    lastWhite = white;
                }
            }
            players.add(new SwissPairing.Player(id, scores.getOrDefault(id, 0.0), seeds.get(id), played, whites, blacks,
                    lastWhite, hadBye));
        }
        SwissPairing.Round round = SwissPairing.pair(players);
        if (round == null) {
            return false;
        }
        int number = sofar.stream().mapToInt(TournamentMatch::getRoundNumber).max().orElse(0) + 1;
        for (SwissPairing.Pairing p : round.pairings()) {
            matches.save(new TournamentMatch(t, number, p.board(), byId.get(p.white()), byId.get(p.black()), MatchStatus.READY));
        }
        if (round.bye() != null) {
            User solo = byId.get(round.bye());
            TournamentMatch bye = new TournamentMatch(t, number, round.pairings().size(), solo, null, MatchStatus.BYE);
            bye.setWinner(solo);
            matches.save(bye);
        }
        matches.flush();
        return true;
    }

    private List<SwissStandings.Standing> swissStandings(Tournament t, List<TournamentMatch> ms) {
        Map<Long, Integer> seeds = new HashMap<>();
        for (TournamentParticipant p : participants.findByTournamentId(t.getId())) {
            seeds.put(p.getUser().getId(), p.getSeed() == null ? Integer.MAX_VALUE : p.getSeed());
        }
        List<StandingsCalculator.Result> results = results(ms);
        List<Long> byes = ms.stream().filter(m -> m.getStatus() == MatchStatus.BYE && m.getWhite() != null)
                .map(m -> m.getWhite().getId()).toList();
        return SwissStandings.compute(seeds, results, byes);
    }

    /** The finished games of these matches; a pairing neither player showed up for counts as a loss for both. */
    private static List<StandingsCalculator.Result> results(List<TournamentMatch> ms) {
        List<StandingsCalculator.Result> out = new ArrayList<>();
        for (TournamentMatch m : ms) {
            if (m.getStatus() != MatchStatus.COMPLETED || m.getWhite() == null || m.getBlack() == null) {
                continue;
            }
            if (m.getResult() != null) {
                out.add(new StandingsCalculator.Result(m.getWhite().getId(), m.getBlack().getId(), m.getResult().whiteScore()));
            } else if (m.getForfeit() == Forfeit.BOTH) {
                out.add(StandingsCalculator.Result.doubleForfeit(m.getWhite().getId(), m.getBlack().getId()));
            }
        }
        return out;
    }

    private void updateRoundRobinCompletion(Tournament t) {
        List<TournamentMatch> all = matches.findByTournamentId(t.getId());
        boolean done = all.stream().allMatch(x -> x.getStatus() == MatchStatus.COMPLETED);
        if (done) {
            List<StandingsCalculator.Standing> table = standings(t, all);
            User champion = table.isEmpty() ? null : users.getReferenceById(table.getFirst().playerId());
            t.complete(champion, Instant.now());
        } else if (t.getStatus() == TournamentStatus.COMPLETED) {
            t.reopen();
        }
    }

    /** The match result oriented to the match's white/black (players may have swapped colours). */
    private static GameResult resultForMatch(Game g, TournamentMatch m) {
        if (m.getWhite() == null || g.getWhite().getId().equals(m.getWhite().getId())) {
            return g.getResult();
        }
        return switch (g.getResult()) {
            case WHITE_WIN -> GameResult.BLACK_WIN;
            case BLACK_WIN -> GameResult.WHITE_WIN;
            case DRAW -> GameResult.DRAW;
        };
    }

    // ---- online tournaments: rounds of online games ------------------------------------------------------------

    /**
     * Starts round {@code round}: one online game per pairing, with the pairing's colours. A pairing with a player who
     * withdrew is lost by forfeit instead; a knockout slot that nobody reached (neither showed up in the round before)
     * gives the other player a walkover. Tells the players (push) and the club chat. Call with the tournament locked.
     */
    private void beginRound(Tournament t, int round, Instant now) {
        t.setOnlineRound(round);
        Set<Long> withdrawn = withdrawnIds(t);
        int totalRounds = totalRounds(t);
        int started = 0;
        for (TournamentMatch m : matches.findByTournamentId(t.getId())) {
            if (m.getRoundNumber() != round || m.decided()) {
                continue;
            }
            if (m.getStatus() == MatchStatus.WAITING) {
                // Knockout: one side (or both) never came through: a walkover
                User solo = m.getWhite() != null ? m.getWhite() : m.getBlack();
                if (solo != null && withdrawn.contains(solo.getId())) {
                    solo = null;
                }
                m.setWhite(solo);
                m.setBlack(null);
                m.setStatus(MatchStatus.BYE);
                m.setWinner(solo);
                advanceKnockout(t, m, solo, totalRounds);
                continue;
            }
            boolean whiteGone = withdrawn.contains(m.getWhite().getId());
            boolean blackGone = withdrawn.contains(m.getBlack().getId());
            if (whiteGone || blackGone) {
                forfeit(t, m, whiteGone && blackGone ? Forfeit.BOTH : whiteGone ? Forfeit.WHITE : Forfeit.BLACK, totalRounds);
                continue;
            }
            startGame(t, m, m.getWhite(), m.getBlack(), 1, totalRounds, now);
            started++;
        }
        matches.flush();
        if (started > 0) {
            events.publishEvent(new ChatEvents.TournamentRoundStarted(t.getId(), t.getName(), t.getFormat(), round,
                    totalRounds, started, t.timeControl().label()));
        }
        // Every pairing of the round was decided without a game (everyone withdrew): go on
        maybeAdvance(t, now);
    }

    /** Starts the online game of a pairing (game {@code number}: 1, or a knockout replay) and tells both players. */
    private void startGame(Tournament t, TournamentMatch m, User white, User black, int number, int totalRounds, Instant now) {
        OnlineGame g = onlineGames.save(OnlineGame.forTournament(white, black, t.getCreatedBy(), m.getId(), t.isRated(),
                t.timeControl(), now));
        String tc = t.timeControl().label();
        events.publishEvent(new PushEvents.TournamentGameStarted(g.getId(), white.getId(), t.getName(), t.getFormat(),
                m.getRoundNumber(), totalRounds, number, black.getRealName(), true, tc));
        events.publishEvent(new PushEvents.TournamentGameStarted(g.getId(), black.getId(), t.getName(), t.getFormat(),
                m.getRoundNumber(), totalRounds, number, white.getRealName(), false, tc));
    }

    /**
     * An online game of a tournament pairing has ended (or was called off): records the result straight away (the
     * server saw the game; no confirmation), starts a knockout replay after a draw, and when that was the round's last
     * game starts the next round (or finishes the tournament). Runs in the transaction that ended the game, with the
     * game row locked; locks the tournament, so two games ending at once are handled one after the other.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void onlineGameEnded(long onlineGameId) {
        OnlineGame g = onlineGames.findById(onlineGameId).orElse(null);
        if (g == null || g.getTournamentMatchId() == null || g.active()) {
            return;
        }
        Long tournamentId = matches.findTournamentId(g.getTournamentMatchId()).orElse(null);
        if (tournamentId == null) {
            return;
        }
        // The game's end must be written before a replay of the same pairing is inserted (one active game per pairing)
        onlineGames.flush();
        Tournament t = tournaments.findByIdForUpdate(tournamentId).orElseThrow();
        TournamentMatch m = matches.findById(g.getTournamentMatchId()).orElseThrow();
        if (t.getStatus() != TournamentStatus.IN_PROGRESS || m.decided()) {
            return; // cancelled, or recorded already
        }
        Instant now = Instant.now();
        applyEnded(t, m, g, totalRounds(t), now);
        maybeAdvance(t, now);
    }

    /** Applies a pairing's latest online game, which has ended, to the pairing. */
    private void applyEnded(Tournament t, TournamentMatch m, OnlineGame g, int totalRounds, Instant now) {
        if (g.getStatus() == OnlineGame.Status.ABORTED) {
            if (g.getEndReason() == EndReason.FORFEIT) {
                forfeit(t, m, Forfeit.BOTH, totalRounds); // neither player showed up
            } else {
                // Called off some other way (an admin, say): the pairing is played again
                startGame(t, m, g.getWhite(), g.getBlack(), (int) onlineGames.countPlayedByMatch(m.getId()) + 1, totalRounds, now);
            }
            return;
        }
        boolean sameColours = g.getWhite().getId().equals(m.getWhite().getId());
        GameResult result = sameColours ? g.getResult() : g.getResult().reversed();
        User winner = g.getResult() == GameResult.DRAW ? null
                : g.getResult() == GameResult.WHITE_WIN ? g.getWhite() : g.getBlack();
        // Lost without a game: no first move in time, or withdrew before both had moved
        boolean unplayed = g.getEndReason() == EndReason.FORFEIT || (g.getEndReason() == EndReason.WITHDREW && g.getPlies() < 2);
        Forfeit forfeit = !unplayed ? null : result == GameResult.WHITE_WIN ? Forfeit.BLACK : Forfeit.WHITE;

        if (t.getFormat() == TournamentFormat.SINGLE_ELIMINATION && winner == null) {
            int number = (int) onlineGames.countPlayedByMatch(m.getId()); // the knockout sequence: games with a result
            if (number < ARMAGEDDON_FROM) {
                // A drawn knockout game is played again at once, colours reversed
                startGame(t, m, g.getBlack(), g.getWhite(), number + 1, totalRounds, now);
                return;
            }
            // Armageddon: the draw sends Black through
            winner = g.getBlack();
            result = winner.getId().equals(m.getWhite().getId()) ? GameResult.WHITE_WIN : GameResult.BLACK_WIN;
        }
        m.setResult(result);
        m.setWinner(winner);
        m.setForfeit(forfeit);
        m.setStatus(MatchStatus.COMPLETED);
        if (t.getFormat() == TournamentFormat.SINGLE_ELIMINATION) {
            advanceKnockout(t, m, winner, totalRounds);
        }
    }

    /** The pairing is lost without being played by {@code who} (BOTH: neither gets anything). */
    private void forfeit(Tournament t, TournamentMatch m, Forfeit who, int totalRounds) {
        m.setForfeit(who);
        m.setStatus(MatchStatus.COMPLETED);
        m.setResult(switch (who) {
            case WHITE -> GameResult.BLACK_WIN;
            case BLACK -> GameResult.WHITE_WIN;
            case BOTH -> null;
        });
        User winner = switch (who) {
            case WHITE -> m.getBlack();
            case BLACK -> m.getWhite();
            case BOTH -> null;
        };
        m.setWinner(winner);
        if (t.getFormat() == TournamentFormat.SINGLE_ELIMINATION) {
            advanceKnockout(t, m, winner, totalRounds);
        }
    }

    /** Knockout: puts the winner in their place in the next round (nobody: the slot stays empty, a walkover). */
    private void advanceKnockout(Tournament t, TournamentMatch m, User winner, int totalRounds) {
        if (winner == null || m.getRoundNumber() >= totalRounds) {
            return;
        }
        TournamentMatch next = matches.findSlot(t.getId(), m.getRoundNumber() + 1, KnockoutBracket.nextBoard(m.getBoardNumber()))
                .orElseThrow(() -> new IllegalStateException("Bracket slot missing"));
        place(next, winner, KnockoutBracket.advancesAsWhite(m.getBoardNumber()));
    }

    /**
     * When every pairing of the round being played is decided: finishes the tournament after the last round, or starts
     * the next (by itself when the organiser chose that; otherwise the organiser starts it). Call with the tournament locked.
     */
    private void maybeAdvance(Tournament t, Instant now) {
        if (!t.online() || t.getStatus() != TournamentStatus.IN_PROGRESS || t.getOnlineRound() == null) {
            return;
        }
        List<TournamentMatch> all = matches.findByTournamentId(t.getId());
        if (!roundDone(all, t.getOnlineRound())) {
            return;
        }
        if (t.getOnlineRound() >= totalRounds(t)) {
            finishOnline(t, all, now);
        } else if (t.isAutoAdvance()) {
            nextRound(t, all, now);
        }
    }

    private static boolean roundDone(List<TournamentMatch> all, int round) {
        return all.stream().filter(m -> m.getRoundNumber() == round).allMatch(TournamentMatch::decided);
    }

    /** Pairs (Swiss) and starts the round after the one just finished. */
    private void nextRound(Tournament t, List<TournamentMatch> all, Instant now) {
        if (t.getFormat() == TournamentFormat.SWISS && !pairNextSwissRound(t, all)) {
            finishOnline(t, all, now); // nobody left to pair without a rematch
            return;
        }
        beginRound(t, t.getOnlineRound() + 1, now);
    }

    private void finishOnline(Tournament t, List<TournamentMatch> all, Instant now) {
        User champion = switch (t.getFormat()) {
            case ROUND_ROBIN -> {
                List<StandingsCalculator.Standing> table = standings(t, all);
                yield table.isEmpty() ? null : users.getReferenceById(table.getFirst().playerId());
            }
            case SWISS -> {
                List<SwissStandings.Standing> table = swissStandings(t, all);
                yield table.isEmpty() ? null : users.getReferenceById(table.getFirst().playerId());
            }
            case SINGLE_ELIMINATION -> {
                int last = all.stream().mapToInt(TournamentMatch::getRoundNumber).max().orElse(0);
                yield all.stream().filter(m -> m.getRoundNumber() == last).map(TournamentMatch::getWinner)
                        .filter(Objects::nonNull).findFirst().orElse(null);
            }
        };
        t.complete(champion, now);
        events.publishEvent(new ChatEvents.TournamentFinished(t.getId(), t.getName(),
                champion == null ? null : users.findById(champion.getId()).map(User::getRealName).orElse(null)));
    }

    /** The organiser starts the next round (when rounds don't start by themselves), once the current one is over. */
    @Transactional
    public TournamentDetail startNextRound(long id, CurrentUser actor) {
        Tournament t = loadForUpdate(id);
        requireManage(t, actor);
        requireStatus(t, TournamentStatus.IN_PROGRESS);
        requireOnline(t);
        List<TournamentMatch> all = matches.findByTournamentId(id);
        if (t.getOnlineRound() == null || !roundDone(all, t.getOnlineRound())) {
            throw ApiException.conflict("tournament.round_not_finished", "The round isn't finished yet");
        }
        Instant now = Instant.now();
        if (t.getOnlineRound() >= totalRounds(t)) {
            finishOnline(t, all, now);
        } else {
            nextRound(t, all, now);
        }
        return detail(t, actor);
    }

    /**
     * Leaves a running online tournament: {@code playerId} (an organiser or admin withdrawing someone), or the caller.
     * Every pairing of theirs still to be played is lost by forfeit, now or when its round starts (Swiss: they're no
     * longer paired). Their game being played, if any, is ended by the caller ({@code OnlineGameService.withdraw}),
     * which locks it before calling this.
     */
    @Transactional
    public void withdraw(long id, Long playerId, CurrentUser actor) {
        Tournament t = loadForUpdate(id);
        requireOnline(t);
        requireStatus(t, TournamentStatus.IN_PROGRESS);
        long who = playerId == null ? actor.id() : playerId;
        if (who != actor.id()) {
            requireManage(t, actor);
        }
        TournamentParticipant p = participants.findById(new TournamentParticipant.Key(id, who))
                .orElseThrow(() -> ApiException.conflict("tournament.not_joined", "Not in this tournament"));
        if (p.withdrawn()) {
            throw ApiException.conflict("tournament.already_withdrawn", "Already withdrawn from this tournament");
        }
        Instant now = Instant.now();
        p.withdraw(now);
        participants.flush();
        Set<Long> withdrawn = withdrawnIds(t);
        int totalRounds = totalRounds(t);
        for (TournamentMatch m : matches.findByTournamentId(id)) {
            boolean waitsForAGame = t.getOnlineRound() == null || m.getRoundNumber() > t.getOnlineRound()
                    || onlineGames.countByMatch(m.getId()) == 0;
            if (m.getStatus() != MatchStatus.READY || !m.involves(who) || !waitsForAGame) {
                continue;
            }
            boolean whiteGone = withdrawn.contains(m.getWhite().getId());
            boolean blackGone = withdrawn.contains(m.getBlack().getId());
            forfeit(t, m, whiteGone && blackGone ? Forfeit.BOTH : whiteGone ? Forfeit.WHITE : Forfeit.BLACK, totalRounds);
        }
        matches.flush();
        maybeAdvance(t, now);
    }

    /**
     * The minute sweep's part: starts clock tournaments whose start time has come (when set to start by themselves),
     * and catches up on anything a crash may have left undone: a pairing of the round being played without a game, a
     * game that ended without its result being recorded, a finished round that wasn't followed by the next. Each
     * tournament in its own transaction. Returns how many tournaments it changed.
     */
    public int sweepOnline(Instant now) {
        int changed = 0;
        for (Long id : tournaments.findOnlineToSweep()) {
            try {
                if (Boolean.TRUE.equals(tx.execute(s -> reconcile(id, now)))) {
                    changed++;
                }
            } catch (RuntimeException e) {
                log.warn("Online tournament {}: sweep failed", id, e);
            }
        }
        return changed;
    }

    private final java.util.concurrent.atomic.AtomicLong lastLazySweep = new java.util.concurrent.atomic.AtomicLong();

    /**
     * {@link #sweepOnline}, at most every 15 seconds, for pages that are read (the free API sleeps, so the minute
     * schedule alone can't start a tournament on time).
     */
    public void sweepOnlineIfDue() {
        long now = System.currentTimeMillis();
        long last = lastLazySweep.get();
        if (now - last < 15_000 || !lastLazySweep.compareAndSet(last, now)) {
            return;
        }
        sweepOnline(Instant.now());
    }

    private boolean reconcile(long id, Instant now) {
        Tournament t = tournaments.findByIdForUpdate(id).orElse(null);
        if (t == null || !t.online()) {
            return false;
        }
        if (t.getStatus() == TournamentStatus.REGISTRATION) {
            if (!t.isAutoStart() || t.getStartsAt() == null || now.isBefore(t.getStartsAt())) {
                return false;
            }
            if (now.isAfter(t.getStartsAt().plus(AUTO_START_GRACE))) {
                // Too late to start by itself (the server was asleep, or too few had joined): the organiser decides
                t.stopAutoStart();
                log.info("Online tournament {}: start time passed without starting; left to the organiser", id);
                return true;
            }
            if (participants.findByTournamentId(id).stream().filter(p -> p.getUser().isEnabled()).count() < minPlayers(t.getFormat())) {
                return false;
            }
            startNow(t);
            log.info("Online tournament {} started at its start time", id);
            return true;
        }
        if (t.getStatus() != TournamentStatus.IN_PROGRESS) {
            return false;
        }
        if (t.getOnlineRound() == null) {
            beginRound(t, 1, now);
            return true;
        }
        Integer roundBefore = t.getOnlineRound();
        int totalRounds = totalRounds(t);
        boolean changed = false;
        List<TournamentMatch> round = matches.findByTournamentId(id).stream()
                .filter(m -> m.getRoundNumber() == t.getOnlineRound() && !m.decided()).toList();
        Map<Long, List<OnlineGame>> byMatch = round.isEmpty() ? Map.of()
                : onlineGames.findByMatchIds(round.stream().map(TournamentMatch::getId).toList()).stream()
                .collect(Collectors.groupingBy(OnlineGame::getTournamentMatchId));
        for (TournamentMatch m : round) {
            if (m.getStatus() != MatchStatus.READY) {
                continue;
            }
            List<OnlineGame> gs = byMatch.getOrDefault(m.getId(), List.of());
            if (gs.stream().anyMatch(OnlineGame::active)) {
                continue;
            }
            if (gs.isEmpty()) {
                startGame(t, m, m.getWhite(), m.getBlack(), 1, totalRounds, now);
            } else {
                applyEnded(t, m, gs.getLast(), totalRounds, now);
            }
            changed = true;
        }
        matches.flush();
        TournamentStatus before = t.getStatus();
        maybeAdvance(t, now);
        return changed || before != t.getStatus() || !Objects.equals(roundBefore, t.getOnlineRound());
    }

    /** Rounds in all: Swiss, the planned number; otherwise the fixtures' last round. */
    private int totalRounds(Tournament t) {
        if (t.getFormat() == TournamentFormat.SWISS && t.getSwissRounds() != null) {
            return t.getSwissRounds();
        }
        Integer max = matches.maxRound(t.getId());
        return max == null ? 0 : max;
    }

    private Set<Long> withdrawnIds(Tournament t) {
        return participants.findByTournamentId(t.getId()).stream().filter(TournamentParticipant::withdrawn)
                .map(p -> p.getUser().getId()).collect(Collectors.toSet());
    }

    private static void requireOnline(Tournament t) {
        if (!t.online()) {
            throw ApiException.conflict("tournament.not_online", "Only for tournaments played online");
        }
    }

    /**
     * Which tournament each of these online games belongs to ({@code matchIds}: game id → its pairing), for the game
     * pages, the lobby and the Watch page. Games outside tournaments are left out.
     */
    @Transactional(readOnly = true)
    public Map<Long, TournamentGameRef> refsFor(Map<Long, Long> matchIds) {
        if (matchIds.isEmpty()) {
            return Map.of();
        }
        Map<Long, TournamentMatch> ms = matches.findWithTournament(new HashSet<>(matchIds.values())).stream()
                .collect(Collectors.toMap(TournamentMatch::getId, Function.identity()));
        // Which game of its pairing each one is (knockout replays)
        Map<Long, Integer> numbers = new HashMap<>();
        Map<Long, Integer> counter = new HashMap<>();
        for (OnlineGame g : onlineGames.findByMatchIds(ms.keySet())) {
            // A game called off without a result (and replayed) isn't part of the knockout sequence
            int before = counter.getOrDefault(g.getTournamentMatchId(), 0);
            numbers.put(g.getId(), before + 1);
            if (g.getStatus() != OnlineGame.Status.ABORTED) {
                counter.put(g.getTournamentMatchId(), before + 1);
            }
        }
        Map<Long, Integer> totals = new HashMap<>();
        Map<Long, TournamentGameRef> out = new HashMap<>();
        matchIds.forEach((gameId, matchId) -> {
            TournamentMatch m = ms.get(matchId);
            if (m == null) {
                return;
            }
            Tournament t = m.getTournament();
            int total = totals.computeIfAbsent(t.getId(), x -> totalRounds(t));
            int number = numbers.getOrDefault(gameId, 1);
            out.put(gameId, new TournamentGameRef(t.getId(), t.getName(), t.getFormat(), matchId, m.getRoundNumber(),
                    total, number, t.getFormat() == TournamentFormat.SINGLE_ELIMINATION && number >= ARMAGEDDON_FROM));
        });
        return out;
    }

    // ---- mapping -------------------------------------------------------------------------------

    private TournamentDetail detail(Tournament t, CurrentUser actor) {
        List<TournamentParticipant> ps = new ArrayList<>(participants.findByTournamentId(t.getId()));
        ps.sort(Comparator.comparing((TournamentParticipant p) -> p.getSeed() == null ? Integer.MAX_VALUE : p.getSeed())
                .thenComparing(p -> p.getUser().getUsername().toLowerCase(Locale.ROOT)));
        List<TournamentMatch> ms = matches.findByTournamentId(t.getId());

        Map<Long, List<Game>> gamesByMatch = ms.isEmpty() ? Map.of()
                : games.findActiveByMatchIds(ms.stream().map(TournamentMatch::getId).toList()).stream()
                .collect(Collectors.groupingBy(g -> g.getMatch().getId()));
        // Online: each pairing's games (a knockout pairing can have replays), oldest first
        Map<Long, List<OnlineGame>> onlineByMatch = !t.online() || ms.isEmpty() ? Map.of()
                : onlineGames.findByMatchIds(ms.stream().map(TournamentMatch::getId).toList()).stream()
                .collect(Collectors.groupingBy(OnlineGame::getTournamentMatchId));
        Instant now = Instant.now();

        // Swiss rounds are paired one at a time: the total is the planned number
        int totalRounds = t.getFormat() == TournamentFormat.SWISS && t.getSwissRounds() != null ? t.getSwissRounds()
                : ms.stream().mapToInt(TournamentMatch::getRoundNumber).max().orElse(0);
        TreeMap<Integer, List<MatchDto>> byRound = new TreeMap<>();
        Integer currentRound = null;
        int completed = 0;
        int playable = 0;
        for (TournamentMatch m : ms) {
            List<Game> gs = gamesByMatch.getOrDefault(m.getId(), List.of());
            byRound.computeIfAbsent(m.getRoundNumber(), r -> new ArrayList<>())
                    .add(matchDto(t, m, gs, onlineByMatch.getOrDefault(m.getId(), List.of()), now));
            if (m.getStatus() != MatchStatus.BYE) {
                playable++;
                if (m.getStatus() == MatchStatus.COMPLETED) {
                    completed++;
                }
            }
            if (m.getStatus() == MatchStatus.READY && (currentRound == null || m.getRoundNumber() < currentRound)) {
                currentRound = m.getRoundNumber();
            }
        }
        if (t.online()) {
            // Online, the round being played is the one the server started
            currentRound = t.getStatus() == TournamentStatus.IN_PROGRESS ? t.getOnlineRound() : null;
        }
        List<RoundDto> rounds = new ArrayList<>();
        byRound.forEach((r, list) -> rounds.add(new RoundDto(r, roundName(t, r, totalRounds), list)));

        Set<Long> withdrawn = ps.stream().filter(TournamentParticipant::withdrawn).map(p -> p.getUser().getId())
                .collect(Collectors.toSet());
        List<StandingDto> standingDtos = null;
        Map<Long, User> people = ps.stream().map(TournamentParticipant::getUser)
                .collect(Collectors.toMap(User::getId, Function.identity()));
        GameMode pool = t.online() ? GameMode.ONLINE : GameMode.OTB;
        if (t.getFormat() == TournamentFormat.ROUND_ROBIN && !ms.isEmpty()) {
            standingDtos = standings(t, ms).stream()
                    .map(s -> new StandingDto(s.rank(), PlayerRef.of(people.get(s.playerId()), pool), s.played(), s.wins(),
                            s.draws(), s.losses(), s.points(), s.sonnebornBerger(), 0, null, withdrawn.contains(s.playerId())))
                    .toList();
        } else if (t.getFormat() == TournamentFormat.SWISS && !ms.isEmpty()) {
            standingDtos = swissStandings(t, ms).stream()
                    .map(s -> new StandingDto(s.rank(), PlayerRef.of(people.get(s.playerId()), pool), s.played(), s.wins(),
                            s.draws(), s.losses(), s.points(), s.sonnebornBerger(), s.byes(), s.buchholz(),
                            withdrawn.contains(s.playerId())))
                    .toList();
        }

        boolean joined = ps.stream().anyMatch(p -> p.getUser().getId() == actor.id());
        boolean open = t.getStatus() == TournamentStatus.REGISTRATION || t.getStatus() == TournamentStatus.IN_PROGRESS;
        boolean canManage = open && (actor.admin() || t.getCreatedBy().getId() == actor.id());
        boolean canJoin = t.getStatus() == TournamentStatus.REGISTRATION && !joined && ps.size() < MAX_PLAYERS;

        boolean running = t.online() && t.getStatus() == TournamentStatus.IN_PROGRESS && t.getOnlineRound() != null;
        boolean roundOver = running && roundDone(ms, t.getOnlineRound()) && t.getOnlineRound() < totalRounds;
        Integer nextRound = roundOver ? t.getOnlineRound() + 1 : null;
        boolean canWithdraw = running && joined && !withdrawn.contains(actor.id());

        return new TournamentDetail(summary(t, ps.size()),
                ps.stream().map(p -> new ParticipantDto(PlayerRef.of(p.getUser(), pool), p.getSeed(), p.withdrawn())).toList(),
                rounds, standingDtos, currentRound, totalRounds, completed, playable, canManage, canJoin, joined,
                canManage && nextRound != null, nextRound, canWithdraw);
    }

    private List<StandingsCalculator.Standing> standings(Tournament t, List<TournamentMatch> ms) {
        List<TournamentParticipant> ps = participants.findByTournamentId(t.getId());
        Map<Long, String> names = ps.stream().collect(Collectors.toMap(p -> p.getUser().getId(),
                p -> p.getUser().getUsername().toLowerCase(Locale.ROOT)));
        return StandingsCalculator.compute(new ArrayList<>(names.keySet()), results(ms),
                Comparator.comparing((Long id) -> names.getOrDefault(id, "")));
    }

    private MatchDto matchDto(Tournament t, TournamentMatch m, List<Game> gs, List<OnlineGame> online, Instant now) {
        Long openGameId = gs.stream()
                .filter(g -> g.getStatus() == GameStatus.PENDING || g.getStatus() == GameStatus.DISPUTED)
                .map(Game::getId).findFirst().orElse(null);
        List<MatchGameDto> gameDtos = gs.stream()
                .map(g -> new MatchGameDto(g.getId(), g.getWhite().getId(), g.getBlack().getId(), g.getResult(),
                        g.getStatus(), g.getPlayedAt()))
                .toList();
        OnlineGame latest = online.isEmpty() ? null : online.getLast();
        int played = (int) online.stream().filter(x -> x != latest && x.getStatus() != OnlineGame.Status.ABORTED).count();
        MatchOnlineDto live = latest == null ? null : onlineDto(t, latest, played + 1, now);
        // Online knockout: a drawn game being replayed (or about to be)
        boolean replay = t.online() ? online.size() > 1 && !m.decided() : needsReplay(t, m, gs);
        GameMode pool = t.online() ? GameMode.ONLINE : GameMode.OTB;
        return new MatchDto(m.getId(), m.getRoundNumber(), m.getBoardNumber(), PlayerRef.of(m.getWhite(), pool),
                PlayerRef.of(m.getBlack(), pool), m.getStatus(), m.getResult(), PlayerRef.of(m.getWinner(), pool), gameDtos,
                openGameId, replay, m.getForfeit(), latest == null ? null : latest.getId(), live);
    }

    private static MatchOnlineDto onlineDto(Tournament t, OnlineGame g, int number, Instant now) {
        var board = g.board().position();
        return new MatchOnlineDto(g.getId(), g.getStatus(), g.getResult(), g.getEndReason(),
                PlayerRef.of(g.getWhite(), GameMode.ONLINE), PlayerRef.of(g.getBlack(), GameMode.ONLINE), board.fen(),
                g.getLastMove(), board.turn(), g.getPlies(), ClockDto.of(g, now), number,
                t.getFormat() == TournamentFormat.SINGLE_ELIMINATION && number >= ARMAGEDDON_FROM, g.getStartedAt(),
                g.getEndedAt());
    }

    private static boolean needsReplay(Tournament t, TournamentMatch m, List<Game> gs) {
        return t.getFormat() == TournamentFormat.SINGLE_ELIMINATION && m.getStatus() == MatchStatus.READY
                && gs.stream().anyMatch(g -> g.getStatus() == GameStatus.CONFIRMED && !g.getResult().isDecisive());
    }

    private static String roundName(Tournament t, int round, int totalRounds) {
        return t.getFormat() == TournamentFormat.SINGLE_ELIMINATION
                ? KnockoutBracket.roundName(round, totalRounds)
                : "Round " + round;
    }

    private TournamentSummary summary(Tournament t, int participantCount) {
        return new TournamentSummary(t.getId(), t.getName(), t.getFormat(), t.getStatus(), t.isDoubleRoundRobin(), t.getSwissRounds(),
                participantCount, PlayerRef.of(t.getCreatedBy()), PlayerRef.of(t.getWinner()), t.getCreatedAt(),
                t.getStartedAt(), t.getCompletedAt(), t.getPlayMode(), TimeControlDto.of(t.timeControl()),
                t.online() && t.isRated(), t.online() && t.isAutoAdvance(), t.getStartsAt(), t.isAutoStart(), t.getOnlineRound());
    }

    // ---- helpers -------------------------------------------------------------------------------

    private Tournament load(long id) {
        return tournaments.findById(id).orElseThrow(() -> ApiException.notFound("tournament.not_found", "Tournament not found"));
    }

    private Tournament loadForUpdate(long id) {
        return tournaments.findByIdForUpdate(id)
                .orElseThrow(() -> ApiException.notFound("tournament.not_found", "Tournament not found"));
    }

    private static void requireManage(Tournament t, CurrentUser actor) {
        if (!actor.admin() && t.getCreatedBy().getId() != actor.id()) {
            throw ApiException.forbidden("tournament.not_manager", "Only the organiser or an admin can do that");
        }
    }

    private static void requireStatus(Tournament t, TournamentStatus expected) {
        if (t.getStatus() != expected) {
            throw ApiException.conflict("tournament.wrong_status", "Not possible while the tournament is "
                    + t.getStatus().name().toLowerCase(Locale.ROOT).replace('_', ' ')).with("status", t.getStatus().name());
        }
    }

    private List<User> validPlayers(List<Long> ids) {
        Set<Long> unique = new LinkedHashSet<>(ids);
        if (unique.size() != ids.size()) {
            throw ApiException.badRequest("tournament.duplicate_player", "A player is listed twice");
        }
        if (unique.size() > MAX_PLAYERS) {
            throw ApiException.badRequest("tournament.max_players", "At most " + MAX_PLAYERS + " players").with("max", MAX_PLAYERS);
        }
        List<User> found = users.findAllById(unique);
        if (found.size() != unique.size() || found.stream().anyMatch(u -> !u.isEnabled())) {
            throw ApiException.badRequest("player.unknown_or_disabled", "Unknown or disabled player");
        }
        return found;
    }
}
