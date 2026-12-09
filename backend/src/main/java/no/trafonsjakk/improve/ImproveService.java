package no.trafonsjakk.improve;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import no.trafonsjakk.analysis.AnalysisService;
import no.trafonsjakk.analysis.AnalysisService.EvalDto;
import no.trafonsjakk.analysis.AnalysisService.ScoreDto;
import no.trafonsjakk.analysis.GameAccuracy.Score;
import no.trafonsjakk.chess.Color;
import no.trafonsjakk.chess.Position;
import no.trafonsjakk.common.ApiException;
import no.trafonsjakk.common.CurrentUser;
import no.trafonsjakk.improve.ImproveRepository.GameRow;
import no.trafonsjakk.improve.ImproveRepository.Tries;
import no.trafonsjakk.improve.ImproveRepository.TryKey;
import no.trafonsjakk.improve.MistakeFinder.Eval;
import no.trafonsjakk.improve.MistakeFinder.Found;
import no.trafonsjakk.improve.MistakeFinder.Judgement;
import no.trafonsjakk.online.FairPlay;
import no.trafonsjakk.user.PlayerRef;
import no.trafonsjakk.user.User;
import no.trafonsjakk.user.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * "Improve your game": the mistakes and blunders a player made in their own confirmed, analysed games, as
 * positions to find the engine's move in. Worked out from the saved analyses on every request (they change when
 * the moves do); only the tries are stored. A mistake made in, or into, a position an online game being played
 * is in is left out while that game goes on (see {@link FairPlay}): it would show the engine's verdict on it.
 */
@Service
public class ImproveService {

    static final int MAX_MISTAKES = 200;
    static final int MAX_UNANALYSED = 20;
    /** Games whose mistakes are kept in memory: more than the club will ever have analysed. */
    static final int CACHED_GAMES = 5000;
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final TypeReference<List<EvalDto>> EVALS = new TypeReference<>() {
    };

    public record MoveDto(String uci, String san) {
    }

    public record MistakeDto(long gameId, int ply, String fen, String lastMove, Color colour, Judgement judgement,
                             MoveDto played, MoveDto best, double winBefore, double winAfter, PlayerRef opponent,
                             Instant playedAt, int attempts, boolean solved) {
    }

    public record UnanalysedDto(long gameId, Instant playedAt, PlayerRef opponent, Color colour) {
    }

    public record OverviewDto(List<MistakeDto> mistakes, int analysedGames, List<UnanalysedDto> unanalysed) {
    }

    public record AttemptRequest(Boolean solved) {
    }

    private static final Comparator<MistakeDto> ORDER = Comparator.comparing(MistakeDto::solved)
            .thenComparing(MistakeDto::playedAt, Comparator.reverseOrder())
            .thenComparing(MistakeDto::gameId, Comparator.reverseOrder())
            .thenComparingInt(MistakeDto::ply);

    private final ImproveRepository improve;
    private final UserRepository users;
    private final FairPlay fairPlay;

    /**
     * A game's mistakes (both sides) for one analysis of one move text. Replaying every analysed game on each
     * visit is the expensive part of the overview, and a saved analysis never changes; the evals' hash tells
     * a re-analysis (after an admin removed the old one) apart.
     */
    private record FoundKey(long gameId, String movesHash, int evalsHash) {
    }

