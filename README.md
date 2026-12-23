# Trafonsjakk

Ratings, results and tournaments for a friend group's **over-the-board** chess, online games against each other when you're apart, and puzzles to train on. In Norwegian and English.

Play on a real board, log the result in a few taps, and your opponent confirms it. Glicko-2 ratings, statistics and tournament tables update by themselves.

![Home screen in Norwegian: a game waiting for your move, your rating and how it got there, your numbers and this year's review](docs/screenshots/home.png)

## Features

- **Log a physical game** in seconds: opponent, colour, result, when. Opening and notes are optional.
- **Record the moves** on a board (tap or drag, every move checked for legality, pawn promotion, undo) or type/paste them as `e4 e5 Nf3` or a whole PGN. Moves can also be added later from the game page.
- **Play online:** challenge a friend (or post an open challenge) with a clock (3+2 up to 30+0) or as a daily game (1–7 days per move), rated or casual. The server checks every move and keeps the clock: increment, free first moves, network delay forgiven, out of time against a lone king is a draw. Resign, offer a draw, rematch, chat with your opponent; others can watch: the **Watch** page shows the clock games being played live, boards and clocks ticking, and the daily games' positions (no engine in the app on a position an online game being played is in, for anyone, wherever that position turns up). In clock games you can line up premoves, hear your opponent's move and get a low-time warning. A pawn reaching the last rank lets you pick its piece, and a rated game shows what a win, draw or loss would do to your rating. In daily games anyone can open an explore board and try out moves for both sides (no engine, nothing is sent). When the game is over the page becomes its review, with Stockfish. Online games have **their own rating**, started from your over-the-board rating, with its own leaderboard tab and graph; rated games then count like any other game.
- **Puzzles:** almost 20 000 puzzles from the Lichess puzzle database with your own **puzzle rating** (only your first try at a puzzle counts), optionally by theme; a **daily puzzle**, the same for everyone; **Puzzle Rush** (3 minutes, 5 minutes or survival, three lives); and a puzzle leaderboard.
- **Improve your game:** the mistakes and blunders from your own analysed games become exercises: find a better move from the position where you went wrong. Games without an analysis can be analysed right there.
- **Live games:** start a game when you sit down, record each move on a phone as you play (saved straight away), and tap the result at the end. Everyone else follows the board as it happens, can step back through the moves, and can switch on live Stockfish analysis (players don't get it during their own game). Moves stay optional.
- **Push notifications (optional):** turn them on per device and get a notification when someone logs a game against you, so you can confirm it, when you're challenged online, and when it's your move in a daily game.
- **Rivalry pages:** two players against each other: the score, streaks, the biggest upset, both ratings on one chart, their best-played games and every game between them. Open one from a profile's head-to-head table or a game page.
- **Opening explorer:** which openings the group plays and how they score, for everyone or one player (as White or Black). Follow the moves on a board, see the games behind each line, and the most played openings by name.
- **Google Chat (optional):** a message in your group's Chat space when a live game starts, when a game is logged, and when someone has under 6 hours left to move in a daily game (never at night: those come at 22:00 the evening before). The player also gets a push notification.
- **TV mode:** a full-screen, read-only scoreboard for a big screen at the venue, with the live boards, the ratings and the latest results.
- **Installable app:** add it to the home screen of a phone or tablet and it opens full screen, without the browser bar. The screen stays on during a live game.
- **Your own data:** download everything stored about you, or delete your account (your games stay, under "Slettet spiller", because they're part of your opponents' ratings).
- **The game page:** replay the moves on a board (buttons, arrow keys or tap a move) with move statistics, see each side's expected score before the game, upsets and the head-to-head, give kudos and comment, with replies and likes.
- **Game review, if you record the moves:** Stockfish 18 runs in your own browser and gives every move a class, as on the big chess sites: brilliant (!!), only move (!), best, excellent, good, book, inaccuracy (?!), mistake (?), miss, blunder (??) and forced, each with its own badge in the move list, on the board and on the evaluation graph. A coach explains the move on the board in plain words ("Bxf7+ is a blunder. It gives away the bishop. Best was Nf3." / "You let the chance go: your opponent had just left the rook hanging."), can show the better move or play out the engine's best line, and jumps to the next or previous mistake. The summary has each player's accuracy, a rough "played like ≈1450" rating and how many moves of each class they played, and the game's key moments to jump to. Press **Analyse** under the board and one Stockfish reviews the game, then shows the three best lines in every position, and you can try your own moves on the board: what if you'd played something else? Recording moves is always optional.
- **Year in review ("Årets sjakk"):** a full-screen, animated Wrapped-style story for every player (games, rating journey, best month, biggest upset with its final position, arch rival, winning streak, favourite opening, most accurate game, puzzles, awards and a chess personality) and for the group (podium, climber, game of the year, giant killer, rivalry and opening of the year…). The summary card can be shared as an image. The home page invites everyone in December and January.
- **Player of the month:** a monthly award for whoever beat their rating's expectations the most (so the underdog can win, not just the strongest), plus one for the most active player. Winners get a badge on their profile, and the home page shows this month's race.
- **Opponent confirmation.** A result counts once the other player confirms it, or automatically after 48 hours. Disputes go to an admin.
- **Glicko-2 ratings**, updated after every confirmed game, with a rating deviation (±) and a "?" while a rating is still uncertain; a place on the list after 5 games. Ratings are always rebuilt from the game history, so late, corrected or voided results never leave them wrong.
- **Tournaments**
  - *Round-robin* (single or double): Berger pairings with balanced colours, and a live crosstable with Sonneborn–Berger tie-breaks.
  - *Knockout*: seeded bracket with byes for top seeds. Winners advance automatically; draws are replayed with colours reversed.
  - *Swiss* (monrad): for when there are too many players for everyone to meet. A set number of rounds, each paired when the previous one is finished, against players on the same score and never the same opponent twice. Buchholz and Sonneborn–Berger tie-breaks.
  - *Online:* any of the three played on the website, with a clock on an agreed evening or daily over a few weeks. Each round starts its games by itself, results count without confirming, the next round follows, and the tournament page shows the games as live boards. No-shows lose by forfeit; knockout draws are replayed, then armageddon.
- **Player statistics:** rating graph, W/D/L, white vs black, streaks, head-to-head against every friend, nemesis, best win, favourite opening, activity.
- **Invite-only sign-up.** Members make single-use codes; admins can make one code for a whole group, with their own limit and expiry.
- **Admin tools** for disputes and members, including a one-time link for someone who forgot their password.
- **Norsk og engelsk:** Norwegian (bokmål) by default with English one tap away. Dates, numbers and even server error messages follow the chosen language.
- A **red look drawn from the Trafon building**, bold on the outside and calm on the inside, with a tuned dark mode and a choice of board colours. Fully responsive, with a mobile tab bar and a red "Log game" button.

<table>
<tr>
<td width="60%"><img src="docs/screenshots/profile.png" alt="Player profile with rating graph, record, colours, streaks, head-to-head and highlights"></td>
<td width="40%"><img src="docs/screenshots/mobile-home.png" alt="Home screen on a phone"></td>
</tr>
<tr>
<td><img src="docs/screenshots/round-robin.png" alt="Round-robin crosstable and pairings"></td>
<td><img src="docs/screenshots/knockout.png" alt="Knockout bracket with champion"></td>
</tr>
<tr>
<td colspan="2"><img src="docs/screenshots/login.png" alt="Login page with a drawing of the Trafon building"></td>
</tr>
</table>

## Tech stack

| | |
|---|---|
| **Backend** | Java 21, Spring Boot 4 (Web MVC, Data JPA, Security with Nimbus JOSE for JWT), Flyway, PostgreSQL |
| **Frontend** | React 19, TypeScript 7, Vite, Tailwind CSS 4, TanStack Query, React Router, Recharts, Lucide; typed nb/en i18n |
| **Auth** | Stateless JWT in HttpOnly cookies, rotating refresh tokens with reuse detection, BCrypt, CSRF double-submit, login lockout |
| **Chess rules (server)** | Own move generator in plain Java (`chess` package), checked against the published perft counts; it referees online games and finds the mistakes for "Improve your game" |
| **Tests** | JUnit 6 unit tests plus API tests that run the real app against PostgreSQL; Vitest + Testing Library on the frontend |
| **Hosting** | Vercel (frontend + `/api` proxy) · Render (API, Docker) · Neon (Postgres), all on free tiers |

## Quick start

```bash
docker compose up -d                          # PostgreSQL on localhost:5432
cd backend && mvn spring-boot:run             # API on :8080 (dev profile, no config needed)
cd frontend && npm install && npm run dev     # app on :5173
```

Open <http://localhost:5173/register> and use the invite code `let-me-in`. The first account becomes admin. Switch language with the NO/EN toggle.

Full instructions: **[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)**

## Documentation

| Doc | What's in it |
|---|---|
| [ROADMAP.md](docs/ROADMAP.md) | Product decisions, assumptions, build phases, ideas |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | ER diagram, migrations, backend design, Glicko-2 and tournament algorithms, online play (clock, polling), puzzles, frontend structure |
| [API.md](docs/API.md) | Every REST endpoint and payload |
| [SECURITY.md](docs/SECURITY.md) | Threat model, mitigations, secrets inventory |
| [DEVELOPMENT.md](docs/DEVELOPMENT.md) | Running locally, tests, project layout, troubleshooting |
| [DEPLOYMENT.md](docs/DEPLOYMENT.md) | Step-by-step deploy to Neon + Render + Vercel |

## Secrets

This repository contains **no secrets**. Production values (`JWT_SECRET`, database credentials, the one-time `BOOTSTRAP_INVITE_CODE`, the optional Google Chat webhook link) live only in the hosting provider's environment settings. `.env*` files are git-ignored, `*.env.example` files show what's needed, and CI runs [gitleaks](https://github.com/gitleaks/gitleaks) on every push. See [SECURITY.md](docs/SECURITY.md#secrets-inventory).

## Project structure

```
backend/     Spring Boot API (feature packages: auth, game, online, chess, puzzle, improve, rating, tournament, …)
frontend/    React SPA (api client, design-system components, pages)
docs/        Architecture, API, security, development and deployment guides
```

## Credits

- Move legality: [chess.js](https://github.com/jhlywa/chess.js) (BSD-2-Clause). Board: [react-chessboard](https://github.com/Clariity/react-chessboard) (MIT).
- Opening names: [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0, public domain), built into `frontend/src/chess/openings.json` by `frontend/scripts/build-openings.mjs`.
- Puzzles: the [Lichess puzzle database](https://database.lichess.org/#puzzles) (CC0, public domain). A checked selection (19 398 well-established puzzles with only legal moves) is bundled as `backend/src/main/resources/puzzles/lichess-puzzles.csv.gz`, built by `scripts/build_puzzles.py` (uses [python-chess](https://github.com/niklasf/python-chess)), and loaded into the database when the API starts.
- Engine: [Stockfish](https://github.com/official-stockfish/Stockfish) 18 via [Stockfish.js](https://github.com/nmrugg/stockfish.js) 18.0.8 (GPLv3), served unmodified from `frontend/public/engine` with its licence; see the README there.
- Images of the year-in-review cards: [html-to-image](https://github.com/bubkoo/html-to-image) (MIT).
- Chess piece graphics by Colin M.L. Burnett, used under the BSD license (via react-chessboard).
