# Trafonsjakk — Architecture

This document is the technical plan for Trafonsjakk: the database, the backend, the frontend and how they fit together. It was written before the code and is kept in sync with it.

- Product decisions and the build roadmap: [ROADMAP.md](ROADMAP.md)
- Security model: [SECURITY.md](SECURITY.md)
- REST API reference: [API.md](API.md)
- Running locally: [DEVELOPMENT.md](DEVELOPMENT.md)
- Hosting: [DEPLOYMENT.md](DEPLOYMENT.md)

---

## 1. System overview

```mermaid
flowchart LR
    subgraph Browser
        SPA[React SPA<br/>Vite + Tailwind]
    end
    subgraph Vercel
        Static[Static assets]
        Rewrite["/api/* rewrite (proxy)"]
    end
    subgraph Render
        API[Spring Boot API<br/>Java 21, Docker]
    end
    subgraph Neon
        DB[(PostgreSQL)]
    end
    subgraph Google
        Chat[Google Chat space<br/>optional]
    end
    SPA -- "HTML/JS/CSS" --> Static
    SPA -- "fetch /api/... (same origin, cookies)" --> Rewrite
    Rewrite -- HTTPS --> API
    API -- "JDBC/TLS" --> DB
    API -. "webhook (HTTPS)" .-> Chat
```

**Key choice: one origin.** In production the browser only ever talks to the Vercel domain. Vercel serves the SPA and *proxies* `/api/*` to the Spring Boot service. Because API calls are same-origin:

