# REST API

Base path: `/api`. JSON in and out. Authentication is via the `tf_at` HttpOnly cookie set by login/register/refresh.

**Who may call what.** Every endpoint needs a logged-in member (otherwise 401 `auth.not_logged_in`), except `GET /auth/csrf`, `POST /auth/login`, `/auth/register`, `/auth/refresh`, `/auth/logout`, `/auth/password-reset`, `/auth/password-reset/check` and `GET /actuator/health`. Everything under `/admin/**` needs the `ADMIN` role (403 `forbidden`). Finer rules (only the players, only the author, …) are given per endpoint.

**Every state-changing request** (`POST`, `PUT`, `PATCH`, `DELETE`) must send the header `X-XSRF-TOKEN` with the value of the `XSRF-TOKEN` cookie. Call `GET /api/auth/csrf` once on page load to obtain it. The token stays the same from request to request; it is replaced on login, registration and password reset, and deleted on logout (the next `GET /auth/csrf` makes a new one). The frontend client in `frontend/src/api/client.ts` does all this automatically, and retries a write once with the current token if it was refused with `csrf` (another tab logged in, say).

Errors use `application/problem+json` (RFC 7807) and always include a stable **`code`** that the frontend translates (Norwegian/English). Some codes carry **`params`** for the message:

```json
{ "status": 409, "detail": "Need at least 3 players to start", "code": "tournament.min_players", "params": { "min": 3 } }
```

Validation errors use `code: "validation"` with `errors` (field → English message) and `errorCodes` (field → constraint: `NotBlank`, `NotNull`, `Size`, `Pattern`, `PlainText`). `PlainText` means the text contains control characters (tabs and line breaks are fine).

The full list of codes and their Norwegian/English texts lives in `frontend/src/i18n/en.ts` / `nb.ts` under `errors.codes`. Generic codes: `conflict`, `concurrent_change`, `forbidden`, `server_error`, `server.unavailable`, `validation`, `request.malformed` (body missing, not valid JSON for the endpoint, or a bad path/query value), `request.rejected`, `not_found`, `method_not_allowed`, `not_acceptable`, `unsupported_media_type`, `request.too_large`, and from the security layer `auth.not_logged_in` (401), `forbidden` and `csrf` (403). A frontend test (`backendCodes.test.ts`) scans the backend source and fails if any code lacks a Norwegian or English text.

| Status | Meaning |
|---|---|
| 204 | Success without a body; also `GET /online/games/{id}?since=` when nothing has changed |
| 400 | Validation failed / malformed body |
| 401 | Not logged in, access token expired, or the account changed since the token was issued (disabled, or role changed). The client should call `/auth/refresh` once and retry. Only a 401 from `/auth/refresh` means the session is over; on any other failure (503, no connection) keep the session and try again later. |
| 403 | Logged in but not allowed (`forbidden`), or missing/invalid CSRF header (`csrf`) |
| 404 | Not found |
| 409 | State conflict (e.g. game already confirmed, bracket already advanced) |
| 413 | Request body over 128 KB (`request.too_large`) |
| 429 | Too many attempts (login lockout, rate limit, chat messages sent too fast). `Retry-After` header is set. |
| 500 | A bug (`server_error`). The body has a **`ref`**, a six-character error code like `K7Q2MX` that is also in the server log next to the stack trace, so a report that quotes it finds the right line. Nothing else about the failure is sent. |
| 502 | Only `POST /admin/chat/test`: Google Chat didn't accept the message (`chat.failed`). |
| 503 | The database isn't answering, usually Neon waking up (`server.unavailable`). `Retry-After: 10`; try again shortly. |

Errors that happen outside the controllers (in a security filter, for example) get the same shape: `/error` answers with problem JSON too, and opening `/error` directly is a plain `404 not_found`.

```json
{ "status": 500, "title": "Internal Server Error", "detail": "Something went wrong on our side. Reference: K7Q2MX", "code": "server_error", "ref": "K7Q2MX" }
```

## Common shapes

```ts
PlayerRef   { id, username, realName, rating, rd, provisional }
GameDto     { id, white: PlayerRef, black: PlayerRef, result: "WHITE_WIN"|"BLACK_WIN"|"DRAW",
              status: "PENDING"|"CONFIRMED"|"DISPUTED"|"VOIDED", playedAt, createdAt,
              reportedBy: PlayerRef, confirmedBy: PlayerRef|null, confirmedAt, autoConfirmAt,
              opening, eco, notes, moves, disputeReason,
              tournament: { id, name, matchId, round } | null,
              ratingChange: { white: {before, after}, black: {before, after} } | null,
              canConfirm, canDispute, canWithdraw }
Page<T>     { content: T[], page, size, totalElements, totalPages }
```

