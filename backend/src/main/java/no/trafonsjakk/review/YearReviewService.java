package no.trafonsjakk.review;

import java.time.Instant;
import java.time.Year;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import no.trafonsjakk.analysis.AnalysisRepository;
import no.trafonsjakk.analysis.MoveText;
import no.trafonsjakk.award.AwardRepository;
import no.trafonsjakk.award.AwardService;
import no.trafonsjakk.chess.Move;
import no.trafonsjakk.chess.Position;
import no.trafonsjakk.common.ApiException;
import no.trafonsjakk.game.Game;
import no.trafonsjakk.game.GameRepository;
import no.trafonsjakk.rating.Glicko2;
import no.trafonsjakk.rating.RatingHistory;
import no.trafonsjakk.rating.RatingHistoryRepository;
import no.trafonsjakk.review.YearReviewCalculator.AwardKind;
import no.trafonsjakk.review.YearReviewCalculator.AwardRow;
import no.trafonsjakk.review.YearReviewCalculator.GameRow;
import no.trafonsjakk.review.YearReviewDtos.BestMonth;
import no.trafonsjakk.review.YearReviewDtos.BuzzGame;
import no.trafonsjakk.review.YearReviewDtos.GameRef;
import no.trafonsjakk.review.YearReviewDtos.GroupYear;
import no.trafonsjakk.review.YearReviewDtos.PlayerYear;
import no.trafonsjakk.social.GameCommentRepository;
import no.trafonsjakk.social.KudosRepository;
import no.trafonsjakk.user.PlayerRef;
import no.trafonsjakk.user.User;
import no.trafonsjakk.user.UserRepository;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** "Årets sjakk": a calendar year (Norwegian time) of confirmed games, for one player or the whole group. */
@Service
public class YearReviewService {

    static final int EARLIEST = 2000;

    private final GameRepository games;
    private final RatingHistoryRepository history;
    private final UserRepository users;
    private final KudosRepository kudos;
    private final GameCommentRepository comments;
    private final AwardRepository awards;
    private final AnalysisRepository analyses;
    private final JdbcTemplate jdbc;
    private final ZoneId zone;

    public YearReviewService(GameRepository games, RatingHistoryRepository history, UserRepository users,
                             KudosRepository kudos, GameCommentRepository comments, AwardRepository awards,
                             AwardService awardService, AnalysisRepository analyses, JdbcTemplate jdbc) {
        this.games = games;
        this.history = history;
        this.users = users;
        this.kudos = kudos;
        this.comments = comments;
        this.awards = awards;
        this.analyses = analyses;
        this.jdbc = jdbc;
        this.zone = awardService.zone();
    }

    @Transactional(readOnly = true)
    public PlayerYear player(int year, String username) {
        check(year);
        User u = users.findByUsernameIgnoreCase(username)
                .orElseThrow(() -> ApiException.notFound("player.not_found", "Player not found"));
        Data d = load(year);
        YearReviewCalculator.PlayerYear p = YearReviewCalculator.player(u.getId(), d.rows, d.awards);
        boolean complete = complete(year);
        YearReviewDtos.Puzzles puzzles = puzzles(u.getId(), d);
        if (p == null) {
            return new PlayerYear(year, complete, PlayerRef.of(u), 0, 0, 0, 0, 0, null, null, null, List.of(), null, null,
                    null, null, null, null, 0, null, 0, null, d.playerCount(), List.of(), 0, 0, 0, 0, 0, null, null, puzzles);
        }
        YearReviewCalculator.Accuracy accuracy = YearReviewCalculator.accuracy(u.getId(), d.analysed);
        Set<Long> extra = new HashSet<>();
        if (accuracy != null && accuracy.best() != null) {
            extra.add(accuracy.best().opponentId());
        }
        Map<Long, User> people = people(p, extra);
        Function<Long, PlayerRef> ref = id -> PlayerRef.of(people.get(id));
        return new PlayerYear(year, complete, PlayerRef.of(u), p.games(), p.wins(), p.draws(), p.losses(), p.points(),
                round(p.ratingStart()), round(p.ratingEnd()), round(p.ratingPeak()),
                p.ratingByMonth().stream().map(m -> new YearReviewDtos.MonthRating(m.month().toString(), round(m.rating()))).toList(),
                p.bestMonth() == null ? null : new BestMonth(p.bestMonth().month().toString(), p.bestMonth().games(),
                        p.bestMonth().wins(), p.bestMonth().draws(), p.bestMonth().losses(), p.bestMonth().overExpected(),
                        round(p.bestMonth().ratingChange())),
                upset(p.biggestUpset(), ref, d),
                p.rival() == null ? null : new YearReviewDtos.Rival(ref.apply(p.rival().opponentId()), p.rival().games(),
                        p.rival().wins(), p.rival().draws(), p.rival().losses()),
                streak(p.longestWinStreak(), ref),
                p.favoriteOpening() == null ? null : new YearReviewDtos.Opening(p.favoriteOpening().name(),
                        p.favoriteOpening().games(), p.favoriteOpening().scorePct()),
                weekday(p.busiestWeekday()), p.monthsActive(),
                buzz(p.mostKudos(), d), p.gamesWithMoves(), p.rankByGames(), p.players(),
                p.awards().stream().map(a -> new YearReviewDtos.YearAward(a.month().toString(), AwardRepository.Kind.valueOf(a.kind().name()))).toList(),
                p.onlineGames(), p.underdogWins(), p.quickWins(), p.bounceBacks(), p.movesPlayed(), p.averageGameLength(),
                accuracy == null ? null : new YearReviewDtos.Accuracy(accuracy.games(), accuracy.average(),
                        accuracy.best() == null ? null : new YearReviewDtos.AccuracyGame(accuracy.best().gameId(),
                                accuracy.best().playedAt(), ref.apply(accuracy.best().opponentId()), accuracy.best().accuracy(),
                                accuracy.best().score())),
                puzzles);
    }