- auth cookies are first-party (`SameSite=Lax/Strict` works and Safari/Firefox third-party-cookie blocking doesn't apply),
- no CORS configuration is needed at all (the API rejects cross-origin browser calls by default),
- CSRF protection uses the standard double-submit cookie pattern, enforced for logged-in users too (see [SECURITY.md](SECURITY.md)).

In local development the Vite dev server does the same proxying, so dev and prod behave identically.

---

## 2. Database schema

PostgreSQL 16. The schema is owned by **Flyway** migrations in `backend/src/main/resources/db/migration`; Hibernate runs with `ddl-auto=validate` and never changes the schema.

### 2.1 ER diagram

```mermaid
erDiagram
    USERS ||--o{ GAMES : "plays white"
    USERS ||--o{ GAMES : "plays black"
    USERS ||--o{ GAMES : reports
    USERS ||--o{ RATING_HISTORY : has
    GAMES ||--|{ RATING_HISTORY : produces
    USERS ||--o{ INVITE_CODES : creates
    USERS ||--o{ REFRESH_TOKENS : owns
    USERS ||--o{ TOURNAMENTS : creates
    TOURNAMENTS ||--|{ TOURNAMENT_PARTICIPANTS : has
    USERS ||--o{ TOURNAMENT_PARTICIPANTS : joins
    TOURNAMENTS ||--|{ TOURNAMENT_MATCHES : contains
    TOURNAMENT_MATCHES ||--o{ GAMES : "decided by"
    INVITE_CODES ||--o{ INVITE_REDEMPTIONS : "used by"
    USERS ||--o| INVITE_REDEMPTIONS : "joined with"
    USERS ||--o{ PASSWORD_RESET_TOKENS : has
    GAMES ||--o{ GAME_COMMENTS : has
    GAME_COMMENTS ||--o{ GAME_COMMENTS : "replies"
    GAME_COMMENTS ||--o{ COMMENT_LIKES : has
    GAMES ||--o{ GAME_KUDOS : has
    USERS ||--o{ MONTHLY_AWARDS : wins
    GAMES ||--o| GAME_ANALYSES : "analysed in"
    USERS ||--o{ PUSH_SUBSCRIPTIONS : "gets notifications on"
    USERS ||--o{ LIVE_GAMES : plays
    LIVE_GAMES |o--o| GAMES : "becomes"
    USERS ||--o{ ONLINE_CHALLENGES : "challenges"
    ONLINE_CHALLENGES |o--o| ONLINE_GAMES : "starts"
    USERS ||--o{ ONLINE_GAMES : plays
    ONLINE_GAMES |o--o| GAMES : "becomes (rated)"
    ONLINE_GAMES ||--o{ ONLINE_CHAT_MESSAGES : has
    USERS ||--o{ ONLINE_CHAT_MESSAGES : writes
    USERS ||--o| PUZZLE_RATINGS : has
    USERS ||--o{ PUZZLE_ATTEMPTS : tries
    PUZZLES ||--o{ PUZZLE_ATTEMPTS : "tried in"
    USERS ||--o{ PUZZLE_RUSH_RUNS : plays
    USERS ||--o{ IMPROVE_ATTEMPTS : tries
    GAMES ||--o{ IMPROVE_ATTEMPTS : "mistakes from"

    USERS {
        bigint id PK
        varchar username "unique, case-insensitive"
        varchar real_name
        varchar password_hash "BCrypt"
        varchar role "USER | ADMIN"
        boolean enabled
        float rating "Glicko-2 r (cache)"
        float rating_deviation "Glicko-2 RD (cache)"
        float volatility "Glicko-2 sigma (cache)"
        int rated_games
        float peak_rating
        timestamptz last_game_at
        float online_rating "online pool (cache), also _deviation, _volatility, _rated_games, _peak_rating, _last_game_at"
        timestamptz deleted_at "set when the person deleted their account"
    }
    GAMES {
        bigint id PK
        bigint white_id FK
        bigint black_id FK
        varchar result "WHITE_WIN | BLACK_WIN | DRAW"
        varchar status "PENDING | CONFIRMED | DISPUTED | VOIDED"
        timestamptz played_at
        bigint reported_by FK
        bigint confirmed_by FK "null = auto-confirmed"
        varchar opening
        varchar eco
        text notes
        text moves "PGN / SAN"
        bigint tournament_match_id FK "nullable"
        varchar mode "OTB | ONLINE"
        varchar time_control "online: 10+5, 3d"
    }
    RATING_HISTORY {
        bigint id PK
        bigint game_id FK
        bigint user_id FK
        float rating_before
        float rating_after
        float rd_before
        float rd_after
        float volatility_after
        timestamptz played_at
        varchar pool "OTB | ONLINE"
    }
    INVITE_CODES {
        bigint id PK
        varchar code_hash "SHA-256, unique"
        bigint created_by FK
        timestamptz expires_at
        int max_uses "1-500"
        int use_count
        timestamptz revoked_at
    }
    INVITE_REDEMPTIONS {
        bigint id PK
        bigint invite_id FK
        bigint user_id FK "unique"
        timestamptz used_at
    }
    PASSWORD_RESET_TOKENS {
        bigint id PK
        bigint user_id FK
        varchar token_hash "SHA-256, unique"
        bigint created_by FK
        timestamptz expires_at
        timestamptz used_at
        timestamptz revoked_at
    }
    GAME_COMMENTS {
        bigint id PK
        bigint game_id FK
        bigint author_id FK
        bigint parent_id FK "thread's first comment"
        bigint reply_to_user_id FK
        varchar body "max 1000"
        timestamptz edited_at
        timestamptz deleted_at "kept for its replies"
    }
    COMMENT_LIKES {
        bigint comment_id PK,FK
        bigint user_id PK,FK
    }
    GAME_KUDOS {
        bigint game_id PK,FK
        bigint user_id PK,FK
    }
    MONTHLY_AWARDS {
        date month PK "first day"
        varchar kind PK "PLAYER_OF_MONTH | MOST_ACTIVE | MOST_ACCURATE"
        bigint user_id FK "null = nobody qualified"
        int games
        float points
        float expected
        float rating_change
        float accuracy "MOST_ACCURATE only"
        timestamptz decided_at
    }
    PUSH_SUBSCRIPTIONS {
        bigint id PK
        bigint user_id FK
        varchar endpoint UK "the browser's push service address"
        varchar p256dh "browser's public key"
        varchar auth "browser's auth secret"
        timestamptz created_at
    }
    GAME_ANALYSES {
        bigint game_id PK,FK
        char moves_hash "SHA-256 of the move text"
        smallint depth
        int plies
        text evals "JSON, one per position"
        float white_accuracy
        float black_accuracy
        bigint analysed_by FK
        timestamptz created_at
    }
    LIVE_GAMES {
        bigint id PK
        bigint white_id FK
        bigint black_id FK
        bigint started_by FK
        varchar status "LIVE | FINISHED | ABANDONED"
        text moves "nullable, saved after every move"
        bigint version "counts saves"
        bigint game_id FK "the logged game, once finished"
        timestamptz started_at
        timestamptz updated_at
    }
    ONLINE_CHALLENGES {
        bigint id PK
        bigint created_by FK
        bigint opponent_id FK "null = open to anyone"
        varchar colour "WHITE | BLACK | RANDOM (the creator's)"
        boolean rated
        varchar kind "LIVE | DAILY"
        int initial_seconds
        int increment_seconds
        int days_per_move
        varchar status "OPEN | ACCEPTED | DECLINED | CANCELLED"
        timestamptz expires_at
    }
    ONLINE_GAMES {
        bigint id PK
        bigint white_id FK
        bigint black_id FK
        boolean rated
        varchar kind "LIVE | DAILY, with the clock settings"
        varchar status "ACTIVE | FINISHED | ABORTED"
        varchar result
        varchar end_reason
        text moves "checked move by move"
        int plies
        bigint white_ms "time left when the turn started"
        bigint black_ms
        timestamptz turn_started_at
        bigint draw_offer_by FK
        bigint game_id FK "the confirmed game, if rated"
        bigint version
    }
    ONLINE_CHAT_MESSAGES {
        bigint id PK
        bigint online_game_id FK
        bigint author_id FK
        varchar body "max 300"
        timestamptz sent_at
    }
    PUZZLES {
        varchar id PK "Lichess puzzle id"
        varchar fen "before the opponent's move"
        text moves "UCI, space-separated"
        int rating "Lichess's, fixed"
        int rating_deviation
        int popularity
        int plays
        text_array themes
        varchar game_url
        text_array opening_tags
    }
    PUZZLE_RATINGS {
        bigint user_id PK,FK
        float rating "Glicko-2"
        float rd
        float volatility
        int attempts "rated"
        int solved
        int streak
        int best_streak
        timestamptz last_attempt_at
        varchar current_puzzle FK "handed out, not played yet"
        timestamptz current_served_at
    }
    PUZZLE_ATTEMPTS {
        bigint id PK
        bigint user_id FK
        varchar puzzle_id FK
        boolean solved
        boolean rated "only the first try at a puzzle"
        int seconds "0-3600"
        float rating_before
        float rating_after
        varchar source "TRAINER | DAILY"
        timestamptz attempted_at
    }
    PUZZLE_RUSH_RUNS {
        bigint id PK
        bigint user_id FK
        varchar mode "THREE_MINUTES | FIVE_MINUTES | SURVIVAL"
        text_array puzzle_ids "in the order served"
        int score "set when handed in"
        timestamptz started_at
        timestamptz finished_at
    }
    IMPROVE_ATTEMPTS {
        bigint id PK
        bigint user_id FK
        bigint game_id FK
        int ply
        char moves_hash "the move text it was tried on"
        boolean solved
        timestamptz attempted_at
    }
    REFRESH_TOKENS {
        bigint id PK
        bigint user_id FK
        varchar token_hash "SHA-256, unique"
        uuid family_id
        timestamptz expires_at
        timestamptz revoked_at
    }
    TOURNAMENTS {
        bigint id PK
        varchar name
        varchar format "ROUND_ROBIN | SINGLE_ELIMINATION | SWISS"
        varchar status "REGISTRATION | IN_PROGRESS | COMPLETED | CANCELLED"
        boolean double_round_robin
        int swiss_rounds "Swiss only"
        bigint created_by FK
        bigint winner_id FK
    }
    TOURNAMENT_PARTICIPANTS {
        bigint tournament_id PK,FK
        bigint user_id PK,FK
        int seed
    }
    TOURNAMENT_MATCHES {
        bigint id PK
        bigint tournament_id FK
        int round_number
        int board_number
        bigint white_id FK "null until known"
        bigint black_id FK "null until known"
        varchar status "WAITING | READY | COMPLETED | BYE"
        varchar result "nullable"
        bigint winner_id FK
    }
```

### 2.2 Design notes

| Decision | Why |
|---|---|
| **Ratings on `users` are a cache.** The source of truth is the ordered list of `CONFIRMED` games. | Results can be confirmed late, disputed, corrected or voided. Recomputing from scratch keeps every rating and graph exactly right, no matter the order things happen in (see §3.4). |
| `rating_history` has one row per player per confirmed game | Powers the rating graph and "rating change" badges without recalculation on read. Rebuilt with the ratings. |
| Case-insensitive unique username via `UNIQUE INDEX ON users (lower(username))` | `Magnus` and `magnus` can't both exist; no `citext` extension needed (Neon/Render friendly). |
| Invite codes and refresh tokens are stored as **SHA-256 hashes** | A database leak doesn't hand out working invites or sessions. |
| `CHECK (white_id <> black_id)`, `CHECK` constraints on all enum columns | The database rejects impossible data even if a bug slips through. |
| Partial unique index: one *open* (`PENDING`/`DISPUTED`) game per tournament match | Prevents two people logging the same tournament game at once. |
| `version` columns on `games`, `tournaments`, `tournament_matches` | Optimistic locking: two simultaneous confirmations can't both win. |
| Likes and kudos have a composite primary key and are inserted with `on conflict do nothing` | One per person, so double taps can't inflate counts. |
| Puzzles are loaded by the app at startup (`PuzzleImporter`), not by a migration; only the table is a migration (V12) | A 19 000-row migration would be slow to review and can never change; the importer adds whatever puzzles are missing, so a bigger bundle just adds the new ones. |
| A partial unique index on `puzzle_attempts (user_id, puzzle_id) WHERE rated` | Only the first try at a puzzle is rated, even with two requests at once. |
| `monthly_awards` rows are written once and never updated | A decided month stays decided, even if an old game is corrected later (see §3.7). |
| Indexes on `(white_id, played_at)`, `(black_id, played_at)`, `(status, created_at)`, `(user_id, played_at)` on history | Profile pages, auto-confirm sweep and rating graphs are all index scans. |

The full DDL is in the Flyway migrations in `backend/src/main/resources/db/migration`:

| Migration | Adds |
|---|---|
| [`V1__init.sql`](../backend/src/main/resources/db/migration/V1__init.sql) | core tables: users, games, rating history, invites, refresh tokens, tournaments |
| `V2__multi_use_invites_resets_comments_kudos` | multi-use invites, password links, comments, kudos |
| `V3__comment_replies_and_likes` | comment replies and likes |
| `V4__monthly_awards` | monthly awards |
| `V5__live_games_and_account_deletion` | live games, `users.deleted_at` |
| `V6__tournament_winner_index` | an index for counting tournament wins |
| `V7__game_analysis` | saved engine analyses, the *most accurate* award |
| `V8__push_subscriptions` | push subscriptions |
| `V9__swiss_tournaments` | the Swiss format, `swiss_rounds` |
| `V10__online_games` | online play: challenges, online games, `games.mode`/`time_control`, `rating_history.pool`, the online rating |
| `V11__online_chat` | chat messages of online games |
| `V12__puzzles` | puzzles, puzzle ratings, puzzle tries, Puzzle Rush runs |
| `V13__improve` | tries at "Improve your game" exercises |
| `V14__online_move_reminders` | `online_games.reminded_ply` for daily-game deadline reminders |
| `V15__online_tournaments` | online tournaments: `tournaments.play_mode`, the clock, `rated`, `auto_advance`, `starts_at`/`auto_start`, `online_round`; `tournament_participants.withdrawn_at`; `tournament_matches.forfeit`; `online_games.tournament_match_id` (one active game per pairing) and `white_present`/`black_present` |

---

## 3. Backend (Spring Boot)

### 3.1 Stack

| Concern | Choice |
|---|---|
| Runtime | Java 21, Spring Boot 4.2 |
| Web | Spring Web MVC (REST, JSON), Bean Validation |
| Persistence | Spring Data JPA (Hibernate 7), Flyway, PostgreSQL driver |
| Security | Spring Security 7, Nimbus JOSE (HS256 signing and validation) via a cookie filter (`CookieJwtAuthenticationFilter`), BCrypt |
| Caching / rate limits | Caffeine (in-memory; single instance) |
| Tests | JUnit 6: unit tests for the algorithm classes, and API tests that run the whole app against PostgreSQL |

### 3.2 Package layout (feature-first)

```
no.trafonsjakk
├── TrafonsjakkApplication
├── config/        SecurityConfig, JwtConfig, AppProperties, SpaCsrfTokenRequestHandler,
│                  CookieJwtAuthenticationFilter, ControlCharacterFilter, ProblemWriter,
│                  RequestSizeLimitFilter, DeploymentSafetyCheck
├── common/        ApiException, GlobalExceptionHandler (RFC 7807), ProblemErrorController, ErrorRef,
│                  CurrentUser, Tokens, ClientAddress, validation/PlainText
├── auth/          AuthController, AuthService, TokenService, AuthCookies,
│                  LoginAttemptService, RefreshToken(+Repository),
│                  InviteCode, InviteRedemption (+Repositories), InviteService, InviteController,
│                  PasswordResetToken(+Repository), PasswordResetService
├── user/          User, Role, PlayerRef, UserRepository, UserService, UserController
│                  (profile and statistics endpoints), AccountService (your data, deleting)
├── live/          LiveGame(+Repository), LiveStatus, LiveGameService, LiveGameController, LiveDtos
├── chess/         Position (rules, legal moves, SAN, FEN), ChessGame (a game and how the board ends it), Move, Color
├── online/        TimeControl, Clock, Ending, EndReason (pure), OnlineChallenge, OnlineGame (+Repositories),
│                  OnlineChat, OnlineGameService, OnlineGameController, OnlineDtos
├── puzzle/        PuzzleImporter, PuzzleCsv, PuzzleCatalog, PuzzleRatings, PuzzleRatingState, DailyPick,
│                  RushLadder, RushMode, PuzzleService, PuzzleStatsService, RushService, PuzzleController, PuzzleDtos
├── improve/       MistakeFinder (pure), ImproveRepository, ImproveService, ImproveController
├── game/          Game, GameMode, GameResult, GameStatus, GameRepository, GameService, GameMapper, GameDtos,
│                  GameController, AutoConfirmService, GameContextService
├── social/        GameComment(+Repository), CommentLikeRepository, KudosRepository,
│                  SocialService, SocialController
├── rating/        Glicko2 (pure math), RatingHistory(+Repository),
│                  RatingService (recompute), LeaderboardService, LeaderboardController
├── award/         MonthlyAwardCalculator (pure), AwardRepository, AwardService, AwardController
├── review/        YearReviewCalculator (pure), YearReviewService, YearReviewController, YearReviewDtos
├── tournament/    Tournament, TournamentMatch, TournamentParticipant, enums,
│                  repositories, TournamentService, TournamentController,
│                  RoundRobinScheduler, KnockoutBracket, SwissPairing, StandingsCalculator, SwissStandings (pure)
├── stats/         PlayerStatsCalculator (pure), StatsService
├── rivalry/       RivalryCalculator (pure), RivalryController
├── openings/      OpeningsController (the explorer's games)
├── notify/        ChatEvents, ChatNotifications (listener), ChatMessages (texts), GoogleChatClient
├── push/          WebPush (encryption + VAPID, JDK only), PushEvents, PushMessages, PushService,
│                  PushNotifications (listener), PushSubscriptionRepository, PushController
├── analysis/      GameAccuracy, MoveText, AnalysisRepository, AnalysisService (saved reviews, profile accuracy,
│                  calibration), AnalysisController
└── admin/         AdminController, ChatAdminController
```

Algorithm classes (`Position`, `ChessGame`, `Clock`, `Ending`, `Glicko2`, `RoundRobinScheduler`, `KnockoutBracket`, `SwissPairing`, `StandingsCalculator`, `SwissStandings`, `PlayerStatsCalculator`, `MonthlyAwardCalculator`, `YearReviewCalculator`, `RivalryCalculator`, `GameAccuracy`, `MistakeFinder`, `RushLadder`, `DailyPick`, `PuzzleRatingState`) are plain Java with no Spring or JPA imports. They're easy to unit test and easy to reason about.

### 3.3 Game lifecycle (opponent confirmation)

```mermaid
stateDiagram-v2
    [*] --> PENDING: a player (or admin) logs the game
    PENDING --> CONFIRMED: opponent confirms
    PENDING --> CONFIRMED: 48 h pass with no response (auto)
    PENDING --> DISPUTED: opponent disputes (with reason)
    PENDING --> VOIDED: reporter withdraws
    DISPUTED --> CONFIRMED: admin resolves (optionally corrects result)
    DISPUTED --> VOIDED: admin voids
    CONFIRMED --> VOIDED: admin voids
    CONFIRMED --> CONFIRMED: admin corrects result
    VOIDED --> [*]
```

- Only the two players (or an admin) may log a game.
- If a player logged it, **the other player** confirms. If an admin logged it on behalf of two others, **either** player may confirm.
- Only `CONFIRMED` games affect ratings, statistics and tournaments.
- **Auto-confirm:** a scheduled job runs every 10 minutes and confirms `PENDING` games older than 48 h. Free hosting sleeps when idle, so the same sweep also runs on startup and before game, leaderboard, profile, tournament and awards reads. That makes it correct even if the scheduler never fired. A result is never auto-confirmed while one of its players has a disabled or deleted account (they can no longer object): it stays pending and shows on the admin page (`GET /api/admin/games/held`) for an admin to confirm or void.

### 3.4 Rating engine: Glicko-2

**Why Glicko-2:** a friend group plays in bursts. Glicko-2 tracks a *rating deviation* (RD, how sure we are) and a *volatility* (how erratic a player is). New or inactive players move quickly; regulars are stable. It's the system used by lichess.

**Parameters**

| Parameter | Value |
|---|---|
| Initial rating / RD / volatility | 1500 / 350 / 0.06 |
| System constant τ | 0.5 |
| Convergence ε | 0.000001 |
| Rating period | **one game** (instant updates, lichess-style) |
| Inactivity | before each game, RD grows as `φ* = √(φ² + σ²·t)` where `t` = days since the player's last game ÷ 7. Capped at 350. |
| Provisional | RD > 110 → shown with a "?" (the rating is still uncertain) |
| Ranked | at least 5 games in the pool (over the board or online). In a small club many games are between players of very different strength, which tells Glicko-2 little, so RD falls slowly; ranking only RD ≤ 110 left players with a dozen games and the best results unranked below someone with a lower rating. |

**Update for one game** (Glickman's algorithm, applied to each player using both players' *pre-game* values):

1. Convert to the Glicko-2 scale: `μ = (r − 1500) / 173.7178`, `φ = RD / 173.7178`.
2. `g(φⱼ) = 1 / √(1 + 3φⱼ² / π²)`, `E = 1 / (1 + exp(−g(φⱼ)(μ − μⱼ)))`.
3. `v = 1 / (g² · E · (1 − E))`, `Δ = v · g · (s − E)` where `s` ∈ {1, ½, 0}.
4. Solve for the new volatility σ′ with the Illinois (regula falsi) iteration from the paper.
5. `φ* = √(φ² + σ′²)`, `φ′ = 1 / √(1/φ*² + 1/v)`, `μ′ = μ + φ′² · g · (s − E)`.
6. Convert back: `r′ = 173.7178 μ′ + 1500`, `RD′ = 173.7178 φ′`.

The implementation is verified against the worked example in Glickman's paper (1500/200/0.06 vs three opponents → 1464.06 / 151.52 / 0.05999).

**Two pools.** Over-the-board and online games (`games.mode`) are rated separately with the same rules: each game moves only its own pool, and its `rating_history` rows carry the pool. Both are rebuilt in the same replay, in order of play. Before a player's first online game their online rating is set to their over-the-board rating at that moment, with its RD (grown by inactivity) but at least 200, so it starts in the right place and still moves quickly. Everything else (statistics, head-to-head, rivalries, monthly awards, the year in review) counts both kinds of games, each with the expected score from its own pool; the rating graph, the year in review's rating line and the climbers use the over-the-board pool.

**Recompute, don't patch.** Whenever the set of confirmed games changes (confirm, auto-confirm, admin correction, void), `RatingService.recomputeAll()`:

1. takes a PostgreSQL transaction-level advisory lock, so only one recompute runs at a time,
2. resets every player to 1500/350/0.06,
3. replays all `CONFIRMED` games ordered by `(played_at, id)`,
4. rewrites `rating_history` and the cached rating columns on `users` in one transaction.

For a friend group (hundreds to a few thousand games) this takes milliseconds. It makes back-dated games, late confirmations and voids exactly correct. The replay always covers every game, but a confirmation calls `recomputeFrom(playedAt)`, which only rewrites the `rating_history` rows from that game's date onwards (earlier rows can't have changed); the admin "recompute" button still rewrites everything. Members can date a game at most `app.games.max-backdate` (30 days) back, so the rewritten part stays small; admins have no limit.