## Auth

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/auth/csrf` | – | 204, sets `XSRF-TOKEN` cookie |
| POST | `/auth/register` | `{ username, realName, password, inviteCode }` | 201 `Me`, sets cookies and a new CSRF token. 400 `invite.invalid` (checked before the username), 409 `auth.username_taken`, 429 `auth.too_many_signups`. |
| POST | `/auth/login` | `{ username, password }` | 200 `Me`, sets cookies and a new CSRF token. 401 `auth.bad_credentials`, 403 `auth.account_disabled` (right password only), 429 `auth.locked`. |
| POST | `/auth/refresh` | – (uses `tf_rt` cookie) | 204, rotates cookies (the CSRF token stays). 401 `auth.session_expired` (cookies cleared), or `auth.refresh_raced` when another tab rotated the same token within 20 s (cookies kept; just retry). |
| POST | `/auth/logout` | – | 204, clears cookies and the CSRF cookie, revokes refresh token |
| GET | `/auth/me` | – | `Me` = `PlayerRef + { role, ratedGames }` |
| POST | `/auth/password-reset/check` | `{ token }` | `{ username, realName, expiresAt }`, or 400 `reset.invalid` |
| POST | `/auth/password-reset` | `{ token, newPassword }` | 200 `Me`, sets cookies and a new CSRF token (400 `reset.invalid`). Uses up the link, ends all other sessions of that person, clears a login lockout. |

Rules: `username` `^[A-Za-z0-9_]{3,20}$` (unique, case-insensitive) · `realName` 1–60 chars · `password` 10–72 bytes.

## Users

| Method | Path | Notes |
|---|---|---|
| GET | `/users` | All active players (for pickers) → `PlayerRef[]` |
| GET | `/users/{username}` | `Profile` = `PlayerRef + { role, rank, memberSince, ratedGames, peakRating }` |
| GET | `/users/{username}/stats` | Statistics dashboard payload (see below) |
| PATCH | `/users/me` | `{ realName }` |
| POST | `/users/me/password` | `{ currentPassword, newPassword }`, signs out other sessions. Wrong guesses count toward the login lockout. |
| GET | `/users/me/export` | Everything stored about you as JSON (`Content-Disposition: attachment`): `exportedAt`, `account`, `games`, `ratingHistory`, `comments`, `commentLikes`, `kudosGiven`, `monthlyAwards`, `tournaments`, `liveGames`, `onlineGames`, `onlineChat` (your messages), `puzzleRating`, `puzzleAttempts`, `puzzleRushRuns`, `improveAttempts`, `pushSubscriptions` (the push service addresses, not the keys), `onlineChallenges`, `invitesCreated`. No password hash, and nothing others wrote. |
| POST | `/users/me/delete` | `{ password }` → 204 and logged out. Removes the person and keeps their games: the name becomes "Slettet spiller", the username `deleted_<id>`, the password can never match; comments, likes, kudos, online chat messages, the puzzle rating, puzzle tries and Rush runs (so they leave the puzzle leaderboards), "Improve your game" tries, push subscriptions, open password links and unused invite codes go (a comment others replied to keeps its place without text); their live games stop, their online games are cancelled without a result, their challenges withdrawn and all sessions ended. They leave tournaments that haven't started and are withdrawn from online tournaments being played (the opponent wins the game they were in, see `/tournaments/{id}/withdraw`). Wrong passwords count toward the login lockout (`auth.wrong_current_password`, then `auth.locked`). The only admin can't (`account.last_admin`). |

`Stats`:

```ts
{ player: Profile,
  totals: { games, wins, draws, losses, winRate, scorePct },
  white: ColorStats, black: ColorStats, favoriteColor: "WHITE"|"BLACK"|null,
  streaks: { longestWin, longestLoss, longestUnbeaten, current: { type: "WIN"|"LOSS"|"DRAW"|null, length } },
  ratingHistory: { date, rating, rd, gameId, opponent, result }[],
  peakRating, lowestRating,
  headToHead: { opponent: PlayerRef, games, wins, draws, losses, scorePct, lastPlayedAt }[],
  nemesis: { opponent, losses } | null, favoriteVictim: { opponent, wins } | null,
  bestWin: { gameId, opponent, opponentRating, playedAt } | null,
  favoriteOpening: { name, games, scorePct } | null,
  recentForm: ("W"|"D"|"L")[],            // newest first, max 10
  activity: { month: "YYYY-MM", games }[], // last 12 months
  tournamentWins }
```

## Invites

| Method | Path | Notes |
|---|---|---|
| GET | `/invites` | Your codes (admins: everyone's), without the code itself: `{ id, createdBy, createdAt, expiresAt, maxUses, useCount, uses: { player, usedAt }[], status }` |
| POST | `/invites` | Optional body `{ maxUses?, validHours? }` → `{ id, code, expiresAt, maxUses }`. **The code is only shown once.** Members: one person, at most 168 hours (default), max 5 active codes. Admins: `maxUses` 1–500 and up to 2160 hours (90 days). |
| DELETE | `/invites/{id}` | Revoke (owner or admin). People who already joined keep their accounts. |

A code is `ACTIVE` until it's used `maxUses` times (`USED`), expires or is revoked. Simultaneous sign-ups are counted one at a time, so a code never lets in more than `maxUses` people.

## Games

| Method | Path | Notes |
|---|---|---|
| GET | `/games?player=&status=&page=&size=` | Newest first. `status` defaults to all except `VOIDED`. |
| GET | `/games/pending` | Games waiting for **your** confirmation |
| GET | `/games/{id}` | |
| POST | `/games` | `{ whiteId, blackId, result, playedAt, opening?, eco?, notes?, moves?, matchId? }` → 201. You must be one of the players (or an admin). |
| POST | `/games/{id}/confirm` | Opponent (or either player if an admin logged it) |
| POST | `/games/{id}/dispute` | `{ reason }` (5–500 chars) |
| POST | `/games/{id}/withdraw` | Reporter, while `PENDING` |
| PATCH | `/games/{id}/moves` | `{ moves }` (PGN/SAN, up to 20 000 chars; blank clears). Either player or an admin, any status except `VOIDED`. Doesn't touch ratings. Not for online games (`game.online_moves`, 409): their moves are what was played. |
| GET | `/games/{id}/context` | `{ expected: { white, black }, upset, meeting, headToHead: { games, whiteWins, draws, blackWins, firstPlayedAt }, recent: { id, playedAt, whiteId, result }[] }`. See below. |
| GET | `/games/{id}/comments` | Threads, oldest first: `{ id, parentId, author, replyTo, body, createdAt, editedAt, deleted, likeCount, likedByMe, likedBy, canEdit, canDelete, canLike, replies }[]`. `replies` holds the thread's answers, oldest first (one level, like Facebook). |
| POST | `/games/{id}/comments` | `{ body, parentId? }` (1–1000 chars) → 201. Not on voided games. With `parentId` it's a reply: answering a reply files it under the same thread, and `replyTo` is the person you answered. |
| PATCH | `/games/{id}/comments/{commentId}` | `{ body }`. Author only. |
| DELETE | `/games/{id}/comments/{commentId}` | Author or admin → 204. A first comment that has replies is kept as `deleted: true` (no author, no text, no likes) so the thread still makes sense; it disappears with its last reply. |
| PUT | `/games/{id}/comments/{commentId}/like` | Like (idempotent) → `{ likeCount, likedByMe, likedBy }`. Not your own comment (`comment.own_like`). |
| DELETE | `/games/{id}/comments/{commentId}/like` | Remove your like (idempotent) → same shape |
| GET | `/games/{id}/kudos` | `{ count, givenByMe, givers: PlayerRef[] }` |
| PUT | `/games/{id}/kudos` | Give kudos (idempotent). Not on your own game (`kudos.own_game`), only once confirmed (`kudos.not_confirmed`). |
| DELETE | `/games/{id}/kudos` | Take it back (idempotent) |

Every game also carries `canEditMoves`, `commentCount`, `kudosCount`, `kudosGivenByMe`, `canGiveKudos`, `mode` (`OTB` or `ONLINE`) and `timeControl` (`"10+5"`, `"3d"`; null over the board). For an online game the players' `rating` is their online rating.

**Game context.** `expected` is each side's Glicko-2 expected score, from the ratings just before the game (the rating history) once it's confirmed, otherwise from current ratings; `black = 1 − white`. `upset` is true for a confirmed decisive game whose winner had an expected score below 0.35. `headToHead` counts the confirmed games between the two, with wins seen from this game's sides; `meeting` is this game's number among them (null if it isn't confirmed). `recent` is up to five of their other confirmed games, newest first.

Moves of over-the-board games are checked for legality in the app (chess.js) before they're sent; the server stores them as text. (Online games are different: the server checks every move, see Online play.) Engine analysis (Stockfish) runs in the browser; only the finished review of a game is saved on the server (see Engine analysis below).

## Leaderboard

`GET /leaderboard?pool=` → `{ rank, player: PlayerRef, games, wins, draws, losses, lastPlayedAt, trend }[]`. `trend` is the rating change over the player's last 5 games. Players with at least 5 games in the pool are ranked by rating, even while their rating is still provisional (`?`); players with fewer games are listed after them, with `rank: null`. Profiles show the same rank. `pool` is `OTB` (default: over the board, counting only those games) or `ONLINE` (the online rating and online games; only players who have played a rated online game). Anything else is `request.malformed`.

Profiles (`GET /users/{username}`) add `online: { rating, rd, provisional, games, peak, rank }`; statistics add `onlineRatingHistory` (the same points as `ratingHistory`, for the online rating) and `onlineStartRating` (where that line starts). `ratingHistory`, `peakRating` and `lowestRating` are over the board.

## Monthly awards ("Månedens spiller")

| Method | Path | Notes |
|---|---|---|
| GET | `/awards/race?month=` | Standings for a month (`YYYY-MM`, default this month) → `AwardRace`. Months from 2000-01 up to this month; anything else is 400 `award.bad_month`. |
| GET | `/awards?player=` | Awards that were won, newest first (player of the month, then most active, then most accurate within a month) → `Award[]`. With `player` (a username), only theirs; unknown player → 404 `player.not_found`. |

```ts
AwardRace     { month: "2026-11", status: "LIVE"|"DECIDING"|"DECIDED", endsAt, decidesAt, minGames,
                playerOfMonth: AwardCategory, mostActive: AwardCategory, mostAccurate: AccuracyCategory }