    @Transactional(readOnly = true)
    public GroupYear group(int year) {
        check(year);
        Data d = load(year);
        YearReviewCalculator.GroupYear g = YearReviewCalculator.group(d.rows, d.awards);
        Set<Long> ids = new HashSet<>();
        g.mostGames().forEach(x -> ids.add(x.userId()));
        g.climbers().forEach(x -> ids.add(x.userId()));
        g.awardLeaders().forEach(x -> ids.add(x.userId()));
        if (g.giantKiller() != null) {
            ids.add(g.giantKiller().winnerId());
            ids.add(g.giantKiller().loserId());
        }
        if (g.longestWinStreak() != null) {
            ids.add(g.longestWinStreak().userId());
        }
        if (g.topRivalry() != null) {
            ids.add(g.topRivalry().aId());
            ids.add(g.topRivalry().bId());
        }
        YearReviewCalculator.AccuracyGame sharpest = YearReviewCalculator.bestAccuracy(d.analysed);
        if (sharpest != null) {
            ids.add(sharpest.userId());
            ids.add(sharpest.opponentId());
        }
        Range r = d.range();
        int puzzlesSolved = jdbc.queryForObject("""
                select count(distinct (user_id, puzzle_id)) from puzzle_attempts
                where solved and attempted_at >= ? and attempted_at < ?""",
                Integer.class, r.from(), r.to());
        List<long[]> solvers = jdbc.query("""
                select a.user_id, count(distinct a.puzzle_id) as solved from puzzle_attempts a
                join users u on u.id = a.user_id and u.enabled
                where a.solved and a.attempted_at >= ? and a.attempted_at < ?
                group by a.user_id order by solved desc, a.user_id limit 1""",
                (rs, i) -> new long[] {rs.getLong("user_id"), rs.getLong("solved")}, r.from(), r.to());
        solvers.forEach(x -> ids.add(x[0]));
        Map<Long, User> people = usersById(ids);
        Function<Long, PlayerRef> ref = id -> PlayerRef.of(people.get(id));
        return new GroupYear(year, complete(year), g.games(), g.players(), g.whiteWins(), g.draws(), g.blackWins(),
                g.gamesWithMoves(), g.kudos(), g.comments(),
                g.busiestMonth() == null ? null : new YearReviewDtos.MonthCount(g.busiestMonth().month().toString(), g.busiestMonth().games()),
                weekday(g.busiestWeekday()), buzz(g.gameOfTheYear(), d), upset(g.giantKiller(), ref, d),
                g.awardLeaders().stream().map(a -> new YearReviewDtos.AwardLeader(ref.apply(a.userId()), a.playerOfMonth(), a.mostActive())).toList(),
                g.mostGames().stream().map(c -> new YearReviewDtos.PlayerCount(ref.apply(c.userId()), c.count())).toList(),
                g.climbers().stream().map(c -> new YearReviewDtos.Climber(ref.apply(c.userId()), round(c.change()), round(c.start()), round(c.end()))).toList(),
                streak(g.longestWinStreak(), ref),
                g.topRivalry() == null ? null : new YearReviewDtos.Rivalry(ref.apply(g.topRivalry().aId()), ref.apply(g.topRivalry().bId()),
                        g.topRivalry().games(), g.topRivalry().aWins(), g.topRivalry().draws(), g.topRivalry().bWins()),
                g.onlineGames(), g.plies(),
                g.topOpening() == null ? null : new YearReviewDtos.Opening(g.topOpening().name(), g.topOpening().games(),
                        g.topOpening().scorePct()),
                sharpest == null ? null : new YearReviewDtos.BestAccuracy(sharpest.gameId(), sharpest.playedAt(),
                        ref.apply(sharpest.userId()), ref.apply(sharpest.opponentId()), sharpest.accuracy()),
                puzzlesSolved,
                solvers.isEmpty() ? null : new YearReviewDtos.PlayerCount(ref.apply(solvers.getFirst()[0]), (int) solvers.getFirst()[1]));
    }

