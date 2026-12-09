package no.trafonsjakk.online;

import jakarta.validation.Valid;
import java.time.Duration;
import java.util.List;
import no.trafonsjakk.common.CurrentUser;
import no.trafonsjakk.online.OnlineDtos.ChallengeDto;
import no.trafonsjakk.online.OnlineDtos.ChallengeRequest;
import no.trafonsjakk.online.OnlineDtos.ChatRequest;
import no.trafonsjakk.online.OnlineDtos.Lobby;
import no.trafonsjakk.online.OnlineDtos.LockedPositions;
import no.trafonsjakk.online.OnlineDtos.MoveRequest;
import no.trafonsjakk.online.OnlineDtos.OnlineGameDto;
import no.trafonsjakk.online.OnlineDtos.Watch;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/online")
public class OnlineGameController {

    /** The website asks again every 15 seconds while an engine view is open; a browser may reuse an answer this long. */
    private static final CacheControl LOCKED_CACHE = CacheControl.maxAge(Duration.ofSeconds(10)).cachePrivate();

    private final OnlineGameService online;
    private final FairPlay fairPlay;

    public OnlineGameController(OnlineGameService online, FairPlay fairPlay) {
        this.online = online;
        this.fairPlay = fairPlay;
    }

    @GetMapping
    Lobby lobby(@AuthenticationPrincipal Jwt jwt) {
        return online.lobby(CurrentUser.of(jwt));
    }

    /** The games being played, for the "Watch" page. {@code since}: the version the page has; 204 if still current. */
    @GetMapping("/watch")
    ResponseEntity<Watch> watch(@RequestParam(required = false) String since, @AuthenticationPrincipal Jwt jwt) {
        return online.watch(CurrentUser.of(jwt), since).map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.noContent().build());
    }

    /**
     * The positions the engine is off for (see {@link FairPlay}), as opaque keys, with a version that's also
     * the ETag: 304 when the browser already has it.
     */
    @GetMapping("/locked-positions")
    ResponseEntity<LockedPositions> lockedPositions(@RequestHeader(value = "If-None-Match", required = false) String ifNoneMatch) {
        FairPlay.Locked locked = fairPlay.locked();
        String etag = "\"" + locked.version() + "\"";
        if (ifNoneMatch != null && List.of(ifNoneMatch.split("\\s*,\\s*")).contains(etag)) {
            return ResponseEntity.status(HttpStatus.NOT_MODIFIED).eTag(etag).cacheControl(LOCKED_CACHE).build();
        }
        return ResponseEntity.ok().eTag(etag).cacheControl(LOCKED_CACHE)
                .body(new LockedPositions(locked.version(), List.copyOf(locked.keys())));
    }

    // ---- challenges ---------------------------------------------------------------------------------------

    @PostMapping("/challenges")
    @ResponseStatus(HttpStatus.CREATED)
    ChallengeDto challenge(@Valid @RequestBody ChallengeRequest req, @AuthenticationPrincipal Jwt jwt) {
        return online.challenge(req, CurrentUser.of(jwt));
    }

    @PostMapping("/challenges/{id}/accept")
    @ResponseStatus(HttpStatus.CREATED)
    OnlineGameDto accept(@PathVariable long id, @AuthenticationPrincipal Jwt jwt) {
        return online.accept(id, CurrentUser.of(jwt));
    }

    @PostMapping("/challenges/{id}/decline")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void decline(@PathVariable long id, @AuthenticationPrincipal Jwt jwt) {
        online.decline(id, CurrentUser.of(jwt));
    }

    @PostMapping("/challenges/{id}/cancel")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void cancel(@PathVariable long id, @AuthenticationPrincipal Jwt jwt) {
        online.cancel(id, CurrentUser.of(jwt));
    }

    // ---- games --------------------------------------------------------------------------------------------

    /** {@code since}: the version the page has; 204 if that's still the latest (see the service). */
    @GetMapping("/games/{id}")
    ResponseEntity<OnlineGameDto> get(@PathVariable long id, @RequestParam(required = false) Long since,
                                      @AuthenticationPrincipal Jwt jwt) {
        return online.get(id, CurrentUser.of(jwt), since).map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.noContent().build());
    }

    @PostMapping("/games/{id}/moves")
    OnlineGameDto move(@PathVariable long id, @Valid @RequestBody MoveRequest req, @AuthenticationPrincipal Jwt jwt) {
        return online.move(id, req, CurrentUser.of(jwt));
    }

    @PostMapping("/games/{id}/resign")
    OnlineGameDto resign(@PathVariable long id, @AuthenticationPrincipal Jwt jwt) {
        return online.resign(id, CurrentUser.of(jwt));
    }

    @PostMapping("/games/{id}/abort")
    OnlineGameDto abort(@PathVariable long id, @AuthenticationPrincipal Jwt jwt) {
        return online.abort(id, CurrentUser.of(jwt));
    }

    @PostMapping("/games/{id}/offer-draw")
    OnlineGameDto offerDraw(@PathVariable long id, @AuthenticationPrincipal Jwt jwt) {
        return online.offerDraw(id, CurrentUser.of(jwt));
    }

    @PostMapping("/games/{id}/accept-draw")
    OnlineGameDto acceptDraw(@PathVariable long id, @AuthenticationPrincipal Jwt jwt) {
        return online.acceptDraw(id, CurrentUser.of(jwt));
    }

    @PostMapping("/games/{id}/decline-draw")
    OnlineGameDto declineDraw(@PathVariable long id, @AuthenticationPrincipal Jwt jwt) {
        return online.declineDraw(id, CurrentUser.of(jwt));
    }

    @PostMapping("/games/{id}/chat")
    OnlineGameDto chat(@PathVariable long id, @Valid @RequestBody ChatRequest req, @AuthenticationPrincipal Jwt jwt) {
        return online.say(id, req.text(), CurrentUser.of(jwt));
    }

    @PostMapping("/games/{id}/rematch")
    @ResponseStatus(HttpStatus.CREATED)
    ChallengeDto rematch(@PathVariable long id, @AuthenticationPrincipal Jwt jwt) {
        return online.rematch(id, CurrentUser.of(jwt));
    }
}