AccuracyCategory { winner: Award | null, standings: { player: PlayerRef, games, accuracy, qualified }[] }  // max 20
AwardCategory { winner: Award | null,            // set once the month is DECIDED and someone qualified
                standings: AwardStanding[] }      // everyone who played, best first (max 20)
AwardStanding { player: PlayerRef, games, wins, draws, losses, points, expected, overExpected, ratingChange, qualified }
Award         { month, kind: "PLAYER_OF_MONTH"|"MOST_ACTIVE"|"MOST_ACCURATE", player: PlayerRef, games, points,
                expected, overExpected, ratingChange,
                accuracy,        // MOST_ACCURATE only (then `games` counts analysed games); otherwise null
                decidedAt }
```

**The rules.** Only confirmed games count, and months follow Norwegian time (`app.awards.zone`, `Europe/Oslo`).

- **Player of the month** has the most points over expectation: for each game, the score (1, ½, 0) minus the expected score from Glicko-2 at both players' ratings before the game (as on the game page). Beating a stronger player is worth more; playing more helps only if you play well. Over all players the total is zero. You need at least `minGames` (3) games and a positive total. Ties: more games, then the bigger rating gain, then the older account.
- **Most active** played the most games (at least `minGames`). Ties: more points over expectation, then the older account.
- **Most accurate** has the highest average accuracy over the month's *analysed* games (see Engine analysis below), counting only games where they made at least 10 moves; at least `minGames` such games. Ties: more games, then the older account. A game analysed after its month was decided doesn't change that month's winner.

A month is `LIVE` until it ends, `DECIDING` for `app.awards.decide-after` (3 days, so late confirmations count), then `DECIDED`: the winners are stored once in `monthly_awards` and never change, even if an old game is corrected later. The standings for a decided month are still computed live. Deciding runs every hour, on startup and before every awards read, and is safe to run in parallel.

## Engine analysis

Stockfish runs in the browser. The first person to analyse a game saves the evaluation of every position here, so everyone else gets the review at once and the server can keep accuracy statistics.

| Method | Path | Notes |
|---|---|---|
| GET | `/games/{id}/analysis` | → `Analysis`. 404 `analysis.not_found` if nobody has analysed it (or its moves have changed since). The evaluation of a position an online game being played is in is left out (`null` in its place; see Fair play under Online play). |
| POST | `/games/{id}/analysis` | `{ depth, evals: Eval[] }` → `Analysis`. Saves it unless the game already has one, and returns the one that's kept (the first wins; 200 either way). `evals` needs one entry per position (the start and after every move, counted from the move text as the website reads it): 400 `analysis.wrong_length`. Each score is either `{cp}` (±100 000) or `{mate: 0–500, by: "w"|"b"}`, `best` is a UCI move or null, `second` (optional) is a score of the same shape or null, `depth` 1–99: otherwise 400 `analysis.invalid`. No moves: 409 `analysis.no_moves`. A game that goes through a position an online game being played is in: 409 `analysis.position_in_play` (a browser that plays fair can't have evaluated it; save once that game is over). The server computes the accuracies itself. |
| GET | `/users/{username}/accuracy` | → `PlayerAccuracy`: confirmed, analysed games where the player made at least 10 moves. |
| GET | `/analysis/calibration` | → `Calibration`: "played like" fitted to the group's own ratings. |
| DELETE | `/admin/games/{id}/analysis` | Admin: forget a game's analysis (the next person to analyse it saves a new one) → 204. |

```ts
Eval            { score: { cp } | { mate, by: "w"|"b" },   // from White's side; only the fields that apply
                  best: "e2e4" | null,                     // the engine's move in that position
                  second?: { cp } | { mate, by } }         // the second-best move's score (MultiPV 2), for "only move"