### 3.5 Tournament engine

**Creating:** any member creates a tournament, picks a format and adds participants (2–32). Members can join or leave while it's in `REGISTRATION`. The creator or an admin starts it; starting leaves out anyone whose account has been disabled or deleted since they joined, freezes the player list, assigns seeds by current rating and generates every fixture at once (Swiss: one round at a time).

**Round-robin (Berger / circle method)**

- With an odd player count, a "bye" placeholder is added; whoever is paired with it rests that round (no match row is created).
- Player 1 stays fixed and the rest rotate one place each round, giving `n − 1` rounds of `n / 2` pairings.
- Colours are assigned greedily so every player's white and black counts differ by at most one. The tests check this.
- **Double round-robin** repeats the schedule with colours swapped.
- All pairings are playable straight away: friends meet when they can, and the rounds show the suggested order. The "current round" is the lowest round with unfinished games.
- **Standings:** 1 / ½ / 0 points. Ties are broken by **Sonneborn–Berger**, then number of wins, then direct encounter (two-way ties), then name.
- The tournament completes automatically when every match is completed; the winner is first in the standings.

**Single elimination (seeded bracket)**

- The bracket size is the next power of two ≥ n. Seeds come from rating (1 = highest).
- Standard seeding order (1 v 16, 8 v 9, 5 v 12, …) built recursively, so seeds 1 and 2 can only meet in the final.
- Empty slots are **byes**, and they always go to the top seeds. A bye match is created as `BYE` and its player advances immediately.
- All rounds are created up front with `WAITING` matches. The winner of match *(round r, board b)* moves to *(r + 1, ⌊b/2⌋)*, as white if *b* is even and black if odd. A match becomes `READY` once both players are known.
- **Draws in a knockout:** the draw counts for ratings, but the match stays open and the players play again with colours reversed until there's a decisive game. The UI shows "Drawn — replay with colours reversed".
- Winning the final completes the tournament and sets the winner.

**Swiss (monrad)**

