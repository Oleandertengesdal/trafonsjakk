package no.trafonsjakk.puzzle;

import jakarta.validation.Valid;
import java.util.List;
import no.trafonsjakk.common.CurrentUser;
import no.trafonsjakk.puzzle.PuzzleDtos.AttemptRequest;
import no.trafonsjakk.puzzle.PuzzleDtos.AttemptResult;
import no.trafonsjakk.puzzle.PuzzleDtos.DailyPuzzle;
import no.trafonsjakk.puzzle.PuzzleDtos.PuzzleDto;
import no.trafonsjakk.puzzle.PuzzleDtos.PuzzleLeaderboard;
import no.trafonsjakk.puzzle.PuzzleDtos.PuzzleStats;
import no.trafonsjakk.puzzle.PuzzleDtos.PuzzleTheme;
import no.trafonsjakk.puzzle.PuzzleDtos.RushFinishRequest;
import no.trafonsjakk.puzzle.PuzzleDtos.RushRequest;
import no.trafonsjakk.puzzle.PuzzleDtos.RushResult;
import no.trafonsjakk.puzzle.PuzzleDtos.RushRunDto;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/puzzles")
public class PuzzleController {

    private final PuzzleService puzzles;
    private final PuzzleStatsService stats;
    private final RushService rush;
    private final PuzzleCatalog catalog;

    public PuzzleController(PuzzleService puzzles, PuzzleStatsService stats, RushService rush, PuzzleCatalog catalog) {
        this.puzzles = puzzles;
        this.stats = stats;
        this.rush = rush;
        this.catalog = catalog;
    }

    @GetMapping("/next")
    PuzzleDto next(@RequestParam(required = false) String theme, @AuthenticationPrincipal Jwt jwt) {
        return puzzles.next(CurrentUser.of(jwt), theme);
    }

    @PostMapping("/{id}/attempt")
    AttemptResult attempt(@PathVariable String id, @Valid @RequestBody AttemptRequest req, @AuthenticationPrincipal Jwt jwt) {
        return puzzles.attempt(CurrentUser.of(jwt), id, req);
    }

    @GetMapping("/me")
    PuzzleStats me(@AuthenticationPrincipal Jwt jwt) {
        return stats.me(CurrentUser.of(jwt));
    }

    @GetMapping("/themes")
    List<PuzzleTheme> themes() {
        return catalog.themes();
    }

    @GetMapping("/daily")
    DailyPuzzle daily(@AuthenticationPrincipal Jwt jwt) {
        return puzzles.daily(CurrentUser.of(jwt));
    }

    @GetMapping("/leaderboard")
    PuzzleLeaderboard leaderboard() {
        return stats.leaderboard();
    }

    // ---- Puzzle Rush --------------------------------------------------------------------------------------

    @PostMapping("/rush")
    RushRunDto startRush(@Valid @RequestBody RushRequest req, @AuthenticationPrincipal Jwt jwt) {
        return rush.start(CurrentUser.of(jwt), req.mode());
    }

    @PostMapping("/rush/{id}/finish")
    RushResult finishRush(@PathVariable long id, @Valid @RequestBody RushFinishRequest req, @AuthenticationPrincipal Jwt jwt) {
        return rush.finish(CurrentUser.of(jwt), id, req);
    }
}