Analysis        { gameId, depth, evals: (Eval | null)[], white: { moves, accuracy }, black: { moves, accuracy }, analysedAt }  // null: withheld (fair play)
PlayerAccuracy  { games, average: number | null, best: GameAccuracy | null, recent: GameAccuracy[] }  // recent: last 30, oldest first
GameAccuracy    { gameId, accuracy, colour: "WHITE"|"BLACK", result, opponent: PlayerRef, playedAt }
Calibration     { samples, minSamples: 30, intercept: number | null, slope: number | null, low: number | null, high: number | null }
```

`second` is stored as sent and returned only where there is one: it's absent in analyses saved before the website asked for it and where the position had a single legal move (no schema change: the evaluations are kept as JSON text). It never affects accuracy, which only uses `score`. Accuracy is lichess's *game accuracy* (0–100), the same formula as the website. Changing a game's moves deletes its analysis. `Calibration` is a least-squares fit of each player's rating before the game on their accuracy in it, over analysed confirmed games with at least 10 of their moves; `low` and `high` are the lowest and highest rating among the samples; the website keeps an estimate between them, so a near-perfect game never reads as stronger than anyone in the group. All four stay null until there are `minSamples` samples and higher accuracy actually goes with a higher rating.

## Improve your game

The caller's own mistakes and blunders in their confirmed games that have an analysis (for the moves as they are now), as positions to find the engine's move in. Judged exactly as the website's game review: the mover's winning chance drops by 30+ points (blunder) or 20+ (mistake); allowing a forced mate is a blunder; losing a forced mate is at least a mistake unless still 90 %+ winning; the engine's own move never counts. Inaccuracies and positions without an engine move are left out, and so, while it's being played, is a mistake made in or into a position an online game is in (fair play).

| Method | Path | Notes |
|---|---|---|
| GET | `/improve` | → `ImproveOverview`. |
| POST | `/improve/{gameId}/{ply}/attempt` | `{ solved: boolean }` → the updated `Mistake`. 404 `improve.not_found` unless that is one of the caller's own mistakes; 400 `improve.invalid` without `solved`. |

```ts
Mistake         { gameId, ply,                       // 1 = White's first move
                  fen, lastMove: "e2e4" | null,      // the position before the move (caller to move), the move before it
                  colour: "WHITE"|"BLACK", judgement: "MISTAKE"|"BLUNDER",
                  played: { uci, san }, best: { uci, san },
                  winBefore, winAfter,               // the caller's winning chance (0–100) with the engine's move and after theirs
                  opponent: PlayerRef, playedAt, attempts, solved }   // solved: found the move at least once
ImproveOverview { mistakes: Mistake[],               // unsolved first, then most recent game, then ply; at most 200
                  analysedGames,                     // confirmed games with a current analysis
                  unanalysed: { gameId, playedAt, opponent: PlayerRef, colour }[] }  // with moves, no analysis: most recent 20
```

Tries are kept per move text: after a game's moves change, earlier tries no longer count.

## Rivalries

| Method | Path | Notes |
|---|---|---|
| GET | `/rivalry/{a}/{b}` | Two players (usernames) against each other, from `a`'s side, confirmed games only → `Rivalry`. Unknown player → 404 `player.not_found`; the same twice → 400 `rivalry.same_player`. |

```ts
Rivalry       { a: PlayerRef, b: PlayerRef, overall: Record, aAsWhite: Record, aAsBlack: Record,
                currentStreak: Streak, longestStreak: Streak,     // wins in a row; a draw ends a streak
                biggestUpset: { gameId, winner: "A"|"B", gap, playedAt } | null,   // rating gap before the game
                bestGames: { gameId, playedAt, aAccuracy, bAccuracy, average }[], // analysed games, best 3
                games: Game[] }                                   // newest first
Record        { games, aWins, draws, bWins, aPoints }
Streak        { side: "A"|"B"|null, length }
```

The rating histories for the chart come from each player's `/users/{username}/stats`.

## Opening explorer

| Method | Path | Notes |
|---|---|---|
| GET | `/openings/games?player=` | Confirmed games that have moves or a typed opening name, newest first → `OpeningGame[]`. With `player` (a username), only theirs; unknown → 404 `player.not_found`. |

```ts
OpeningGame { id, white: PlayerRef, black: PlayerRef, result, playedAt,
              opening: string | null,   // as typed when the game was logged
              moves: string | null }    // the first 30 half-moves as SAN, space-separated (comments, numbers etc. removed)
```

The website builds the move tree and names the openings itself (chess.js and the opening list are already there).

## Push notifications

Optional: on when the server has a VAPID key pair (`PUSH_VAPID_PUBLIC_KEY`, `PUSH_VAPID_PRIVATE_KEY`). When a game is logged and waits for confirmation, the players who have to confirm it get a notification on every browser they turned notifications on in (the tag `confirm-<id>`, tapping it opens `/games/<id>`). Online play adds two: a member who is challenged (`challenge-<id>`, opens `/play`), and in daily games the player whose move it is (`move-<id>`, opens `/play/<id>`; a newer move replaces it), and the same player again when they have less than 6 hours left ("Under 6 timer igjen på trekket mot …", same tag, sent by the server's minute sweep; see DEPLOYMENT.md, *Daily-game reminders*). Clock games send none per move: they're played with the page open.

| Method | Path | Notes |
|---|---|---|
| GET | `/push/key` | `{ publicKey }`: the VAPID public key for `pushManager.subscribe`; null when push is off. |
| POST | `/push/subscriptions` | `{ endpoint, keys: { p256dh, auth } }` (the browser's `PushSubscription.toJSON()`) → 204. Adds this browser for the logged-in member (or moves it from whoever had it). Only the big push services' addresses are accepted: 400 `push.bad_endpoint`; bad keys: 400 `push.bad_keys`; push off: 409 `push.not_configured`. At most 10 per member (the oldest go). |
| POST | `/push/subscriptions/remove` | `{ endpoint }` → 204. Turns it off for this member (someone else's browser is left alone). |
| POST | `/push/status` | `{ endpoint }` → `{ subscribed }`: whether this browser gets this member's notifications. |
| POST | `/push/test` | Sends a test to the member's own browsers and waits → `{ sent }` (how many the push services accepted). 409 `push.not_subscribed` without any. |

## Year in review ("Årets sjakk")

| Method | Path | Notes |
|---|---|---|
| GET | `/year/{year}` | The group's year → `GroupYear` |
| GET | `/year/{year}/players/{username}` | One player's year → `PlayerYear`. Unknown player → 404 `player.not_found`. |

`year` is 2000 up to the current year (otherwise 400 `year.bad_year`; not a number → 400 `request.malformed`). A year runs from 1 January to 31 December in Norwegian time and only confirmed games count. `complete` is false while the year is still going. Ratings are whole numbers; `expected` is the winner's Glicko-2 expected score (0–1) before the game, from the rating history.

```ts
PlayerYear { year, complete, player: PlayerRef, games, wins, draws, losses, points,
             ratingStart, ratingEnd, ratingPeak,                 // null when games is 0
             ratingByMonth: { month: "YYYY-MM", rating }[],      // rating at the end of each month played
             bestMonth: { month, games, wins, draws, losses, overExpected, ratingChange } | null,
             biggestUpset: Upset | null,                         // the win with the lowest expected score
             rival: { opponent: PlayerRef, games, wins, draws, losses } | null,
             longestWinStreak: Streak | null, favoriteOpening: { name, games, scorePct } | null,
             busiestWeekday: { day /* 1 = Monday */, games } | null, monthsActive,
             mostKudos: BuzzGame | null, gamesWithMoves, rankByGames, players,
             awards: { month, kind: "PLAYER_OF_MONTH"|"MOST_ACTIVE" }[],
             onlineGames, underdogWins /* wins at an expected score of 0.45 or less */,
             quickWins /* wins in 25 moves or fewer */, bounceBacks /* wins straight after a loss */,
             movesPlayed, averageGameLength /* moves per game with moves recorded */ | null,
             accuracy: { games, average, best: { gameId, playedAt, opponent, accuracy, score } | null } | null,  // saved analyses
             puzzles: { attempted, solved, rating | null, rushBest: { mode, score } | null } | null }  // distinct puzzles