    /** The puzzles a player tried in the year, or null if none (and no Puzzle Rush either). */
    private YearReviewDtos.Puzzles puzzles(long userId, Data d) {
        Range r = d.range();
        int[] counts = jdbc.queryForObject("""
                select count(distinct puzzle_id) as attempted, count(distinct puzzle_id) filter (where solved) as solved
                from puzzle_attempts
                where user_id = ? and attempted_at >= ? and attempted_at < ?""",
                (rs, i) -> new int[] {rs.getInt("attempted"), rs.getInt("solved")}, userId, r.from(), r.to());
        Integer rating = jdbc.query("""
                select rating_after from puzzle_attempts where user_id = ? and rated and attempted_at >= ? and attempted_at < ?
                order by attempted_at desc, id desc limit 1""",
                (rs, i) -> (int) Math.round(rs.getDouble("rating_after")), userId, r.from(), r.to())
                .stream().findFirst().orElse(null);
        YearReviewDtos.RushBest rush = jdbc.query("""
                select mode, score from puzzle_rush_runs where user_id = ? and finished_at >= ? and finished_at < ?
                order by score desc, finished_at limit 1""",
                (rs, i) -> new YearReviewDtos.RushBest(rs.getString("mode"), rs.getInt("score")), userId, r.from(), r.to())
                .stream().findFirst().orElse(null);
        if (counts[0] == 0 && rush == null) {
            return null;
        }
        return new YearReviewDtos.Puzzles(counts[0], counts[1], rating, rush);
    }

    private record Range(java.sql.Timestamp from, java.sql.Timestamp to) {
    }

    private Range range(int year) {
        return new Range(java.sql.Timestamp.from(Year.of(year).atDay(1).atStartOfDay(zone).toInstant()),
                java.sql.Timestamp.from(Year.of(year + 1).atDay(1).atStartOfDay(zone).toInstant()));
    }

    /** The year's games with ratings, odds, kudos and comments, plus the awards decided in it. */
    private Data load(int year) {
        Range range = range(year);
        Instant from = range.from().toInstant();
        Instant to = range.to().toInstant();
        List<Game> played = games.findConfirmedPlayedBetween(from, to);
        List<Long> ids = played.stream().map(Game::getId).toList();
        Map<Long, Map<Long, RatingHistory>> byGame = new HashMap<>();
        if (!ids.isEmpty()) {
            for (RatingHistory h : history.findByGameIdIn(ids)) {
                byGame.computeIfAbsent(h.getGameId(), k -> new HashMap<>()).put(h.getUserId(), h);
            }
        }
        Map<Long, Integer> kudosByGame = kudos.counts(ids);
        Map<Long, Integer> commentsByGame = new HashMap<>();
        if (!ids.isEmpty()) {
            for (Object[] row : comments.countByGames(ids)) {
                commentsByGame.put(((Number) row[0]).longValue(), ((Number) row[1]).intValue());
            }
        }
        List<GameRow> rows = new ArrayList<>(played.size());
        Map<Long, Game> gameById = new HashMap<>();
        for (Game g : played) {
            gameById.put(g.getId(), g);
            long w = g.getWhite().getId();
            long b = g.getBlack().getId();
            RatingHistory hw = byGame.getOrDefault(g.getId(), Map.of()).get(w);
            RatingHistory hb = byGame.getOrDefault(g.getId(), Map.of()).get(b);
            double wb = hw == null ? g.getWhite().getRating() : hw.getRatingBefore();
            double wa = hw == null ? wb : hw.getRatingAfter();
            double bb = hb == null ? g.getBlack().getRating() : hb.getRatingBefore();
            double ba = hb == null ? bb : hb.getRatingAfter();
            double expected = hw == null || hb == null ? 0.5 : Glicko2.expectedScore(
                    new Glicko2.Rating(hw.getRatingBefore(), hw.getRdBefore(), Glicko2.DEFAULT_VOLATILITY),
                    new Glicko2.Rating(hb.getRatingBefore(), hb.getRdBefore(), Glicko2.DEFAULT_VOLATILITY));
            rows.add(new GameRow(g.getId(), g.getPlayedAt(), g.getPlayedAt().atZone(zone).toLocalDate(), w, b,
                    g.getResult().whiteScore(), g.getOpening(), wb, wa, bb, ba, expected,
                    kudosByGame.getOrDefault(g.getId(), 0), commentsByGame.getOrDefault(g.getId(), 0),
                    MoveText.plies(g.getMoves()), g.getMode() == no.trafonsjakk.game.GameMode.ONLINE));
        }
        List<YearReviewCalculator.AccuracyRow> analysed = analyses.playedBetween(from, to).stream()
                .map(a -> new YearReviewCalculator.AccuracyRow(a.gameId(), a.playedAt(), a.whiteId(), a.blackId(),
                        no.trafonsjakk.game.GameResult.valueOf(a.result()).whiteScore(), a.plies(), a.whiteAccuracy(),
                        a.blackAccuracy()))
                .toList();
        List<AwardRow> yearAwards = awards.won(null).stream()
                .filter(a -> a.month().getYear() == year)
                .map(a -> new AwardRow(a.month(), AwardKind.valueOf(a.kind().name()), a.userId()))
                .toList();
        return new Data(rows, gameById, yearAwards, analysed, range);
    }

