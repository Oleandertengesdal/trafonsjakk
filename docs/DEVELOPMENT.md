# Local development

## Prerequisites

| Tool | Version | macOS install |
|---|---|---|
| Java (JDK) | 21 | `brew install openjdk@21` (or [SDKMAN](https://sdkman.io): `sdk install java 21-tem`) |
| Maven | 3.9+ | `brew install maven` |
| Node.js | 22 LTS | `brew install node@22` (or `nvm install 22`) |
| Docker | any recent | [Docker Desktop](https://www.docker.com/products/docker-desktop/) or OrbStack |
| Python 3 + `python-chess` | only to rebuild the puzzle set | `pip install chess` |

## 1. Start the database

```bash
docker compose up -d          # PostgreSQL 16 on localhost:5432 (db/user/password: trafonsjakk)
```

The credentials in `docker-compose.yml` are local-only placeholders. The port is bound to `127.0.0.1`.

## 2. Run the backend

```bash
cd backend
mvn spring-boot:run           # http://localhost:8080
```

- The `dev` profile is active by default (`application-dev.yml`). It points at the Docker database and uses a dev-only JWT secret, so you don't need any environment variables.
- Flyway creates the schema on first start, and the bundled puzzles are loaded into it (once; later starts only add puzzles that are missing).
- Health check: <http://localhost:8080/actuator/health>
- To override anything, copy `backend/.env.example` to `backend/.env` (git-ignored) and export it, or set the variables in your IDE run configuration.

**Optional (recommended):** add the Maven wrapper so nobody needs Maven installed:

```bash
cd backend && mvn -N wrapper:wrapper && git add mvnw mvnw.cmd .mvn
```

## 3. Run the frontend

```bash
cd frontend
npm install
npm run dev                   # http://localhost:5173
```

Vite proxies `/api` to `http://localhost:8080`, so the browser sees one origin, exactly as in production. Point it elsewhere with `VITE_DEV_API_TARGET` in `frontend/.env.local`.

## 4. Create the first account

Open <http://localhost:5173/register> and use the invite code **`let-me-in`** (the dev `BOOTSTRAP_INVITE_CODE`). Because the users table is empty, that account becomes **admin**. Then create real invite codes on the *Invites* page for everyone else.

## Tests and checks

```bash
# Backend: unit tests + API tests (start the database first: docker compose up -d)
cd backend && mvn verify

# Frontend
cd frontend && npm test && npm run typecheck && npm run lint && npm run check:i18n && npm run build
npm run test:watch            # re-runs tests as you edit
```

CI runs all of this plus a gitleaks secret scan on every push (`.github/workflows/ci.yml`).

### Backend tests

| Kind | Where | Needs |
|---|---|---|
| Unit tests (Glicko-2, pairings, bracket, standings, stats, monthly award rules, year in review, rivalries, chess rules with perft, the online clock and endings, game accuracy and calibration, finding mistakes, the puzzle file, puzzle rating, daily pick and Rush ladder, Web Push encryption, the Chat client, the startup safety check, small domain rules) | `src/test/java/no/trafonsjakk/{rating,tournament,stats,award,review,rivalry,chess,online,analysis,improve,puzzle,push,notify,config,game,auth,common}` | nothing |
| API tests: the real app on a random port, called over HTTP with cookies and CSRF like the browser | `src/test/java/no/trafonsjakk/api` | PostgreSQL |

The API tests use the `test` profile (`src/test/resources/application-test.yml`). They run in their own schema, `trafonsjakk_test`, inside the Docker database, so they never touch your dev data, and they empty all tables before each test. Point them elsewhere with `TEST_DATABASE_URL` / `TEST_DATABASE_USERNAME` / `TEST_DATABASE_PASSWORD`.

If the database isn't running, the API tests are **skipped** with a hint, so `mvn verify` still works offline. In CI (`CI=true`) they're never skipped: an unreachable database fails the build.

| API test class | What it covers |
|---|---|
| `AuthApiTest`, `CsrfTokenApiTest`, `InviteApiTest`, `AdminApiTest`, `PasswordResetApiTest` | sign-up, login, cookies, refresh, the CSRF token's lifetime, invites, admin actions, password links |
| `GameApiTest`, `TournamentApiTest`, `RatingStatsApiTest`, `GameContextApiTest`, `HeldGamesApiTest`, `BackdateLimitApiTest` | features end to end, held results, how far back a game may be dated |
| `LiveGameApiTest`, `RivalryApiTest`, `OpeningsApiTest`, `AnalysisApiTest` | live games, rivalries, the opening explorer's data, saved engine analyses |
| `AccountApiTest` | your data: export and account deletion |
| `PushApiTest`, `PushOffApiTest`, `GoogleChatApiTest`, `GoogleChatOffApiTest` | push notifications and Google Chat messages, on and off |
| `SocialApiTest`, `CommentThreadsApiTest` | comments, replies, likes, kudos |
| `AwardsApiTest` | monthly awards: the rules, Norwegian month boundaries, deciding once, frozen results |
| `YearReviewApiTest` | year in review for a player and the group, Norwegian year boundaries, empty years, validation |
| `SecurityApiTest`, `RateLimitApiTest`, `HardeningApiTest` | attacks: forged tokens, stolen sessions, enumeration, over-posting, hostile input, every endpoint's access rules |
| `InputLimitsApiTest` | every field limit on both sides of the boundary |
| `ConcurrencyApiTest`, `GroupSignUpApiTest` | requests fired in parallel (double clicks, two tabs, two people), a whole group signing up at once |
| `TournamentInvariantsApiTest` | whole tournaments of 2–32 players with seeded random results |
| `OnlineGameApiTest` | online play: challenges, moves checked by the server, the clock (timeouts, late moves, cancelling), every ending, casual and daily games, the online rating, polling with `since`, chat, rating stakes |
| `PuzzleApiTest`, `PuzzleRushApiTest` | puzzles: the trainer, first tries rated, the daily puzzle, statistics, leaderboards, Puzzle Rush runs |
| `ImproveApiTest` | "Improve your game": mistakes from analysed games, tries |

To add one, extend `support/IntegrationTest`. It gives you `registerAdmin()`, `registerMember(...)`, `bulkUsers(n, prefix)` (fast inserts) with `login(id)`, `game(...)`, `playConfirmed(...)`, `rating(...)` and a `jdbc` template for setting up time-based cases (for example, backdating `created_at` to test auto-confirm). `support/Race` starts several requests at the same instant; `support/Jwts` mints tokens for attack tests; `support/CapturedLog` catches what a logger writes, for tests that cause server errors on purpose (their stack traces would otherwise look like failures in the build output).

### Frontend tests

Vitest with jsdom and Testing Library, next to the code they test (`*.test.ts(x)`). `src/test/setup.ts` clears cookies and storage between tests, and removes jsdom's `matchMedia` (there since 31.1): tests run without animation, as with reduced motion; one that needs it stubs its own. Test files get their own `tsconfig.test.json` (with Node types); the app's config excludes them, so browser code can't accidentally use Node APIs.

**Two TypeScripts.** `tsc` (typecheck and build) is TypeScript 7, the fast native compiler, installed as `@typescript/native`. TypeScript 7.0 has no compiler API, so the `typescript` package is Microsoft's `@typescript/typescript6` (the 6.0 API, with a `tsc6` command) for typescript-eslint, which doesn't support 7.0. This is the side-by-side setup from the TypeScript 7.0 announcement. Once typescript-eslint supports TypeScript 7.1 or later, go back to a single `"typescript": "~7.x"`.

One gotcha: write `beforeEach(() => { mock.mockReset() })` with braces. Vitest treats a function *returned* from `beforeEach` as a teardown hook and calls it after the test.

### The chess engine

`frontend/public/engine` holds Stockfish.js unmodified (see the README there for the version, licence and how to update). Unit tests never load it: `engine.test.ts` talks to a fake worker and the viewer tests mock `Engine.load`. To try the real engine, run the app and press *Analyse* on a game with moves.

### Puzzles

The puzzles are a selection from the [Lichess puzzle database](https://database.lichess.org/#puzzles) (CC0, public domain), bundled as `backend/src/main/resources/puzzles/lichess-puzzles.csv.gz` and loaded by `PuzzleImporter` when the API starts. `scripts/build_puzzles.py` writes that file from a CSV in the Lichess database's format (download `lichess_db_puzzle.csv.zst` from that page and unpack it with `zstd -d`):

```bash
pip install chess
python3 scripts/build_puzzles.py lichess_db_puzzle.csv backend/src/main/resources/puzzles/lichess-puzzles.csv.gz
```

It keeps the well-established puzzles of its input (rating deviation ≤ 90, popularity ≥ 70, at least 100 plays) whose every move is legal, sorted by id, and prints how many it kept. It doesn't sample: the full database has millions of puzzles, so give it the selection you want to bundle. The next start adds the puzzles the database doesn't have yet; none are removed. `PuzzleApiTest` expects exactly the 19 398 puzzles of the current file, so update it with the file.

### Adding or changing UI text

All visible text lives in `frontend/src/i18n/en.ts` and `nb.ts`. Add the key to both (TypeScript fails the build if `nb.ts` is missing it) and use `const { t } = useI18n()` → `t.section.key`. `npm run check:i18n` fails if a component contains hard-coded text. For a new backend error, give the `ApiException` a code (`ApiException.conflict("thing.code", "English fallback")`) and add `errors.codes['thing.code']` in both dictionaries.

## Project layout

```
trafonsjakk/
├── backend/                 Spring Boot API
│   ├── src/main/java/no/trafonsjakk/
│   │   ├── auth/            login, register, JWT cookies, refresh tokens, invites, password links, lockout
│   │   ├── config/          security, JWT cookie filter, typed properties, CSRF handler
│   │   ├── game/            game logging + confirmation lifecycle, auto-confirm, game context
│   │   ├── social/          comments (replies, likes) and kudos
│   │   ├── live/            live games (moves saved as they're played)
│   │   ├── chess/           the server's own move generator (rules, SAN, FEN, how a game ends)
│   │   ├── online/          online play: challenges, server-kept clock, chat
│   │   ├── rating/          Glicko-2 engine, recompute (over the board and online), leaderboard
│   │   ├── analysis/        saved engine reviews, accuracy, "played like" calibration
│   │   ├── improve/         "Improve your game": mistakes from analysed games
│   │   ├── puzzle/          puzzle import, trainer and puzzle rating, daily puzzle, Puzzle Rush, leaderboard
│   │   ├── award/           player of the month
│   │   ├── review/          year in review ("Årets sjakk")
│   │   ├── rivalry/ openings/  rivalry pages, the opening explorer's data
│   │   ├── tournament/      round-robin, knockout and Swiss engines, standings
│   │   ├── stats/           profile statistics
│   │   ├── push/ notify/    push notifications, Google Chat messages
│   │   ├── user/            profiles, settings, your data (export, account deletion)
│   │   ├── admin/ common/
│   ├── src/main/resources/
│   │   ├── application*.yml
│   │   ├── db/migration/    Flyway SQL (V1–V13)
│   │   └── puzzles/         lichess-puzzles.csv.gz, the bundled puzzle set
│   └── Dockerfile
├── frontend/                React + Vite + Tailwind
│   ├── src/api/             fetch client (CSRF + refresh), endpoints, DTO types
│   ├── src/auth/            session provider, route guards
│   ├── src/components/      ui/ (design system), chess/ (domain widgets), play/, puzzle/, improve/, awards/,
│   │                        year/, errors/, settings/, admin/, brand/, layout/
│   ├── src/chess/           move legality, PGN and move statistics (chess.js), Stockfish analysis, premoves,
│   │                        puzzles, the explore board
│   ├── public/engine/       Stockfish 18 (WebAssembly, GPLv3), served as-is
│   ├── public/              app manifest, icons, service worker (sw.js) and offline page
│   ├── src/hooks/           useWakeLock (keeps the screen on), useOnline (offline banner)
│   ├── src/lib/             theme, error reporting (optional Sentry), small helpers
│   ├── src/i18n/            Norwegian/English dictionaries and formatting
│   ├── src/pages/           one file per route
│   ├── scripts/             build-openings.mjs (opening names), check-i18n.ts
│   └── vercel.json          SPA routing, /api proxy, security headers
├── scripts/build_puzzles.py builds the bundled puzzle set from the Lichess puzzle database
├── docs/                    architecture, API, security, deployment
├── docker-compose.yml       local PostgreSQL
└── render.yaml              Render blueprint for the API
```

## Troubleshooting

| Symptom | Fix |
|---|---|
| Backend: `JWT_SECRET is not set` | You're running without the `dev` profile. Set `SPRING_PROFILES_ACTIVE=dev` or provide `JWT_SECRET`. |
| Backend: `Connection refused` to 5432 | `docker compose up -d` and wait for the health check (`docker compose ps`). |
| Backend: `Schema-validation: missing column` | Your database is from an older migration set. Reset it: `docker compose down -v && docker compose up -d`. |
| Frontend: every action says *You don't have permission* | The CSRF cookie is missing. Make sure you open the app via `localhost:5173` (not `127.0.0.1`) so cookies match. |
| Logged out after every reload | Cookies are `Secure` in prod. Locally the `dev` profile sets `app.cookies.secure=false`; make sure that profile is active. |
