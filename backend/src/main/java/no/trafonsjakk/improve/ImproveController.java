package no.trafonsjakk.improve;

import no.trafonsjakk.common.CurrentUser;
import no.trafonsjakk.improve.ImproveService.AttemptRequest;
import no.trafonsjakk.improve.ImproveService.MistakeDto;
import no.trafonsjakk.improve.ImproveService.OverviewDto;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** "Improve your game": the caller's own mistakes as exercises. */
@RestController
public class ImproveController {

    private final ImproveService improve;

    public ImproveController(ImproveService improve) {
        this.improve = improve;
    }

    @GetMapping("/api/improve")
    OverviewDto overview(@AuthenticationPrincipal Jwt jwt) {
        return improve.overview(CurrentUser.of(jwt));
    }

    @PostMapping("/api/improve/{gameId}/{ply}/attempt")
    MistakeDto attempt(@PathVariable long gameId, @PathVariable int ply, @RequestBody AttemptRequest req,
                       @AuthenticationPrincipal Jwt jwt) {
        return improve.attempt(gameId, ply, req, CurrentUser.of(jwt));
    }
}