    private record Data(List<GameRow> rows, Map<Long, Game> games, List<AwardRow> awards,
                        List<YearReviewCalculator.AccuracyRow> analysed, Range range) {
        int playerCount() {
            Set<Long> ids = new HashSet<>();
            rows.forEach(r -> {
                ids.add(r.whiteId());
                ids.add(r.blackId());
            });
            return ids.size();
        }
    }

    private void check(int year) {
        if (year < EARLIEST || year > Year.now(zone).getValue()) {
            throw ApiException.badRequest("year.bad_year", "Year must be from 2000 up to this year");
        }
    }

    private boolean complete(int year) {
        return YearMonth.now(zone).getYear() > year;
    }

    private Map<Long, User> people(YearReviewCalculator.PlayerYear p, Set<Long> ids) {
        if (p.biggestUpset() != null) {
            ids.add(p.biggestUpset().winnerId());
            ids.add(p.biggestUpset().loserId());
        }
        if (p.rival() != null) {
            ids.add(p.rival().opponentId());
        }
        if (p.longestWinStreak() != null) {
            ids.add(p.longestWinStreak().userId());
        }
        return usersById(ids);
    }

    private Map<Long, User> usersById(Collection<Long> ids) {
        if (ids.isEmpty()) {
            return Map.of();
        }
        return users.findAllById(ids).stream().collect(Collectors.toMap(User::getId, Function.identity()));
    }

    private static YearReviewDtos.Upset upset(YearReviewCalculator.Upset u, Function<Long, PlayerRef> ref, Data d) {
        if (u == null) {
            return null;
        }
        String[] end = finalPosition(d.games().get(u.gameId()).getMoves());
        return new YearReviewDtos.Upset(u.gameId(), u.playedAt(), ref.apply(u.winnerId()),
                ref.apply(u.loserId()), u.expected(), round(u.winnerBefore()), round(u.loserBefore()), u.winnerWhite(),
                end == null ? null : end[0], end == null ? null : end[1]);
    }

    /** The FEN after the game's moves and the last move ("h5f7"), or null if there are none or one doesn't play. */
    static String[] finalPosition(String moves) {
        List<String> tokens = MoveText.tokens(moves);
        if (tokens.isEmpty()) {
            return null;
        }
        Position p = Position.start();
        String last = null;
        for (String t : tokens) {
            java.util.Optional<Move> m = p.parseSanLoosely(t);
            if (m.isEmpty()) {
                return null;
            }
            last = m.get().uci();
            p = p.play(m.get());
        }
        return new String[] {p.fen(), last};
    }

    private static YearReviewDtos.Streak streak(YearReviewCalculator.Streak s, Function<Long, PlayerRef> ref) {
        return s == null ? null : new YearReviewDtos.Streak(ref.apply(s.userId()), s.length(), s.from(), s.to());
    }

    private static YearReviewDtos.Weekday weekday(YearReviewCalculator.Weekday w) {
        return w == null ? null : new YearReviewDtos.Weekday(w.day(), w.games());
    }

    private static BuzzGame buzz(YearReviewCalculator.KudosGame k, Data d) {
        if (k == null) {
            return null;
        }
        Game g = d.games().get(k.gameId());
        return new BuzzGame(new GameRef(g.getId(), PlayerRef.of(g.getWhite()), PlayerRef.of(g.getBlack()), g.getResult(),
                g.getPlayedAt()), k.kudos(), k.comments());
    }

    private static int round(double v) {
        return (int) Math.round(v);
    }
}