    private final Map<FoundKey, List<Found>> found = Collections.synchronizedMap(new LinkedHashMap<>(256, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<FoundKey, List<Found>> eldest) {
            return size() > CACHED_GAMES;
        }
    });

    public ImproveService(ImproveRepository improve, UserRepository users, FairPlay fairPlay) {
        this.improve = improve;
        this.users = users;
        this.fairPlay = fairPlay;
    }

    @Transactional(readOnly = true)
    public OverviewDto overview(CurrentUser me) {
        List<GameRow> analysed = new ArrayList<>();
        List<GameRow> unanalysed = new ArrayList<>();
        for (GameRow g : improve.games(me.id())) {
            if (isCurrent(g)) {
                analysed.add(g);
            } else if (unanalysed.size() < MAX_UNANALYSED && MistakeFinder.replays(g.moves())) {
                // Only games the browser can actually analyse; one with a broken move text would stay listed
                unanalysed.add(g);
            }
        }
        Set<Long> opponentIds = new HashSet<>();
        analysed.forEach(g -> opponentIds.add(opponentId(g, me.id())));
        unanalysed.forEach(g -> opponentIds.add(opponentId(g, me.id())));
        Map<Long, User> people = new HashMap<>();
        users.findAllById(opponentIds).forEach(u -> people.put(u.getId(), u));
        Map<TryKey, Tries> tries = improve.tries(me.id());

        List<MistakeDto> mistakes = new ArrayList<>();
        for (GameRow g : analysed) {
            String hash = AnalysisService.hash(g.moves());
            PlayerRef opponent = PlayerRef.of(people.get(opponentId(g, me.id())), g.mode());
            for (Found f : mine(g, me.id())) {
                mistakes.add(toDto(g, f, opponent, tries.getOrDefault(new TryKey(g.gameId(), f.ply(), hash), Tries.NONE)));
            }
        }
        mistakes.sort(ORDER);
        List<UnanalysedDto> waiting = unanalysed.stream()
                .map(g -> new UnanalysedDto(g.gameId(), g.playedAt(), PlayerRef.of(people.get(opponentId(g, me.id())), g.mode()),
                        colour(g, me.id())))
                .toList();
        return new OverviewDto(List.copyOf(mistakes.subList(0, Math.min(MAX_MISTAKES, mistakes.size()))), analysed.size(),
                waiting);
    }

    /** Records a try at one of the caller's own mistakes: {@code solved} when they found the engine's move. */
    @Transactional
    public MistakeDto attempt(long gameId, int ply, AttemptRequest req, CurrentUser me) {
        if (req == null || req.solved() == null) {
            throw ApiException.badRequest("improve.invalid", "solved must be true or false");
        }
        GameRow g = improve.game(me.id(), gameId).filter(ImproveService::isCurrent).orElseThrow(ImproveService::notFound);
        Found f = mine(g, me.id()).stream().filter(m -> m.ply() == ply).findFirst().orElseThrow(ImproveService::notFound);
        TryKey key = new TryKey(gameId, ply, AnalysisService.hash(g.moves()));
        improve.insert(me.id(), key, req.solved(), Instant.now());
        User opponent = users.findById(opponentId(g, me.id())).orElse(null);
        return toDto(g, f, PlayerRef.of(opponent, g.mode()), improve.tries(me.id(), key));
    }

    /** Whether the game's saved analysis belongs to its current moves. */
    private static boolean isCurrent(GameRow g) {
        return g.analysisHash() != null && g.analysisHash().equals(AnalysisService.hash(g.moves()));
    }

    private List<Found> mine(GameRow g, long userId) {
        Color side = colour(g, userId);
        return found.computeIfAbsent(new FoundKey(g.gameId(), g.analysisHash(), g.evals().hashCode()), k -> {
            List<Eval> evals = JSON.readValue(g.evals(), EVALS).stream().map(e -> new Eval(score(e.score()), e.best())).toList();
            return MistakeFinder.find(g.moves(), evals);
        }).stream().filter(f -> f.side() == side && !inPlay(f)).toList();
    }

    /** The position before the mistake or the one it led to is locked by a game being played. */
    private boolean inPlay(Found f) {
        if (fairPlay.isLocked(f.fen())) {
            return true;
        }
        Position before = Position.fromFen(f.fen());
        return before.parseUci(f.playedUci()).map(m -> fairPlay.isLocked(before.play(m).fen())).orElse(false);
    }


    private static Score score(ScoreDto s) {
        return s.cp() != null ? Score.cp(s.cp()) : Score.mate(s.mate(), s.by().charAt(0));
    }

    private static MistakeDto toDto(GameRow g, Found f, PlayerRef opponent, Tries tries) {
        return new MistakeDto(g.gameId(), f.ply(), f.fen(), f.lastMove(), f.side(), f.judgement(),
                new MoveDto(f.playedUci(), f.playedSan()), new MoveDto(f.bestUci(), f.bestSan()), f.winBefore(), f.winAfter(),
                opponent, g.playedAt(), tries.attempts(), tries.solved());
    }

    private static Color colour(GameRow g, long userId) {
        return g.whiteId() == userId ? Color.WHITE : Color.BLACK;
    }

    private static long opponentId(GameRow g, long userId) {
        return g.whiteId() == userId ? g.blackId() : g.whiteId();
    }

    private static ApiException notFound() {
        return ApiException.notFound("improve.not_found", "That isn't one of your mistakes");
    }
}