GroupYear  { year, complete, games, players, whiteWins, draws, blackWins, gamesWithMoves, kudos, comments,
             busiestMonth: { month, games } | null, busiestWeekday: { day, games } | null,
             gameOfTheYear: BuzzGame | null,                     // most kudos + comments
             giantKiller: Upset | null,                          // the lowest-odds win of the year (below 0.5)
             awardLeaders: { player, playerOfMonth, mostActive }[],   // top 5
             mostGames: { player, games }[], climbers: { player, change, start, end }[],  // top 3
             longestWinStreak: Streak | null,
             topRivalry: { a, b, games, aWins, draws, bWins } | null,  // a has at least as many wins as b
             onlineGames, plies, topOpening: { name, games, scorePct } | null,
             bestAccuracy: { gameId, playedAt, player, opponent, accuracy } | null,
             puzzlesSolved /* distinct puzzles per player */, topSolver: { player, games /* puzzles */ } | null }
Upset    { gameId, playedAt, winner: PlayerRef, loser: PlayerRef, expected, winnerRating, loserRating,
           winnerWhite, fen | null, lastMove | null }  // the final position, when the moves were recorded
Streak   { player: PlayerRef, length, from, to }
BuzzGame { game: { id, white, black, result, playedAt }, kudos, comments }
```

How the highlights are chosen:

- **Best month:** the most points over expectation (as for player of the month) among months with at least two games; ties go to more games, then the bigger rating gain.
- **Rival:** the opponent played most; ties go to the closest record, then the most recent game.
- **Favourite opening:** the opening name entered most often (ignoring case and spaces); null if no openings were entered. Openings and moves are optional, so the review never depends on them.
- **Climbers:** rating gain over the year, for players with at least 3 games that year.
- **Rivalry of the year:** the pair who met most (at least twice); ties go to the closest record.
- **Puzzles:** each puzzle counts once however many times it was tried; the top solver is among active players.
- **Chess personality** (worked out in the browser, `components/year/wrapped.ts`, from 5 games): the first rule that fits of Giant Slayer, Comeback Kid, Attacker, Wall, Marathoner, Online Warrior, Dominator, Regular and All-Rounder.

## Live games

A game being played right now. A player (or an admin) records it on a phone: every save sends the whole move text plus the `version` the phone last saw, and a save on an older version is refused, so two phones can't overwrite each other. Everyone else follows by polling. Recording moves is optional. Finishing logs an ordinary game (played when the live game started, with the moves if any) that the opponent confirms as usual. A live game nobody has saved for 6 hours is treated as abandoned.

`LiveGame`: `{ id, white, black, status: "LIVE"|"FINISHED"|"ABANDONED", moves, version, startedAt, updatedAt, gameId, canRecord }`, where `canRecord` means the caller is a player or an admin.

| Method | Path | Notes |
|---|---|---|
| GET | `/live` | Games being played now, newest first |
| POST | `/live` | `{ whiteId, blackId }` → 201. You must be one of them (or an admin: `live.not_a_player`); neither may already be in a live game (`live.already_playing`). |
| GET | `/live/{id}` | Any status (`live.not_found`) |
| PUT | `/live/{id}/moves` | `{ moves, version }` → the updated game. Players or admins; `live.out_of_date` (409) if someone saved since `version`, `live.not_running` once it has ended. Same limits as a game's moves (20 000 characters, plain text). |
| POST | `/live/{id}/finish` | `{ result }` → 201 `GameDto` (pending, for the opponent to confirm) |
| POST | `/live/{id}/abandon` | → 204. Ends it without a result. |

## Online play

Games played on the website, with the server as arbiter: it checks every move against the rules and keeps the clock. Pages poll (the free API has no WebSockets); nothing ticks on the server: a game whose time is up ends the next time anyone reads it, moves, opens the lobby, or within a minute.

**Polling.** Every change to a game (a move, a draw offer, a chat message, the end) raises its `version`. A page that already has a game asks `GET /online/games/{id}?since=<version>` and gets **204 with no body** while nothing has changed (unless the clock has run out meanwhile: then the game is ended and returned). The game page asks every 0.5 s while a player waits for the opponent's move in a clock game, every 1.5 s on their own move and for spectators, every 15 s in daily games, and every 5 s for 30 minutes after the game for the players (the chat stays open); the lobby every 4 s.

**Time controls.** `LIVE`: `initialSeconds` 60–10 800 plus `incrementSeconds` 0–60 added after each move. `DAILY`: `daysPerMove` 1–14, a deadline per move that doesn't accumulate. Otherwise `online.bad_time_control`. The label is `"10+5"` or `"3d"`.

**The clock.** The first move of each side is free but must come within 60 s (daily: within the deadline), or the game is cancelled without a result (`ABORTED`). After that, thinking time is taken off the bank. A move sends `thinkMs`, the phone's own count; the server charges that, but never less than what it measured minus 1.5 s (`Clock.LAG_ALLOWANCE`), so network delay isn't charged and claiming too little saves at most 1.5 s. A flag only counts once those 1.5 s have also passed. Out of time against a lone king, or a king with one knight or bishop, is a draw (`TIMEOUT_VS_INSUFFICIENT`).

**Endings** (`endReason`): `CHECKMATE`, `STALEMATE`, `REPETITION` (threefold, automatic), `FIFTY_MOVES` (automatic), `INSUFFICIENT_MATERIAL`, `RESIGNATION`, `AGREEMENT`, `TIMEOUT`, `TIMEOUT_VS_INSUFFICIENT`, and for tournament games `FORFEIT` (no first move in time; on an `ABORTED` game: neither player showed up) and `WITHDREW` (a player withdrew from the tournament during the game). A tournament game waits 3 minutes for each first move (clock games), can't be aborted (`online.tournament_game`, 409), can't be drawn before both have moved (`online.draw_too_early`, 409), and resigning before both have moved loses it; it's rated only once both players have moved. A **rated** game with a result becomes an ordinary game, already `CONFIRMED` (`mode: ONLINE`, `played_at` = when it ended), which moves the online rating and counts everywhere games do. A casual game stays only here.

| Method | Path | Notes |
|---|---|---|
| GET | `/online` | The lobby: `{ challengesToMe, myChallenges, openChallenges, myGames, myTurn, playing, recent }`. Also ends games whose time is up. |
| POST | `/online/challenges` | `{ opponentId?, colour: WHITE\|BLACK\|RANDOM, rated, kind: LIVE\|DAILY, initialSeconds?, incrementSeconds?, daysPerMove? }` → 201 `ChallengeDto`. No `opponentId`: open to anyone. `colour` is the creator's. Live challenges expire after an hour, daily after a week; at most 20 open (`online.too_many_challenges`, 409). Not yourself (`game.same_player`, 400); an unknown or disabled opponent is `player.unknown_or_disabled` (400). The opponent gets a push notification. |
| POST | `/online/challenges/{id}/accept` | → 201 `OnlineGameDto`. Not your own (`online.own_challenge`, 400), not someone else's (`online.not_for_you`, 403), only while open (`online.challenge_closed`, 409). Nobody plays two clock games at once (`online.already_playing`, 409); daily games, as many as you like. |
| POST | `/online/challenges/{id}/decline` | The person challenged → 204 (`online.not_for_you`, 403) |
| POST | `/online/challenges/{id}/cancel` | The creator (or an admin) → 204 (`online.not_yours`, 403) |
| GET | `/online/locked-positions` | Fair play: the positions the engine is off for, for any member → `{ version, keys: string[] }` (sorted). Each active online game locks its current position and the two before it, from the 8th half-move on. A key is the SHA-256, in hex and cut to 16 bytes (32 characters), of the position's piece placement and side to move as in a FEN (`"rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b"`): castling rights, en passant and the move counters are left out, so a shuffle or another move order is the same position. `version` changes with the keys and is the `ETag` (`If-None-Match` → 304); `Cache-Control: private, max-age=10`. |
| GET | `/online/watch?since=` | The games being played, for the Watch page (any member): `{ version, live: WatchGameDto[], daily: WatchGameDto[] }`. `live` are the clock games, the strongest pair (sum of online ratings) first; `daily` the daily games, latest move first. Also ends games whose time is up. With `since` (the `version` the page has): 204 while no game has started, ended or changed. |
| GET | `/online/games/{id}?since=` | `OnlineGameDto` (`online.not_found`, 404). Anyone may watch. With `since` (the `version` the page has): 204 if it's still current (see Polling). |
| POST | `/online/games/{id}/moves` | `{ uci: "e2e4"\|"e7e8q", ply, thinkMs? }` → the game. `ply` is the number of half-moves the board had: a stale or repeated move is `online.out_of_date` (409). Then `online.not_your_turn` (409), `online.illegal_move` (400). A move that arrives after the flag fell ends the game on time and answers `online.game_over`. |
| POST | `/online/games/{id}/resign` | → the game. Before both have moved this just cancels it. |
| POST | `/online/games/{id}/abort` | → the game. Only before both have moved (`online.cannot_abort`, 409). |
| POST | `/online/games/{id}/offer-draw` | → the game. An offer lapses when the opponent moves; offering when the opponent already has agrees the draw. |
| POST | `/online/games/{id}/accept-draw` / `decline-draw` | → the game. `online.no_draw_offer` (409) if there's none from the opponent. |
| POST | `/online/games/{id}/chat` | `{ text }` → the game. The players only (`online.not_a_player`, 403), during and after the game. One line, 1–300 characters after trimming (control characters become spaces; else `online.chat_invalid`, 400); at most 5 messages per 10 s (`online.chat_too_fast`, 429) and 300 per player per game (`online.chat_full`, 409). |
| POST | `/online/games/{id}/rematch` | After the game, the players only: the same settings, colours swapped, as a challenge to the opponent → 201 `ChallengeDto` (`online.still_playing`, 409) |

The moves, resign, abort and draw commands are for the players only (`online.not_a_player`, 403) and answer `online.game_over` (409) once the game has ended. An unknown challenge is `online.challenge_not_found` (404).

`OnlineGameDto`: `{ id, white, black, rated, timeControl: { kind, initialSeconds, incrementSeconds, daysPerMove, label }, status: ACTIVE|FINISHED|ABORTED, result, endReason, moves, plies, lastMove, fen, turn, clock: { whiteMs, blackMs, running, toMove, serverTime, firstMoveBy, deadline }, drawOfferBy, myColour, canAbort, gameId, ratingChange, stakes, chat, startedAt, endedAt, version, tournament }`. `tournament`: `{ id, name, format, matchId, round, totalRounds, game, armageddon }` for a game started by an online tournament, else null (also on `WatchGameDto` and in the lobby). Times are as of `serverTime`; the page counts down from when the answer arrived. `myColour` is null for a spectator. Players carry their online rating. Two fields are only filled on a single game, for its players: `stakes: { win, draw, loss }`, how the caller's online rating would change with each result if the game ended now (rated games being played; otherwise null), and `chat: { id, authorId, text, sentAt }[]`, the players' latest 100 messages, oldest first (empty for spectators and in lists). `version` changes whenever anything does, chat included.

`WatchGameDto`: `{ id, white, black, rated, timeControl, plies, lastMove, fen, turn, clock, myColour, startedAt, lastMoveAt }`: the position and the clock as in `OnlineGameDto` (players with their online rating, `lastMoveAt` null before the first move), and nothing else: no move list, chat, draw offer or rating stakes. The page polls it every 2 s while a clock game is on and every 15 s otherwise, not while the tab is hidden; the clocks count down in the browser between answers.

**Fair play.** No engine in the app on a position an online game being played is in, for the players or anyone watching. The online game itself has no engine until it has ended (it becomes a game, `gameId`, only then). Its position can still turn up elsewhere: in a game logged or recorded over the board, or in a line of your own on a game's review. So the website asks `GET /online/locked-positions` before it starts Stockfish and every 15 s while an engine view is open, and its engine refuses a locked position before Stockfish sees it (and evaluates nothing until the first answer has come, or while it can't be fetched). The server never hands out an engine verdict on one either: saved analyses leave them out, "Improve your game" leaves out mistakes in or into them, and an analysis can't be saved through one (`analysis.position_in_play`). Logging, recording, finishing and correcting games is never refused: two members can play the same opening over the board. Before the 8th half-move a position is an opening many games share, and isn't locked. (No website can stop someone from running a chess program on the side.)

`ChallengeDto`: `{ id, createdBy, opponent /* null: open */, colour /* the creator's */, rated, timeControl, createdAt, expiresAt }`.

`Lobby` (`GET /online`): `myTurn` are your games where it's your move, clock games first; `playing` every game being played (to watch); `recent` your last 10 finished games.

Premoves, the promotion choice, sounds and the explore board of daily games are features of the page only, with no endpoint (a premove is sent as an ordinary move once it's played; nothing tried on the explore board is ever sent).

## Puzzles

19 398 puzzles from the [Lichess puzzle database](https://database.lichess.org/#puzzles) (CC0), bundled with the API (`backend/src/main/resources/puzzles/lichess-puzzles.csv.gz`, built by `scripts/build_puzzles.py`) and loaded into the `puzzles` table at startup, before the server takes requests (only those not there yet). Shapes as in `frontend/src/api/types.ts` ("Puzzles"). A `Puzzle` is `{ id, fen, moves, rating, themes, gameUrl, openingTags }` in Lichess format: `fen` is before the opponent's move, which is `moves[0]`; then the solver's, the reply, and so on (UCI).

**Puzzle rating.** Glicko-2 from 1500 ± 350, provisional above RD 110, the uncertainty growing while you're away, like the other ratings. Each rated attempt is a game against the puzzle at its own (fixed) Lichess rating and RD. Only your **first** try at a puzzle is rated, from the trainer or as the daily puzzle; later tries are stored unrated and don't touch the streak (rated solves in a row). In puzzle lists, a `PlayerRef` carries the puzzle rating.

| Method | Path | Notes |
|---|---|---|
| GET | `/puzzles/next?theme=` | `Puzzle`: a random one you've never tried (never today's daily), within ±100 of your rating if possible, else ever wider. The last one handed out comes back until you play it, if it fits the theme asked for; asking for another theme after looking at it for 15 s or more counts it as a miss. Unknown theme: `puzzle.unknown_theme` (400). Nothing left: `puzzle.none_left` (404). |
| POST | `/puzzles/{id}/attempt` | `{ solved, seconds }` (≥ 0, rounded, stored as at most 3600; else `validation`) → `PuzzleAttemptResult` `{ rated, solved, before, after, rating: PuzzleRating }` (`before` = `after` when not rated). `puzzle.not_found` (404). The website reports a try where you asked for a hint or the solution as not solved. |
| GET | `/puzzles/me` | `PuzzleStats` `{ rating: PuzzleRating, history, themes, rushBests }`: the last 100 rated attempts (oldest first), the 20 themes you've met most in rated attempts, your Rush bests. `PuzzleRating` is `{ rating, rd, provisional, attempts, solved, streak, bestStreak }`. |
| GET | `/puzzles/themes` | `{ theme, count }[]`, most common first |
| GET | `/puzzles/daily` | `DailyPuzzle` `{ date, puzzle, solvedBy, mine, rated }`: one per day (Europe/Oslo), the same for everyone, picked from popular (≥ 90) puzzles rated 1300–2000. `solvedBy`: who solved it that day on their first try at it ever (rated), first first; `mine`: your first try that day; `rated`: whether your next try counts for your rating. A try at today's puzzle is sent to `/puzzles/{id}/attempt` like any other. |
| GET | `/puzzles/leaderboard` | `ratings`: active players with a rated attempt, highest first. `rush`: per mode, each active player's best (the earliest, if matched later), top 10. |
| POST | `/puzzles/rush` | `{ mode: THREE_MINUTES\|FIVE_MINUTES\|SURVIVAL }` → `RushRun` `{ id, mode, seconds, lives, puzzles, startedAt }`: 100 distinct puzzles, mostly short (≤ 3 moves to find), rated about 600 + 20·n; 3 lives; `seconds` 180, 300 or null. The page plays the whole run by itself (no request per puzzle). |
| POST | `/puzzles/rush/{id}/finish` | `{ results: [{ id, solved }] }`, every puzzle played in order → `RushResult` `{ score, best, newBest, rank }` (score = puzzles solved; `rank` among the active players' bests in that mode, ties share a place). `puzzle.rush_not_found` (404), `puzzle.rush_not_yours` (403), `puzzle.rush_finished` (409, already handed in), `puzzle.rush_expired` (409, a timed run more than 30 s past its time), `puzzle.rush_invalid` (400: the results aren't the run's puzzles in the order served, from the first, or go on after the last life was lost). Rush doesn't change the puzzle rating. |

## Tournaments

| Method | Path | Notes |
|---|---|---|
| GET | `/tournaments` | Summaries, newest first |
| POST | `/tournaments` | `{ name, format: "ROUND_ROBIN"|"SINGLE_ELIMINATION"|"SWISS", doubleRoundRobin?, participantIds[], rounds? }` (`doubleRoundRobin` defaults to `false` and only applies to round-robins; `rounds` (1–15) only to Swiss, default ⌈log₂ players⌉ + 1, and at most players − 1, settled when it starts) |
| GET | `/tournaments/{id}` | Detail: participants, `rounds[{ number, name, matches[] }]`, `standings` (round-robin and Swiss), `currentRound`, `totalRounds` (Swiss: the planned number), permissions. The summary has `swissRounds`. |
| PUT | `/tournaments/{id}/participants` | `{ participantIds }`. Creator/admin, during registration. |
| POST | `/tournaments/{id}/join` · `/leave` | During registration |
| POST | `/tournaments/{id}/start` | Creator/admin. Needs ≥ 2 players (≥ 3 for round-robin and Swiss). Generates all fixtures (Swiss: only the first round; each next round is paired automatically when every game of the previous one has a result). |
| POST | `/tournaments/{id}/cancel` | Creator/admin |
| GET | `/tournaments/matches/mine` | Your playable matches (`READY`, no open game), for the "Log game" picker. Online tournaments are left out. |
| POST | `/tournaments/{id}/next-round` | Online, creator/admin: start the next round once the current one is decided (when rounds don't start by themselves). `tournament.round_not_finished` (409) before; `tournament.not_online` (409) over the board. |
| POST | `/tournaments/{id}/withdraw` | Online, while it's running: leave it (body optional; `{ playerId }` lets the creator or an admin withdraw someone, else 403). The game being played is lost and the remaining pairings are forfeited. `tournament.already_withdrawn`, `tournament.not_joined`, `tournament.wrong_status` (409). |

**Online tournaments.** `POST /tournaments` also takes `mode: "OTB"|"ONLINE"` (default `OTB`) and, online, the clock as a challenge does (`kind: LIVE` with `initialSeconds` + `incrementSeconds`, or `DAILY` with `daysPerMove`; else `tournament.bad_time_control`), `rated?` (default true), `autoAdvance?` (default true), and for clock tournaments `startsAt?` (ISO time, not in the past: `tournament.start_in_past`, at most a year ahead: `tournament.start_too_far`; daily: `tournament.start_time_live_only`) with `autoStart?` (needs `startsAt`: `tournament.auto_start_needs_time`; it starts by itself up to 15 minutes after `startsAt` if enough players have joined, after that `autoStart` turns off and the organiser starts it). Withdrawing or cancelling at the very moment a round starts may answer `tournament.busy` (409) after a few retries. Starting creates one online game per pairing of round 1; each game's result is recorded by itself when it ends, and the next round starts (or the tournament finishes) when a round is decided. A drawn knockout game is replayed with colours reversed; the third game is armageddon (a draw sends Black through). No first move in time loses by forfeit; neither player there is a double forfeit (0 for both; knockout: nobody advances). See ARCHITECTURE §3.5a. `/cancel` also calls off the games being played. Reading an online tournament ends its games whose time is up first.

The summary has `mode`, `timeControl` (online, else null), `rated`, `autoAdvance`, `startsAt`, `autoStart` and `onlineRound` (the round being played). The detail adds `canStartNextRound`, `nextRound` and `canWithdraw`; participants and standings have `withdrawn`. Online, players carry their online rating.

`MatchDto`: `{ id, round, board, white, black, status: "WAITING"|"READY"|"COMPLETED"|"BYE", result, winner, games[], openGameId, needsReplay, forfeit: "WHITE"|"BLACK"|"BOTH"|null, onlineGameId, online }`. `online` is the pairing's latest online game: `{ id, status, result, endReason, white, black, fen, lastMove, turn, plies, clock, number, armageddon, startedAt, endedAt }` (`number`: 1, or which game of a knockout pairing), null before its round has started. In a Swiss tournament a `BYE` has only `white`: the player who sits out (a free point).

`StandingDto`: `{ rank, player, played, wins, draws, losses, points, sonnebornBerger, byes, buchholz }`. `byes` and `buchholz` are for Swiss (0 and null otherwise); a bye counts as a point but not as a game played.

`MyMatchDto` (`/tournaments/matches/mine`): `{ matchId, tournamentId, tournamentName, format, round, totalRounds, roundName, white, black, needsReplay }`. `roundName` is English; the UI builds a localised name from `format`, `round` and `totalRounds`. `white`/`black` are the colours for the **next** game: the pairing's colours, or after a drawn knockout game the colours of the last game reversed (`needsReplay: true`).

## Admin (`ADMIN` role)

| Method | Path | Notes |
|---|---|---|
| GET | `/admin/games/disputed` | |
| GET | `/admin/games/held` | Pending results that won't auto-confirm because a player's account is disabled or deleted. |
| POST | `/admin/games/{id}/resolve` | `{ action: "CONFIRM"|"VOID", result? }`. Works on pending, disputed and confirmed games; `result` corrects the outcome. |
| GET | `/admin/users` | |
| PATCH | `/admin/users/{id}` | `{ role?, enabled? }`. You can't demote or disable yourself, and a deleted account can't be changed (`admin.user_deleted`; `AdminUser.deleted` is true). Disabling also cancels their unused invite codes and open password links, and withdraws them from online tournaments being played; enabling them again doesn't bring them back into those. |
| POST | `/admin/users/{id}/password-reset` | → 201 `{ token, expiresAt }`. One-time link (`/reset-password?token=…`), valid 24 h; a new link cancels the previous one. Not for yourself (`admin.cannot_change_self`) or disabled accounts (`user.disabled`). |
| POST | `/admin/ratings/recompute` | Forces a full recompute → `{ games, players, millis }` |
| GET | `/admin/chat` | `{ configured }`: whether Google Chat messages are on. The webhook link itself is never returned. |
| POST | `/admin/chat/test` | Sends a test message to the Google Chat space and waits for Google's answer → 204. `chat.not_configured` (409) without `GOOGLE_CHAT_WEBHOOK_URL`; `chat.failed` (502) if Google refused it or couldn't be reached, with `params.reason` saying why (e.g. `Google answered 403: …` with Google's own explanation; never the link). |

**Google Chat.** With `GOOGLE_CHAT_WEBHOOK_URL` set, starting a live game (`POST /live`) and logging a game (`POST /games`, or finishing a live game) also post a short message to the space, once the change is saved. A finished live game's result is a reply in the same thread as its start. Games dated more than 3 days back aren't announced. This never affects the response: sending happens afterwards, in the background (see `docs/DEPLOYMENT.md`).

## Health

`GET /actuator/health` → `{ "status": "UP" }` (public; used by Render).