- For more players than a round-robin suits: a set number of rounds (default ⌈log₂ n⌉ + 1, at most n − 1 and 15), and only the first is paired at the start. When every game of the latest round has a result, `reevaluateMatch` pairs the next one; after the last, the tournament completes with the top of the standings as winner.
- `SwissPairing` (pure) ranks players by score, then seed. With an odd number, the lowest-ranked player who hasn't had a bye sits out (a `BYE` match with only `white`, worth a point). From the top, each player is paired within their score group with the player half a group further down ("top half against bottom half"), or the nearest one after that, never someone they've already played; when that leaves the rest unpairable it backtracks, and players float down to the next group when needed. If no pairing without a rematch exists (a late round of a long tournament), the tournament ends early.
- Colours: whoever has had White less gets White; if equal, whoever had Black last; otherwise alternating by board.
- **Standings** (`SwissStandings`): 1 / ½ / 0 and 1 for a bye; ties by **Buchholz** (the sum of the opponents' points: whoever met the stronger field ranks higher), then Sonneborn–Berger, wins and seed.
- A result changed later updates the standings; rounds already paired stay as they are, as in a real Swiss. The tests play whole Swiss tournaments of 3–16 players with random results and check: everyone plays once a round, no rematches, at most one bye each, colours balanced within two, and the table and Buchholz add up.

**Live updates:** tournament progress is event-driven. When a game linked to a match is confirmed, voided or corrected, `TournamentService.reevaluateMatch()` recomputes that match's outcome from its confirmed games and applies the difference (advance, un-advance, complete, reopen). An admin can't change a knockout result after the next round has started; the API returns `409 Conflict` instead of corrupting the bracket.

### 3.5a Online tournaments

A tournament has a **play mode** (`tournaments.play_mode`, V15): `OTB` (everything above, unchanged) or `ONLINE`. An online tournament uses the same formats, fixtures, pairings, standings and tie-breaks, but its games are online games (§3.9a) that the server starts round by round and whose results it records itself. Seeds go by the online rating, or for someone who hasn't played online by the over-the-board one it will start from (§3.4).

**Settings** (chosen when creating it): the clock of every game, as a challenge has it (`LIVE` initial + increment, or `DAILY` days per move, the same allowed values and the same picker in the form); `rated` (the online pool; casual games count only in the tournament); `auto_advance` (on by default: the next round starts the moment the last game of a round ends; off: the organiser presses "Start runde N"); and for clock tournaments an optional `starts_at`, shown prominently on the page, with `auto_start` to begin by itself then. Sign-up, the minimum number of players and who may start or cancel are as over the board.

**Rounds.** `online_round` is the round whose games have been started. `TournamentService.beginRound` creates one `OnlineGame` per pairing (`online_games.tournament_match_id`), with the pairing's colours (round-robin: Berger colours; Swiss: the pairing's colour balance; knockout: the bracket's), the tournament's clock, rated or casual, and the organiser as `created_by`. Each player gets a push notification ("Runde 2 i Julecupen – Du har hvit mot Kari (10+5). Trykk for å spille."); the game appears in their lobby, the waiting bar and the home page's "your move" card like any online game, labelled with the tournament. The club's Google Chat gets **one message per round** ("🏆 Runde 2 i *Julecupen* har startet – 4 partier, 10+5."), in one thread per tournament, and one when it finishes. Round-robin fixtures are all made at the start (as over the board) but played one round at a time; Swiss rounds are paired when they start, from the results so far; knockout slots fill as winners advance.

**Results.** When an online game of a pairing ends, `OnlineGameService.finish` calls `TournamentService.onlineGameEnded` in the same transaction: no confirmation step (the server saw the game). The result goes into the pairing (oriented to the pairing's colours), the standings follow, and when every pairing of the round is decided, `maybeAdvance` starts the next round (auto-advance), or does nothing until the organiser starts it, or after the last round finishes the tournament (round-robin and Swiss: the top of the table; knockout: the winner of the final). A rated game also becomes a confirmed game as usual, linked to the pairing (`games.tournament_match_id`) so its page shows the tournament; changing or voiding that game later corrects the ratings but not the tournament (`reevaluateMatch` skips online tournaments: the online game is the record). Pairings can't be logged by hand (`match.online`), and `GET /tournaments/matches/mine` leaves them out.

**Knockout draws.** A drawn game is replayed at once with the colours reversed, in the same round; if the replay is drawn too, the third game is an **armageddon**: same clock, colours reversed again, and a draw sends Black through (`ARMAGEDDON_FROM = 3`). Simple, standard and always finite. The cards, the bracket and the game page say "Omspill 1" / "Armageddon".

**Forfeits** (`tournament_matches.forfeit`, `EndReason.FORFEIT`). Outside tournaments a game whose first moves don't come is called off; a tournament game can't be: the first-move window is 3 minutes for clock games (`Clock.TOURNAMENT_FIRST_MOVE_LIMIT`; the server started the game, the player may not be looking yet) and the move deadline for daily games. Black not answering White's first move loses by forfeit. White not moving loses by forfeit **if Black showed up** (opened the game before White's window ran out: `online_games.black_present`, set once by a conditional UPDATE when a player first loads the game; opening it later doesn't count); with neither there it's a **double forfeit**: the game ends `ABORTED` with reason `FORFEIT`, the pairing is `COMPLETED` with no result and counts 0–0, a loss for both (`StandingsCalculator.Result.doubleForfeit`). In a knockout nobody advances: the opponent in the next round gets a walkover (a `BYE`), and a final nobody reached has no winner. Forfeits aren't rated, and neither is any tournament game with fewer than two moves played (resigning before moving loses the game; aborting is refused with `online.tournament_game`, and so is a draw before both have moved, `online.draw_too_early`). A knockout pairing's game number counts only games with a result, so a game called off without one is replayed as the same number. Clock, increments, premoves, chat, draws (agreement, repetition, stalemate…), resignation, timeouts and the explore board work as in any online game.

**Withdrawing** (`POST /tournaments/{id}/withdraw`; the organiser or an admin may name a player): the game being played is lost (`EndReason.WITHDREW`; rated once both had moved, a forfeit of the pairing before that), every later pairing is lost by forfeit (round-robin: at once; knockout: when its round starts), Swiss stops pairing the player, and their points stay in the table, marked "trakk seg". Before the start, players simply leave as before. Someone whose account is **disabled or deleted** is withdrawn the same way (`OnlineGameService.withdrawInactive`, right after the account change is committed; the minute sweep catches one that was missed), so nobody waits for the moves of someone who can't make any.

**Cancelling** an online tournament calls off its games being played (`ABORTED`, no result).

Withdrawing and cancelling lock the player's (or the tournament's) games being played, then the tournament, then read the games again: if a round started in between (its last game ended at that moment), the new games aren't locked, so the transaction starts over (up to 5 times, then `tournament.busy`). Once the tournament is locked no new game can appear, so no game of a cancelled tournament stays active and no new-round game of a withdrawn player is missed.

**Concurrency and recovery.** Every change takes the tournament row lock (`findByIdForUpdate`), always in the order game row → tournament → rating lock (the ratings are recomputed after the tournament is updated), so two games ending at the same moment are handled one after the other and the second sees the first's result: the next round is paired and started exactly once (also guarded by the unique pairing slots and a unique index allowing one active game per pairing). The minute sweep (`OnlineGameService.scheduledSweep` → `TournamentService.sweepOnline`, also run lazily, at most every 15 s, when a tournament page or the lobby is read, since the free API sleeps) reconciles each running online tournament: a pairing of the current round without a game gets one, a game that ended without its result recorded is recorded, a finished round that wasn't followed by the next is advanced; and it starts tournaments whose `starts_at` has come when `auto_start` is on, if enough players have joined, up to 15 minutes after the time (`AUTO_START_GRACE`); after that `auto_start` is switched off and the organiser starts it (the page then says so). One game that can't be settled is logged and skipped, so it never stops the sweep or makes the lobby or a tournament page fail. A tournament page settles due games at most every 15 s (`OnlineGameService.sweepIfDue`); the game pages and the minute schedule do the rest.

**The page.** For an online tournament being played the detail page polls (every 4 s with a clock, 30 s for daily games) and shows the round's games as live cards: a mini board, both players with their clocks ticking (or whose move it is and the deadline), how it ended, each opening `/play/:id`; your own game first, outlined, with "Ditt trekk" / "Spill". Standings, crosstable and bracket follow. The organiser gets "Start runde N" when rounds are started by hand; players get "Trekk deg" (confirmed in a dialog). The online game page shows "Julecupen · Runde 2" linking back, and offers "Tilbake til turneringen" instead of a rematch.

### 3.6 Statistics

`PlayerStatsCalculator` takes a player's confirmed games (chronological) plus their rating history and produces:

- current rating ± RD, peak rating, provisional flag, leaderboard rank,
- W/D/L, win rate, score % (W + ½D),
- white vs black breakdown and a **favourite colour** (better score %),
- longest win streak, longest loss streak, longest unbeaten run, current streak,
- head-to-head against each opponent (W/D/L, score, last played),
- nemesis (most losses against) and favourite victim (most wins against),
- best win (highest-rated opponent beaten, using their pre-game rating),
- most-played opening, recent form (last 10), games per month (last 12 months),
- tournament wins.

### 3.7 Monthly awards ("Månedens spiller")

Three awards per calendar month (Norwegian time), from confirmed games only:

- **Player of the month:** the most *points over expectation*: for each game, the score (1, ½, 0) minus Glicko-2's expected score at both players' pre-game ratings (taken from `rating_history`, the same numbers as the game page). The underdog who beats stronger players wins, not simply the highest-rated player, and every extra game counts if it's played well. Summed over everyone it's zero. At least 3 games and a positive total; ties go to more games, then the bigger rating gain, then the older account.
- **Most active:** the most games (at least 3); ties go to the better performance.
- **Most accurate:** the highest average accuracy over the month's analysed games (§4.4), counting games where the player made at least 10 moves; at least 3 such games. Ties go to more games, then the older account. Only games analysed by the time the month is decided count.

`MonthlyAwardCalculator` holds these rules as pure functions. `AwardService` computes standings on the fly for any month, and *decides* a month 3 days after it ends (so late confirmations count): it inserts one row per award into `monthly_awards` with `on conflict do nothing`, and never updates it. Deciding runs hourly, on startup and before every awards read (the same "free hosting sleeps" reasoning as auto-confirm), and catches up on every finished month that isn't decided yet. The zone, grace period and minimum are `app.awards.*` settings.

### 3.8 Year in review ("Årets sjakk")

`YearReviewCalculator` sums up a calendar year (Norwegian time) of confirmed games, per player and for the group: games and record, rating from the first to the last game of the year, the best month (points over expectation, at least two games), the biggest upset (the win with the lowest pre-game expected score), the rival (most games, then closest record), the longest winning streak, the favourite opening, the busiest weekday, the game with most kudos, and the year's monthly awards. The group side adds the game of the year (most kudos + comments), the giant killer, award leaders, most games, climbers and the rivalry of the year. Everything is computed on request from the games and the rating history; nothing is stored. Openings and moves are optional, so every highlight that needs them is simply left out when they're missing. See [API.md](API.md#year-in-review-årets-sjakk) for the exact rules.

### 3.9 Live games

`live_games` holds games being played right now (V5). The design is deliberately simple because the free API sleeps and has one instance: no WebSockets, just polling. The recorder saves the whole move text after every move with the version it last saw; the row is locked while saving (`findByIdForUpdate`) and an older version is refused with `live.out_of_date`, after which the phone takes the newer moves. Followers poll every 3 seconds, the TV every 4. Finishing goes through `GameService.create`, so the normal confirmation, rating and tournament rules apply unchanged. Idle games (6 hours without a save) are marked abandoned whenever live games are read.

Spectators get a live analysis view (`LiveSpectator`, loaded lazily): the board follows the game, they can step back through the moves (and jump back to the live position, with a count of the moves they missed), and they can switch on **Analyse**. The engine (the same in-browser Stockfish and the same parts as the game analysis: `useStockfish`, `AnalysisBoard`, `EnginePanel`) searches whatever position is on the board to depth 18 with three lines (MultiPV), reporting as it deepens; a new move or stepping back stops the old search and starts a new one. The page shows an evaluation bar, an arrow for the best move and the three best continuations. **Fair play:** the players (and anyone recording the game) never get this view during the game, and the TV shows no evaluation, since players can see it. This is a guard in the interface, not a lock: a player could still open the page logged in as someone else.

### 3.9a Online play

Games played on the site (`online` package), refereed by the server. **Rules:** `chess.Position` is a small dependency-free move generator (mailbox board, pseudo-legal moves filtered by "is my king attacked afterwards", castling through check refused, en passant, promotion) with SAN and FEN; `PerftTest` checks it against the published perft counts of six positions (one wrong legal move anywhere changes the count). `ChessGame` replays the stored score sheet and ends the game on checkmate, stalemate, insufficient material, threefold repetition (positions compared with castling rights, and en passant only when it can actually be played) and the fifty-move rule.

**Clock** (`Clock`, pure and immutable): stored as each side's time left when the current turn started, plus when it started; nothing ticks. Live games: thinking time comes off the bank and the increment is added; each side's first move is free but must come within 60 s, or the game is cancelled. The server measures from when it stored the opponent's move, which includes the move's way to the phone and back, so the phone sends its own thinking time; the server charges that, but never less than its own measure minus 1.5 s. A flag counts only once those 1.5 s have also gone by, so a move made in time that's still on its way is never beaten by a spectator's poll. Daily games: each move has a deadline, the days don't accumulate.

**Flow.** A challenge (to a member or open) is accepted with the row locked (one accept wins); both players are locked with an advisory lock and their old games settled before "one clock game at a time" is checked. Every command runs with the game row locked and first *settles* it (cancels or ends it on time if due), committing that even when the command itself is then refused, so a move that arrives too late loses on time. A move carries the ply it was made on, so a double tap or a retry is refused rather than played twice. Pages poll; a game whose time is up ends on the next read, the next lobby, or within a minute (scheduler). A rated game with a result is stored through `GameService.recordOnline` as a confirmed game (no confirmation needed: the server saw it) and the ratings are recomputed. No Chat messages; push notifications for challenges and daily "your move".

**Polling.** Every change to a game (move, draw offer, chat message, end) increments `online_games.version`. `GET /api/online/games/{id}?since=<version>` first reads just the row: if the version is the one the page has and the clock isn't due, the answer is `204` with no body, so a page asking twice a second costs one small query. Otherwise the game is settled (if due) and returned in full. The game page (`OnlineGamePage`) asks every 0.5 s while a player waits for the opponent in a clock game, every 1.5 s on their own move and for spectators, every 15 s in daily games, and every 5 s for half an hour after the game for the players (for the chat); it keeps polling in a background tab. A slower answer never replaces a newer one (it keeps the higher `version`). Between answers the clocks count down in the browser from the moment the answer arrived (`lib/onlineClock.ts`), so a phone with a wrong clock doesn't matter; the move's `thinkMs` is measured from when the position appeared on the screen.

**Chat** (`OnlineChat`, V11): between the two players only (spectators neither see nor write it), during the game and after it. One line of plain text, 1–300 characters, at most 5 messages per 10 s and 300 per player per game, checked with the game row locked so the limits can't be raced. The page shows the latest 100; on a phone a message from the opponent also pops up as a toast.

**Rating stakes.** For a rated game being played, each player's copy of the game carries `stakes`: what a win, a draw or a loss would do to their online rating if the game ended now. `RatingService.onlineStakes` uses the same calculation as the replay (the online rating with its inactivity RD growth, or before a first online game the seed from the over-the-board rating), so the numbers are what will happen.

**On the board** (`PlayBoard`, shared with puzzles and "Improve your game"): tap or drag, legal squares shown. A pawn reaching the last rank opens `PromotionPicker`, the four pieces in a column over the promotion square as on chess sites. The move shows at once while it's on its way. In clock games:

- **Premoves** (`chess/premove.ts`): while the opponent thinks (or your own move is still on its way) you can line up to 10 moves, shown in blue and on the board as if played (your pieces only; the opponent's replies are unknown). The first is played the moment it's your turn, if it's legal then; one that isn't clears the rest. A piece can also be premoved onto one of your own that it guards: if the opponent takes there, you take back at once. A piece you have picked up stays picked up when the opponent moves. Tapping an empty square clears the premoves, and a premoved pawn on the last rank becomes a queen.
- **Sounds** (`lib/sounds.ts`, made with Web Audio, no sound files): every move, yours and the opponent's (a capture and a check sound different, `chess/material.ts`), the end of the game, and a warning once when your clock drops under 10 s. Can be switched off; browsers only allow sound after a tap, so every tap re-enables it.
- **Looking back**: the buttons under the board, the arrow keys and the move list show earlier positions while the game goes on (read-only). The next move brings the board back to the game.
- **Material** (`chess/material.ts`, `CapturedPieces`): what each player has taken and who leads, read from the position.
- **The end** (`GameEndDialog`): when a game you are playing ends, the board stays and the result comes up over it (who won and how, your new rating, rematch). Going on leads to the review; a finished game opened later is the review straight away.
- **The waiting bar** stays away from a running clock game (and for two minutes after it) and from a live board, unless another clock of yours is running: it would push the board down.
- The screen stays on (`useWakeLock`). (In every game, "your move" also shows in the tab title.)

**After the game** the page becomes its review: the result and the rating change, the moves in `GameViewer` (step through them, and switch on Stockfish: the engine is only offered once the game is over; for a rated game the saved review is shared as on the game page), rematch, the chat, and for a rated game the comments and kudos of the game it became.

**Explore board** (daily games, `components/play/ExploreBoard`, `chess/explore.ts`): a player or a spectator can open a sandbox board from the current position and try moves for both sides, step back and forth and branch off. No engine (fair play), and nothing is sent to the server. The line is kept in the browser (`localStorage`) per game and position: it comes back when the board is opened again, as long as the game is still in the position it started from.

### 3.9b Google Chat messages (optional)

With `GOOGLE_CHAT_WEBHOOK_URL` set, the API posts to a Google Chat space through its incoming webhook. `LiveGameService.start` and `GameService.create` publish `LiveGameStarted` / `GameLogged` events; `ChatNotifications` handles them with `@TransactionalEventListener`, so a message is only sent once the change has been committed (a refused request announces nothing). The text (Norwegian, names escaped) comes from `ChatMessages`; the link to the site uses `APP_PUBLIC_URL` and is left out without it. Each message has a `threadKey`: `live-<id>` for a live game and for the game it turns into, so the result is a reply under the start, otherwise `game-<id>`. Games dated more than 3 days back aren't announced.

`GoogleChatClient` sends from one background thread with a bounded queue (100), at most one message every 1.1 s (Chat's limit is one a second per space), 5 s connect and 10 s request timeouts, and two retries with backoff for 429, 5xx and network errors. Other answers (a deleted webhook, say) drop the message with a warning. It only accepts `https://chat.googleapis.com/v1/spaces/…` links (plain `http` on localhost for tests); anything else logs an error at startup and leaves chat off. The link is a secret and is never logged. Messages with a thread key are sent with `messageReplyOption=REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD`; the test message has neither. Admin → Google Chat shows whether it's on and sends a test message; if Google refuses it, the admin sees Google's status and explanation.

### 3.9c Push notifications (optional)

With a VAPID key pair in the environment, members can turn on notifications per browser (Settings → Notifications). `lib/push.ts` checks what's possible (no push in this browser; iPhone/iPad needs the home-screen app; push off on the server; blocked), asks for permission, subscribes with the server's public key and posts the subscription. `GameService.create` publishes `ConfirmationNeeded` for a pending game with the players who have to confirm it, and `OnlineGameService` publishes `ChallengeReceived` (a challenge to a member) and `YourMove` (after each move in a daily game) (`PushEvents`, texts in `PushMessages`); `PushNotifications` handles them after commit and `PushService` sends from one background thread. `WebPush` does the cryptography with the JDK only: the message is encrypted for the browser (RFC 8291, `aes128gcm`: ECDH with a fresh key, HKDF, AES-128-GCM) and the request carries a VAPID JWT signed with ES256 (RFC 8292). Logging out ends the subscription in that browser, both there and on the server (`stopForLogout`, at most 2 s, so a slow network never holds up the logout); when the same person logs in there again it is turned back on (`resumeAfterLogin`). A 404/410 from the push service deletes the subscription. Only the big push services' hosts are accepted as endpoints (no SSRF). The service worker (`public/sw.js`) shows the notification and opens the game when it's tapped (only same-origin URLs). Tests decrypt what the server sends with a pretend browser's keys and verify the VAPID signature.

### 3.9d Puzzles

**The data.** 19 398 puzzles from the [Lichess puzzle database](https://database.lichess.org/#puzzles) (CC0, public domain) ship inside the API as `resources/puzzles/lichess-puzzles.csv.gz` (≈1.3 MB). `scripts/build_puzzles.py` (Python with `python-chess`) builds it from a CSV in Lichess's format: it keeps the well-established puzzles (rating deviation ≤ 90, popularity ≥ 70, at least 100 plays) whose every move is legal, sorted by id. `PuzzleImporter` loads it into `puzzles` (V12) at startup, after Flyway and before the web server takes requests, in one transaction and only when the table has fewer puzzles than the file (existing ones are kept, so a bigger bundle adds the new ones). `PuzzleCatalog` keeps the derived lists (themes, daily candidates, the Rush pool) in memory once loaded. Lichess format: `fen` is the position before the opponent's move, `moves[0]` is that move, then the solver's, the reply, and so on.

**Trainer and puzzle rating.** `GET /api/puzzles/next` picks a random puzzle the player has never tried (never today's daily puzzle), within ±100 of their puzzle rating, else ±200, 400, 800, 1600, else anywhere; optionally of one theme. The puzzle handed out is remembered in `puzzle_ratings.current_puzzle` and comes back until it's played, so a reload doesn't skip it; switching theme after 15 s or more counts it as missed, so switching back and forth can't skip hard puzzles for free. The puzzle rating is Glicko-2 (`PuzzleRatingState`, the same `Glicko2` and inactivity RD growth as the game ratings): each rated try is a game against the puzzle at its fixed Lichess rating and RD, solved a win, missed a loss. Only a player's **first** try at a puzzle is rated (a partial unique index makes sure), wherever it was made; later tries are stored unrated and don't touch the streak. The player's row is locked while rating, so two tries are rated one after the other. In the browser (`chess/puzzle.ts`, `components/puzzle/`) the opponent's moves are played automatically; a wrong move fails the puzzle, any mating move counts as right (as on Lichess), and asking for a hint or the solution reports the try as missed. "Try again" afterwards is practice and isn't reported.

**Daily puzzle.** The same puzzle for everyone each day (Europe/Oslo), from popular (≥ 90) puzzles rated 1300–2000. `DailyPick` chooses it from the date alone (a large stride through the candidate list that visits every candidate before any repeats), so nothing is stored. The day's list of solvers counts only real first tries. A card on the home page leads to it (the phone's tab bar has no room for puzzles).

**Puzzle Rush** (`RushService`, `RushLadder`): a run is 100 distinct puzzles from easy to hard (the n-th rated about 600 + 20·n, short puzzles of at most 3 moves preferred), 3 lives, and 3 minutes, 5 minutes or no clock (survival). The page plays the run by itself, without a request per puzzle, and hands in the answers at the end; the server checks that they are the run's puzzles in the order served, stop at the third miss, come from the run's owner, once, and for timed runs at most 30 s late. Rush doesn't change the puzzle rating; it has its own bests and leaderboard.

**Leaderboard** (`/puzzles/leaderboard`): puzzle ratings of active players who have a rated try, and each mode's top 10 Rush bests. Deleting an account removes its puzzle data, so it leaves these tables.

### 3.9e Improve your game

The caller's own mistakes and blunders from their confirmed, analysed games (`improve` package). Nothing about the mistakes is stored: `MistakeFinder` (pure) replays the move text with the server's move generator and judges every move from the saved analysis exactly as the website's game review does (`reviewGame`: 20 points of winning chance lost is a mistake, 30 a blunder, allowing a mate is a blunder, the engine's own move never counts). An analysis only counts while it belongs to the current moves (`game_analyses.moves_hash`). The results per analysis are cached in memory (a saved analysis never changes). Only the tries are stored (`improve_attempts`, V13), keyed by game, ply and the hash of the move text, so after the moves change, old tries no longer count.

`/improve` (`ImprovePage`) lists the exercises (unsolved first; filters for blunders and unsolved; each marked with the review's blunder or mistake badge) and trains them one after another on `PlayBoard`, from the position before the bad move. The engine's own move is right at once; any other move is checked by Stockfish in the browser (depth 14, as the review), and counts as solved if it keeps the winning chance within 6 points of the engine's move; playing the game move again is wrong. The first result of each view is reported to the server. Games with moves but no analysis are listed too, and can be analysed right there, one after another, in the browser (`useAnalyseGames`, the same review as the game page, saved with `POST /api/games/{id}/analysis`), so their mistakes turn up as exercises. One engine serves the page (`useLazyEngine`), started only when needed.

### 3.10 Your data and deleting an account

`AccountService.export` collects everything stored about the person with plain SQL, including their online games and chat messages, puzzle rating, tries and Rush runs, and "Improve your game" tries. Deleting removes their chat messages, puzzle data and training tries; online games, like all games, stay. `delete` (password required, same lockout as login) keeps the games and rating history, because they are the opponents' history too, and removes what identifies the person: see [API.md](API.md#users). `users.deleted_at` marks it so an admin can't switch it back on, and `deleted_` usernames can't be registered.

### 3.11 Error format

All errors are [RFC 7807](https://www.rfc-editor.org/rfc/rfc7807) `application/problem+json` with a stable `code` that the frontend translates (see [API.md](API.md)):

```json
{ "type": "about:blank", "title": "Bad Request", "status": 400, "detail": "Validation failed",
  "code": "validation", "errors": { "username": "3–20 characters: letters, digits and underscore" },
  "errorCodes": { "username": "Pattern" } }
```

Stack traces and SQL never reach the client. An unexpected error (500) instead gets a short `ref` (`ErrorRef`: six characters without 0/O or 1/I/L), returned to the client and logged with the stack trace as `Unhandled error [ref K7Q2MX] GET /api/...`. When the database can't be reached (`CannotCreateTransactionException`, `DataAccessResourceFailureException` or SQL state class 08/57P anywhere in the cause chain) the answer is `503 server.unavailable` with `Retry-After`, because it's temporary. `ProblemErrorController` replaces Spring Boot's `/error` page so errors raised outside Spring MVC have the same shape.

On the frontend:

- **404s** (`NotFoundPage`): an unknown address, or a game, player, tournament or live game the API says doesn't exist, shows the Trafon facade with its lights on and "404" on the house-number plate, and a link to the list it would have been in.
- **Crashes** (`ErrorBoundary` + `CrashPage`): one boundary around each page inside the app shell (the navigation survives, and moving to another page resets it) and one around the whole app. The facade goes dark ("Sikringen gikk": Trafon was a transformer station), with an error code made in the browser, reported to Sentry when that's on, and a "report it" link that carries the code to the feedback page and into the email.
- **New deploys**: a lazily loaded chunk that no longer exists means a new version is out, not a bug. The app reloads once by itself (`lib/staleChunks.ts`, also on Vite's `vite:preloadError`); if that doesn't help, the page says a new version is out.
- **Inline errors** (`ErrorNotice`): the message in the person's language, a retry button, and for 500s the server's error code with a copy button and a "report it" link. Loads retry while the server or database wakes up (502–504, network errors), and only once on a 500.
- **Offline**: a banner under the header while the browser is offline, and "you're offline" instead of "can't reach the server".

---

## 4. Frontend (React)

### 4.1 Stack

| Concern | Choice |
|---|---|
| Build | Vite, TypeScript 7 (strict; see [DEVELOPMENT.md](DEVELOPMENT.md#frontend-tests) for the two compilers) |
| Styling | Tailwind CSS v4 (CSS-first `@theme` tokens) |
| Routing | React Router (data-less library mode) |
| Server state | TanStack Query (caching, background refetch, optimistic updates) |
| Charts | Recharts |
| Icons | Lucide React |
| Fonts | Self-hosted via `@fontsource` (no third-party font requests; tight CSP) |
| Languages | Norwegian bokmål (default) and English, own lightweight typed i18n (§4.6) |

### 4.2 Routes

| Path | Page | Access |
|---|---|---|
| `/login`, `/register` | Auth (register requires invite code) | public |
| `/reset-password` | Choose a new password from an admin's one-time link | public |
| `/feedback` | "Found a problem?": how to report a bug by email | public |
| `/` | Home: your rating card, in December and January the year in review, pending confirmations, online challenges and games waiting for your move, tournament games to play, the daily puzzle, player of the month (last month's winners and this month's top three), latest games, top of the table, active tournaments | member |
| `/log` | Log a game (optionally pre-filled from a tournament match) | member |
| `/games` | All games, filter by player/status | member |
| `/games/:id` | Game detail: confirm / dispute / withdraw, kudos, replay with move statistics, expected score / upset / head-to-head, moves, comments with replies and likes | member |
| `/leaderboard` | Ratings table, and the monthly standings with earlier winners | member |
| `/players/:username` | Profile + statistics dashboard, award badges, link to their year in review | member |
| `/year/:year` | Year in review for the group: story cards | member |
| `/year/:year/:username` | Year in review for one player: story cards that can be shared as images | member |
| `/tournaments` | List | member |
| `/tournaments/new` | Create | member |
| `/tournaments/:id` | Standings & fixtures (RR) or bracket (KO) | member |
| `/invites` | Create / revoke invite codes | member |
| `/live` | Games being played now, start a live game, link to TV mode | member |
| `/play` | Online play: challenges to and from you, your games (your move first), the challenge form, open challenges, games to watch, your recent games | member |
| `/play/:id` | An online game: the board for the players (premoves and sounds in clock games), clocks, rating stakes, draw offers, resign, cancel, chat between the players; spectators watch. No engine while it's played; in daily games anyone can open the explore board. Afterwards: the review, rematch, comments and kudos. | member |
| `/puzzles` | Puzzle trainer (rated, optionally by theme) with your puzzle statistics; `/puzzles/daily` the puzzle of the day, `/puzzles/rush` Puzzle Rush, `/puzzles/leaderboard` puzzle ratings and Rush bests | member |
| `/improve` | "Improve your game": your own mistakes and blunders as exercises; analyse games that have no analysis yet | member |
| `/openings` | Opening explorer | member |
| `/rivalry/:a/:b` | Two players against each other | member |
| `/live/:id` | A player records the moves on the board (saved after every move) and taps the result. Spectators follow the board, step back through the moves, and can switch on live Stockfish analysis. Keeps the screen on. | member |
| `/tv` | TV mode: full-screen, read-only scoreboard (live boards, ratings, latest results), always dark, keeps the screen on. Outside the app's navigation. | member |
| `/settings` | Real name, password, language, light/dark, board colours, push notifications on this device, download your data, delete your account | member |
| `/admin` | Disputes, held results, users (role/enable, password links), recompute ratings, Google Chat test | admin |

### 4.3 Component structure

```
src/
├── main.tsx, App.tsx            router + providers
├── api/                         client.ts (fetch wrapper: CSRF header, 401→refresh→retry; only a 401 on the refresh signs out),
│                                endpoint modules, types.ts (DTOs), optimistic.ts (optimistic update + rollback)
├── auth/                        AuthProvider, RequireAuth, RequireAdmin
├── components/
│   ├── brand/                   LogoMark (pawn in an arched window), TrafonFacade (building drawing)
│   ├── layout/                  AppShell (sidebar ≥ md, bottom tab bar on mobile), PageHeader,
│   │                            RouteTransition (page cross-fades), RouteProgress, useActiveIndicator,
│   │                            useScrollRestoration
│   ├── ui/                      Button/ButtonLink, Field/Input/Select/Textarea, Panel, Skeleton,
│   │                            EmptyState, ErrorNotice, Dialog, Toast, Segmented, LanguageSwitch,
│   │                            SuccessCheck
│   ├── chess/                   Avatar, PlayerLink/Rating, ResultMark/RatingDelta/FormStrip, GameRow,
│   │                            GameActions, AdminResolveControls, RatingChart, ActivityBars,
│   │                            Crosstable, Bracket, PlayerSelect, MoveRecorder, GameMoves,
│   │                            GameViewer (replay + move statistics), GameContextPanel,
│   │                            GameComments, KudosButton, EvalGraph/EvalBar, AnalysisBoard, EnginePanel,
│   │                            MoveList (engine analysis, shared by the game page and live games),
│   │                            MoveBadge/moveClass (the review's badges and colours), ReviewCoach/coachText
│   │                            (what the review says about a move), ReviewSummary/KeyMoments,
│   │                            Live/LiveBoard/LiveSpectator (live games), RivalryChart,
│   │                            PlayBoard (the interactive board of online games, puzzles and exercises:
│   │                            tap or drag, legal squares, premoves, marks), PromotionPicker,
│   │                            pieceMotion/MovingPiece (how pieces slide on every board),
│   │                            BoardGrid (every board for the keyboard and screen readers)
│   ├── play/                    GameChat (online games), ExploreBoard (daily games' sandbox)
│   ├── puzzle/                  PuzzleTrainer, PuzzleSolver, PuzzleBoard, DailyPuzzle (+Card on the home page),
│   │                            PuzzleRush (RushPicker, RushRunView, RushSummary), PuzzleLeaderboard,
│   │                            PuzzleStatsPanel, ThemeFilter, PuzzleTabs
│   ├── improve/                 MistakeList, ExerciseTrainer, AnalysePanel, judge.ts (is your move good enough),
│   │                            useExercise, useAnalyseGames, useLazyEngine
│   ├── awards/                  MonthlyAwardCard (home), AwardsPanel (ratings page), AwardBadges (profile)
│   ├── year/                    StoryViewer, StoryCard, player and group slides, shareCard (card → PNG),
│   │                            YearBanner (home, December–January)
│   ├── errors/                  ErrorBoundary, CrashPage, ErrorScene
│   ├── feedback/                PageState (QueryState, queryFallback, layout-shaped skeletons), BackLink
│   ├── settings/                NotificationsPanel
│   └── admin/                   ResetLinkButton
├── chess/                       moves.ts (chess.js: legality, PGN, move statistics), movetext.ts, explorer.ts
│                                (opening tree), openingKey.ts, openings.json (opening names, CC0),
│                                engine.ts (Stockfish over UCI in a Web Worker), analysis.ts (scores, judgements,
│                                accuracy, "played like"), classify.ts (move classes, static exchange),
│                                reviewMoments.ts (key moments, next mistake), openingBook.ts, gameAnalysis.ts (reviewing a whole game, shared with
│                                "Improve your game"), useStockfish.ts (one engine per board: review, cached in
│                                this browser, then live lines), premove.ts, puzzle.ts (playing a puzzle line),
│                                explore.ts (the explore board's line)
├── pages/                       one file per route
├── hooks/                       useWakeLock, useOnline (offline banner)
├── i18n/                        en.ts, nb.ts (dictionaries), I18nProvider, format.ts (locale-aware
│                                dates/numbers), rounds.ts, useErrorText.ts (server error codes → text)
└── lib/                         cn.ts, theme.ts, gameResult.ts, safePath.ts, contact.ts, onlineClock.ts
                                 (the online clock as shown: counting down between polls, presets), sounds.ts,
                                 push.ts, errorReporting.ts, staleChunks.ts, motion.ts (motion tokens for JS,
                                 useReducedMotion, useAnimatedNumber), documentTitle.ts +
                                 usePageTitle.ts (the tab title), useFocusInvalid.ts (focus the first invalid field)
```

### 4.4 Engine analysis (Stockfish in the browser)

Analysis is optional and only offered for games with recorded moves. Nothing runs until someone presses **Analyse** under the board; the choice is remembered on the device (and shared with live games). Everything Stockfish does for one board goes through **one engine** (`useStockfish`), so a phone never runs two at once:

1. `Engine.load()` starts Stockfish 18 (the 7 MB "lite, single-threaded" WebAssembly build in `public/engine`, GPLv3, served unmodified from our own origin) in a **Web Worker** and does the UCI handshake. Single-threaded means no cross-origin-isolation headers are needed. The worker is terminated when analysis is switched off or the page closes.
2. **Review**, once per game: every position is evaluated to depth 14 (at most 1.5 s each) with the engine's two best moves (MultiPV 2: the second's score tells an *only move*, see *Move classes* below); finished positions (mate, stalemate, draws) are scored without the engine. A short game takes a few seconds, a long one under a minute on a phone. **The review is shared:** before reviewing, the viewer asks the server for a saved analysis (`GET /api/games/{id}/analysis`); if there is one, it's used and the engine only does the live lines. If not, the browser reviews the game and saves the evaluations (`POST`), so nobody has to do it again. The first save wins; changing the moves deletes it; an admin can delete one from the game page. The server (`analysis` package) checks the shape (one entry per position, counted from the move text with `MoveText`, the same tokenizer as the website), computes both players' accuracy with `GameAccuracy` (a Java port of the formula below, checked against the website's numbers in a test), and uses it for profile statistics (average accuracy, best-played game), the *most accurate* award and the "played like" calibration. The review is also kept in `localStorage`, keyed by a hash of the moves and the depth (`tf-analysis:v2:`; reviews remembered as v1, without second-best scores, are dropped), so it still works when the server can't be reached. Asking for two lines roughly doubles the engine's time: the 80 positions of a 40-move game took 8.0 s with one line and 16.3 s with two in desktop Chromium (depth 14, no position hit the 1.5 s cap); a phone is several times slower, still under the 1.5 s cap per position.
3. `reviewGame()` turns the scores into win percentages (lichess's curve) and judges each move by how much winning chance it gave away: 10 points is an inaccuracy (?!), 20 a mistake (?), 30 a blunder (??). Allowing a mate is always a blunder; throwing away a forced mate is a mistake unless the position is still easily won. The engine's own move is never marked. Accuracy per move uses lichess's formula, and a player's accuracy for the game is lichess's *game accuracy*: the average of a weighted mean and a harmonic mean of their move accuracies. Each move is weighted by how much White's winning chance swings in a window of positions around it (standard deviation, 0.5–12), so moves in a sharp position count for more than moves in a quiet or already decided one, and a long, easy, won endgame doesn't hide the blunders; the harmonic mean makes a few terrible moves weigh heavily. `playedLike()` turns a player's accuracy into a rough rating ("≈1550", shown under the accuracy), only for a player with at least 10 moves: the rating that players who play one game that accurately usually have. The table behind it was **measured**: 432 rated lichess games (864 player-games, players rated 800–2300, about as many at every level) were analysed exactly as the site does it (the same Stockfish build in Node, depth 14, `reviewGame()`), and for each accuracy the average rating of the players who reached it was taken, smoothed and kept rising. That is the right direction for an estimate: one game's accuracy explains only about a fifth of the differences in rating (correlation ≈ 0.47), so the estimate stays near the middle, from 1200 for a very poor game to 1850 for a flawless one, and is still typically ±300 off. (The first version read the rule-of-thumb accuracy for a rating the other way round, extrapolating past 95 %, so an easy win over a collapsing opponent, where both players often get 93–97 %, came out as 2400–2600.) The same run checked the accuracy itself: depth 8, 14 and 18 give nearly the same numbers (depth 18 is 0.4 points lower on average), and variations of the formula (leaving out opening-book moves or moves in already decided positions, a flatter win-chance curve, average centipawn loss) didn't track rating meaningfully better, so the accuracy stays lichess's, comparable with what players see there. Once the group has 30 analysed player-games, `GET /api/analysis/calibration` fits a straight line from accuracy to the players' own ratings before the game, and "played like" uses that instead: a rating on the group's scale ("how players here who play this accurately are usually rated"), which the page says, kept between the lowest and highest rating in the fit.
4. **Live lines**, after the review: the same engine thinks about the position on the board to depth 18 with its three best lines (MultiPV), reporting as it looks deeper. `Engine` runs one job at a time (`enqueue`): a new position stops the old search first, and a review position goes back to two lines.
5. With analysis on, the viewer is a **game review**: a badge for every move's class in the move list, on the board (top-right corner of the square the move went to, settling in at `--dur-enter`; reduced motion makes it instant) and as dots on the evaluation graph (tap a dot to go to its move); the **coach** under the board says what the move was and why, in plain words, announced politely while stepping ("3... Nf6 er en tabbe. Den gir motstanderen matt i 1. Beste var 3... g6." / "4. d3 er en bom. Du lot sjansen gå: motstanderen hadde nettopp latt dronningen stå i slag."), with *Show best move* (the board steps back to where it could have been played, with an arrow), *Play the best line* (the engine's line from there, searched to depth 16 or 2.5 s, plays itself out on the board one move every 0.9 s; ✕ goes back to the move) and *Previous/Next mistake*. The **summary** has both players with their avatar, accuracy, "played like" and a table of moves per class (folded at first, so the board and the coach come first; on wide screens at the top of the review, in two halves; on phones under the moves), and **key moments** lists the five biggest swings (blunders, misses, mistakes, brilliant and only moves) to jump to. The engine panel with its three lines stays as before. With analysis off, the page is just the board, the moves and a few numbers about the game. Colour is never the only signal: each badge has its own symbol, a text alternative where it stands alone, and the class is in the move's accessible name ("g4, tabbe").
6. **Your own moves:** with analysis on you can drag a piece, tap a piece and then a square, or tap one of the engine's lines. The game's own next move just steps forward; anything else starts *your own line* branching off the game, which the engine follows. "Previous move" takes back your last move; the ✕ (or stepping through the game) goes back to the game.

**Move classes** (`chess/classify.ts`, pure, unit-tested on real positions). `reviewGame()` judges every move as before and then asks `classifyMove()` for its class; positions without an evaluation (fair play) give the moves into and out of them no class at all. All thresholds are named constants (`CLASSIFY`), in points of the mover's winning chance (lichess's curve):

| Class (nb / en) | Mark | Rule |
|---|---|---|
| Tvunget / Forced | → | the only legal move; never judged |
| Teori / Book | book | from the start of the game, positions named in the opening list (`openings.json`, ≤ 2 unnamed plies between named ones), until the first move that isn't, or that is judged; the coach names the opening |
| Tabbe, Feil, Unøyaktighet / Blunder, Mistake, Inaccuracy | ??, ?, ?! | exactly the review's judgements (30 / 20 / 10 points, allowing mate is a blunder, losing a forced mate a mistake): accuracy, the server's numbers and Improve your game are unchanged |
| Bom / Miss | ✕ | a judged move right after the opponent's *fresh* mistake or blunder (not after a miss), that gives back at least half of what that mistake handed over without ending more than 10 points worse than before it; its judgement stays underneath (Improve your game still sees a mistake or blunder) |
| Briljant / Brilliant | !! | the best move or within 2 points of it that offers at least 2 pawns of material by static exchange (what the opponent can win by its best capture, less what the move took and what was hanging already), when the mover wasn't already ≥ 90 % without it (second-best move) and is ≥ 40 % after it. Not when taking it at once wins as much back elsewhere (a discovered attack: a trick), nor when the game shows it was won straight back (the opponent took and one of the mover's next two moves restored the balance: a fork trick) |
| Eneste trekk / Only move | ! | the best move (or within 1 point) when the second-best would have cost ≥ 20 points and left ≤ 70 %; not a mate, a recapture, or taking material that was simply hanging. Needs the second-best score |
| Beste / Best | ★ | the engine's move, or within 1 point of it (two searches never agree exactly); a slower mate isn't |
| Utmerket / Excellent | thumb | within 2 points |
| Bra / Good | ✓ | anything short of an inaccuracy |

Static exchange is computed with chess.js's legal moves (so pins and x-rays are handled), cheapest attacker first. A bad move's explanation names the piece the opponent's best reply wins ("gir bort løperen") when that reply is a capture that wins material, otherwise the mate or the pawns it cost. The badges are our own (`MoveBadge`: a coloured disc with a white symbol, colours in `moveClass.ts`, each ≥ 3:1 against its symbol, the same in both themes).

**Data.** `PositionEval` has an optional `second` (the second-best move's score, null with one legal move). The server checks and stores it in the same JSON text (no schema change) and ignores it for accuracy. An analysis saved before has none: it still shows, with every class except *only move*, and the summary offers *Analyse again*, which reviews the game on this device (remembered there) and takes only the second-best scores from it where both reviews picked the same best move, so the saved scores, and the accuracy, stay as they were (`withSecond`). Once a device has such a review, it's used without asking. The server's saved review is never replaced (the first save wins, as before).

The review itself (`chess/gameAnalysis.ts`) is shared with "Improve your game", which reviews a batch of games the same way and saves them (§3.9e). Puzzles use no engine.

**Fair play gate.** No engine on a position an online game being played is in (`online.FairPlay`): each active game's current position and the two before it, from the 8th half-move. The server sends them as keys (`GET /api/online/locked-positions`, `chess.PositionKey`: SHA-256 of the piece placement and side to move only, so castling rights, en passant and move order don't matter; `chess/fairPlay.ts` computes the same keys with a small synchronous SHA-256, and both test suites check the same vectors). `useLockedPositions` fetches the list when an engine view opens (`useStockfish`, `useLazyEngine`) and polls it every 15 s into one store; `Engine.evaluate` and `Engine.analyse` refuse a locked position (`EngineWithheld`) before anything is posted to the worker, and `useStockfish`, `analyseGame` and the exercises don't ask about one in the first place. It fails closed: nothing is evaluated until the first list has come, and the engine stays off while it can't be fetched. The review leaves locked positions out (null: "not analysed", no accuracy, not saved or remembered on the device) and fills them in once they're free; saved and remembered reviews are masked the same way when shown. On the server, `GET /api/games/{id}/analysis` returns null for locked positions, a save through one is refused, and "Improve your game" hides mistakes made in or into one. Logging and recording games is never refused. This keeps the app honest; it can't stop someone running another chess program.

Keeping it smooth: the board is a memoized component that only redraws when the position, the last move, the arrow or the selection changes, not on every engine update; the engine panel updates at most every 300 ms and only when the lines actually changed; a search starts 250 ms after the position settles (so stepping quickly through moves doesn't start one per move); the arrow appears from depth 8, when the engine's first choice has stopped jumping around; and the engine rests while the page is hidden. Placeholders keep the panel's height while the engine starts. Measured on a throttled phone profile (6× slower CPU) while stepping through 20 moves: one worker instead of two, and less than half the main-thread blocking of the previous version.

The CSP allows this with `script-src 'self' 'wasm-unsafe-eval'` and `worker-src 'self'`; JavaScript `eval` stays forbidden.

### 4.4a Opening explorer

`/openings` (`OpeningsPage`, loaded lazily) fetches the confirmed games' first 30 half-moves (`GET /api/openings/games`) and builds the explorer in the browser (`chess/explorer.ts`): every game is replayed with chess.js, and each position is keyed by `positionKey()` (a hash of the FEN's pieces, side to move, castling and en passant), so the same position reached by another move order is merged, as on lichess. Each position has the moves played from it with White wins / draws / Black wins and the score (for one player: their wins, draws, losses and score, optionally only as White or Black), and the games that went through it. Openings are named from lichess's CC0 opening list, turned into `chess/openings.json` (≈3 900 positions, ≈50 kB gzipped, loaded as a hashed file only on this page) by `scripts/build-openings.mjs`; a game is named by the last named position it reaches and grouped by family ("Sicilian Defense"), and games without moves count under the name typed when they were logged. The filters and the line are in the URL, so a position can be shared.

### 4.4a2 Rivalry pages

`/rivalry/:a/:b` (`RivalryPage`) shows two players against each other. `GET /api/rivalry/{a}/{b}` (`rivalry` package) loads their confirmed games and `RivalryCalculator` (pure) works out the record overall and by colour, the current and longest winning streak (a draw ends one), the biggest upset (the largest pre-game rating gap the lower-rated player overcame, from `rating_history`) and the three best-played games (highest average accuracy of both players, from saved analyses). The page draws both rating histories on one chart (`RivalryChart`: two stepped lines, a legend and a shared tooltip) from the players' existing stats, and lists every game. Profiles' head-to-head rows and the game page's head-to-head section link here; a picker switches the opponent.

### 4.4b Installable app (PWA)

`public/manifest.webmanifest` (standalone, icons incl. a maskable one, shortcuts to Live, Log game and TV) and the Apple meta tags in `index.html` let people add Trafonsjakk to the home screen of a phone or tablet, where it opens without the browser bar. `public/sw.js` is deliberately minimal: it caches nothing but an offline page, so every deploy shows up immediately. It also shows push notifications (§3.9c). It's registered only in production builds. `useWakeLock` keeps the screen on during a live game and on the TV (Screen Wake Lock API; quietly does nothing where unsupported).

### 4.4c Error alerts (optional)

With `VITE_SENTRY_DSN` set at build time, `lib/errorReporting.ts` loads Sentry (in its own chunk, only then) and reports crashes in the browser plus any `500` from the API, since the API itself has no error alerts. No user data, IP, cookies, headers, bodies or URL query strings are sent (reset tokens and invite codes travel in query strings). Without the variable nothing is loaded.

### 4.5 Visual language: the Trafon facade

The look is drawn from the Trafon building, a red-painted two-storey facade, without any logos of the organisations that use it: a clean, full red as the frame of every page, bold headlines, and flat white panels inside.

| Token | Light | Dark | Used for |
|---|---|---|---|
| `page` / `surface` / `raised` | `#F7F5F4` / `#FFFFFF` / `#F1EDEB` | `#161213` / `#1F1A1B` / `#2C2526` | background, panels, tracks and tiles (warm greys) |
| `ink` / `muted` / `faint` | `#211A1A` / `#5F5553` / `#6B605E` | `#F6F0EE` / `#BFB2B0` / `#AB9D9B` | text |
| `brand` | `#CD1720` | `#D2222A` | **fills** behind white text: the main button, the winner's step, badges |
| `accent` | `#BD121A` | `#FF7F78` | red **text**, links, the chosen tab, chart line, focus ring |
| `accent-soft` | `#FDEAE7` | `#3A2022` | what is yours or waits for you: "your move", the rating card, your row in a table |
| `win` / `loss` / `draw` | green / red / grey | lighter variants | results, rating changes |
| `gold` | `#80590B` | `#E3B75C` | "waiting for confirmation", upsets, awards |
| `.on-red` | `#C4121A` | `#A00F16` | the red frame: sidebar, phone top bar, a tournament's winner |

- **The frame carries the red; the content stays calm.** Inside a page, red marks what to press, what is chosen and what is yours. No patterns, textures or gradients.
- **`.on-red`** (`index.css`) turns the colour tokens around for everything inside it (`bg-brand text-on-accent` becomes red on white), so ordinary components work there without variants.
- **Edges, not shadows:** panels have a 1 px line, a 10 px radius and almost no shadow; controls 7 px. Real shadows are for things that float (menus, dialogs, a card under the pointer).
- **Type:** Schibsted Grotesk (drawn for Norwegian newspapers, one variable file) for everything; headings by size and weight. Tabular figures only through `tabular-nums`, where numbers stand under each other or change in place; its full stop, comma and colon come from a tiny subset (`src/assets/fonts`), because the typeface makes them as wide as a figure there. Results always use scoresheet notation (1–0, ½–½, 0–1), which is the same in both languages.
- **Boards** all use `BOARD_LOOK` (`components/chess/boardStyle.ts`), whose colours are CSS variables: red by default, or slate, wood or green (Settings → Board colours, `lib/boardColour`, remembered per device). Gold marks the last move, and a king in check burns red.
- **Avatars** are initials on a disc, one of seven fixed tones chosen from the username (always pass `seed`), the same in both themes.
- **Illustration:** `TrafonFacade` is a hand-drawn SVG of the building, on the home page (its windows are lit in the evening), the login page, the error pages and in "Årets sjakk". The logo is a pawn in one of its arched windows.
- **"Årets sjakk"** story cards keep their own louder look and **fixed** colours (`year/wrapped.css`), so a card looks the same in light and dark mode and in the shared image; its big number is sized in container units.
- **Contrast:** `brand` and `accent` are split so red text stays readable on dark backgrounds. Every text/background pair was measured to be at least 4.5:1 (large text 3:1) on every page in both themes.
- **Motion:** one token set (100–400 ms, Material 3 easings) and a few primitives (`tap`, `lift`, `row`): buttons and cards press in, pages cross-fade through the View Transitions API, navigation indicators slide, dialogs and toasts animate in and out, ratings count to new values, and `prefers-reduced-motion` turns it all off. See [DESIGN.md](DESIGN.md).
- **Themes:** light by default; dark is tuned separately (Settings → Appearance), remembered per device.

### 4.5a How every page behaves (UX conventions)

The same things work the same way on every page, so people learn them once:

- **Page states** (`components/feedback/PageState`): everything that loads goes through `QueryState` (a list inside a panel) or `queryFallback` (a whole page, as an early return). Loading shows a skeleton shaped like what's coming (`SkeletonRows`, `DetailSkeleton`, `GameSkeleton`, `BoardSkeleton`), never a spinner and never an empty list; an error shows `ErrorNotice` (what happened + Try again), a 404 the `NotFoundPage`; nothing to show is an `EmptyState` (icon, one sentence, the action that fills it). A failed background refetch keeps the data on screen.
- **Page titles** (`lib/usePageTitle`, WCAG 2.4.2): every page names itself in the tab, matching its `<h1>`. `lib/documentTitle` composes the parts: waiting count, a page's prefix, the page's name, the site: "(2) Ditt trekk · Alice mot Bob · Trafonsjakk". Pass null while the name is loading.
- **Back links** (`components/feedback/BackLink`): every detail page (game, tournament, new tournament, online and live game, rivalry) has "‹ List" at the top left, to the list it belongs to. On a phone the online game shows only the chevron so the board stays first.
- **Mutations:** the button that was pressed shows its spinner (`Button loading`); success is a toast (or the page changing, like the board opening); failure is a toast with the translated reason, or, for a field, an inline message. Where the result is predictable (a challenge declined or withdrawn, an invite code revoked) the change shows at once with `api/optimistic` and is rolled back on error. Irreversible actions (resign, delete account, cancel a tournament) are confirmed in a `Dialog`; Esc closes it and focus returns to the button that opened it.
- **Forms:** every field has a label through `Field` (which wires `aria-invalid` and `aria-describedby`). Checks run on submit for all fields, on leaving a field for that field, and while typing only to remove a message once it's fixed. After a failed submit `lib/useFocusInvalid` focuses the first invalid field (opening a collapsed `<details>`) and scrolls it into view. Server errors about a field (a wrong current password) are shown at that field, not in a toast. Buttons stay enabled and explain, rather than being greyed out without a reason; the exception is "Save" when nothing has changed. Inputs say what they are (`type`, `autocomplete`, `inputmode`); password forms include a hidden username so password managers update the right entry. Everything typed is kept when sending fails.
- **Boards:** every board has a `BoardGrid` over it, for the keyboard and screen readers: one Tab stop, the arrow keys go from square to square, Enter or Space chooses a piece and then its square, Esc takes the choice back, and each square says what stands on it ("e4, hvit bonde, siste trekk"). The drawn board underneath is `aria-hidden` and its pieces are out of the Tab order. On the boards you play on, each move is read out (`MoveAnnouncer`).
- **Words:** one term per concept (nb: *parti*, *utfordring*, *nettparti*, *nettrating*, *på nett*, *registrere* a result, *bekrefte*/*bestride*), sentence case, buttons are verbs, and a toast uses the button's verb ("Trekk tilbake" → "Utfordringen er trukket tilbake.").

### 4.6 Languages (i18n)

- `i18n/en.ts` defines every UI string; `i18n/nb.ts` is typed as `Dict = typeof en`, so **the build fails if Norwegian is missing a key or has a different function signature**. Strings that need values are functions (`games: (n) => …`) and handle plurals.
- `useI18n()` returns `t` (the dictionary for the current language), `f` (locale-aware formatters: `nb-NO`/`en-GB` dates, relative times like "for 4 timer siden", `60 %` vs `60%`) and `setLang`.
- **Default is Norwegian (bokmål)**; the choice is stored in `localStorage` and sets `<html lang>`. The switch is in the sidebar, the mobile account menu, the login/register pages and Settings.
- **Server errors are translated too.** Every API error carries a stable `code` (e.g. `invite.invalid`) and optional `params`; `useErrorText()` maps it to the current language, falling back to a generic message. Validation errors include per-field constraint codes (`NotBlank`, `Size`, …).
- Round names (Finale/Final, Semifinaler/Semifinals) are computed client-side from the round number and format.
- **Guard rails:** `npm run check:i18n` (run in CI) deep-compares the `en` and `nb` keys, including the error-code tables, and scans every component for hard-coded user-facing text (JSX text, `aria-label`/`title`/`placeholder`/`label`/`hint` attributes, toast messages).

**Adding a string:** add the key to `en.ts`, then to `nb.ts` (TypeScript will tell you if you forget), and use it as `t.section.key`.

---

## 5. Request flow examples

**Log → confirm → ratings → tournament**

```mermaid
sequenceDiagram
    participant A as Alice (SPA)
    participant API
    participant DB
    participant B as Bob (SPA)
    A->>API: POST /api/games {white: alice, black: bob, result: WHITE_WIN, matchId: 12}
    API->>DB: insert game (PENDING)
    API-->>A: 201 Created
    B->>API: GET /api/games/pending
    API-->>B: [game #88 waiting for you]
    B->>API: POST /api/games/88/confirm
    API->>DB: status=CONFIRMED
    API->>API: RatingService.recomputeAll() (advisory lock)
    API->>API: TournamentService.reevaluateMatch(12) → winner advances
    API-->>B: 200 {game, ratingChange}
```
