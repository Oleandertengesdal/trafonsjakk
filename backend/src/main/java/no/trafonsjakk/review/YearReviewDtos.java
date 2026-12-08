package no.trafonsjakk.review;

import java.time.Instant;
import java.util.List;
import no.trafonsjakk.award.AwardRepository;
import no.trafonsjakk.game.GameResult;
import no.trafonsjakk.user.PlayerRef;

/** "Årets sjakk" payloads. Ratings are rounded to whole numbers; {@code expected} is 0–1. */
public final class YearReviewDtos {

    private YearReviewDtos() {
    }

    public record GameRef(long id, PlayerRef white, PlayerRef black, GameResult result, Instant playedAt) {
    }

    public record MonthRating(String month, int rating) {
    }

    public record BestMonth(String month, int games, int wins, int draws, int losses, double overExpected, int ratingChange) {
    }

    /**
     * {@code fen}: the final position, and {@code lastMove} the move that led to it ("h5f7"), when the game's moves
     * were recorded and play out; null otherwise.
     */
    public record Upset(long gameId, Instant playedAt, PlayerRef winner, PlayerRef loser, double expected,
                        int winnerRating, int loserRating, boolean winnerWhite, String fen, String lastMove) {
    }

    /** {@code score}: the player's (1, 0.5 or 0). {@code accuracy}: 0–100. */
    public record AccuracyGame(long gameId, Instant playedAt, PlayerRef opponent, double accuracy, double score) {
    }

    /** Analysed games: how many, the average accuracy and the most accurate (null if all were very short). */
    public record Accuracy(int games, double average, AccuracyGame best) {
    }

    public record RushBest(String mode, int score) {
    }

    /** Puzzles tried in the year; {@code rating} after the last rated one, {@code rushBest} the year's best run. */
    public record Puzzles(int attempted, int solved, Integer rating, RushBest rushBest) {
    }

    public record BestAccuracy(long gameId, Instant playedAt, PlayerRef player, PlayerRef opponent, double accuracy) {
    }

    public record Rival(PlayerRef opponent, int games, int wins, int draws, int losses) {
    }

    public record Streak(PlayerRef player, int length, Instant from, Instant to) {
    }

    public record Opening(String name, int games, double scorePct) {
    }

    /** {@code day}: 1 = Monday … 7 = Sunday. */
    public record Weekday(int day, int games) {
    }

    public record BuzzGame(GameRef game, int kudos, int comments) {
    }

    public record YearAward(String month, AwardRepository.Kind kind) {
    }

    /**
     * Everything but {@code year}, {@code complete}, {@code player}, {@code games}, {@code players} and {@code puzzles}
     * is empty when games is 0. {@code averageGameLength}: moves per game with the moves recorded.
     */
    public record PlayerYear(int year, boolean complete, PlayerRef player, int games, int wins, int draws, int losses,
                             double points, Integer ratingStart, Integer ratingEnd, Integer ratingPeak,
                             List<MonthRating> ratingByMonth, BestMonth bestMonth, Upset biggestUpset, Rival rival,
                             Streak longestWinStreak, Opening favoriteOpening, Weekday busiestWeekday, int monthsActive,
                             BuzzGame mostKudos, int gamesWithMoves, Integer rankByGames, int players,
                             List<YearAward> awards, int onlineGames, int underdogWins, int quickWins, int bounceBacks,
                             int movesPlayed, Double averageGameLength, Accuracy accuracy, Puzzles puzzles) {
    }

    public record MonthCount(String month, int games) {
    }

    public record AwardLeader(PlayerRef player, int playerOfMonth, int mostActive) {
    }

    public record PlayerCount(PlayerRef player, int games) {
    }

    public record Climber(PlayerRef player, int change, int start, int end) {
    }

    public record Rivalry(PlayerRef a, PlayerRef b, int games, int aWins, int draws, int bWins) {
    }

    public record GroupYear(int year, boolean complete, int games, int players, int whiteWins, int draws, int blackWins,
                            int gamesWithMoves, int kudos, int comments, MonthCount busiestMonth, Weekday busiestWeekday,
                            BuzzGame gameOfTheYear, Upset giantKiller, List<AwardLeader> awardLeaders,
                            List<PlayerCount> mostGames, List<Climber> climbers, Streak longestWinStreak, Rivalry topRivalry,
                            int onlineGames, int plies, Opening topOpening, BestAccuracy bestAccuracy, int puzzlesSolved,
                            PlayerCount topSolver) {
    }
}
