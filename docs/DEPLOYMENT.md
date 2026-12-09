# Deployment plan (free tiers)

```mermaid
flowchart LR
    U[Browser] -->|https://trafonsjakk.vercel.app| V[Vercel<br/>static SPA + /api rewrite]
    V -->|/api/*| R[Render free web service<br/>Spring Boot in Docker]
    R -->|JDBC + TLS| N[(Neon free Postgres)]
```

| Piece | Host | Free-tier notes (check current terms before relying on them) |
|---|---|---|
| Frontend | **Vercel** Hobby | Static hosting + rewrites. No server code. |
| API | **Render** free web service | 512 MB RAM, 0.1 CPU, 750 instance-hours per month. **Sleeps after 15 min without traffic; the first request after that takes about a minute.** |
| Database | **Neon** Free | 1 GB storage and 100 compute-hours per project per month; compute scales to zero after 5 min idle and wakes in about a second. Doesn't expire. |

> **Why not Render Postgres?** Render's free database is deleted 30 days after creation. Neon's free tier doesn't expire.
>
> **Why not run Spring Boot on Vercel?** Vercel runs serverless functions, not long-running JVM servers. The API needs a container host.

Vercel proxies `/api/*` to Render, so the browser only ever talks to the Vercel domain. That keeps the auth cookies first-party (no third-party-cookie problems in Safari or Firefox) and means **no CORS configuration**.

---

## Step 1: Database (Neon)

1. Sign up at <https://neon.tech> → **Create project**.
   - Region: pick the one closest to your Render region (e.g. *AWS Europe Central 1 (Frankfurt)* with Render *Frankfurt*).
   - Postgres version: 16 or newer.
2. Open **Connect** and turn **Connection pooling off** (use the direct host). Flyway and Hibernate work best on a direct connection.
3. Note the host, database name, user and password. Build the JDBC URL:

   ```
   jdbc:postgresql://<host>/<database>?sslmode=require
   ```

   e.g. `jdbc:postgresql://ep-cool-name-123456.eu-central-1.aws.neon.tech/neondb?sslmode=require`

   The username and password go in **separate** variables, not in the URL.

## Step 2: API (Render)

1. Push this repository to GitHub (see [secret check](#before-you-push) below).
2. On <https://render.com>: **New → Blueprint**, pick the repository. Render reads [`render.yaml`](../render.yaml) and proposes the `trafonsjakk-api` service (Docker, free plan, Frankfurt).
3. Fill in the variables it asks for:

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | the JDBC URL from step 1 |
   | `DATABASE_USERNAME` | Neon user |
   | `DATABASE_PASSWORD` | Neon password |
   | `BOOTSTRAP_INVITE_CODE` | a long random phrase, e.g. from `openssl rand -base64 18`. You'll use it once. |

   `JWT_SECRET` is generated automatically by the blueprint (`generateValue: true`). `SPRING_PROFILES_ACTIVE=prod` is preset.

   Optional, added later under **Environment** if you want them (step 6): `APP_PUBLIC_URL` (the site's address, for links in messages), `PUSH_VAPID_PUBLIC_KEY` / `PUSH_VAPID_PRIVATE_KEY` / `PUSH_SUBJECT` (push notifications), `GOOGLE_CHAT_WEBHOOK_URL` (Google Chat), and `DB_POOL_SIZE` (database connections, default 5).

   If `SPRING_PROFILES_ACTIVE=prod` is ever missing, the app falls back to its development settings. It then refuses to start rather than run on your Neon database with the public development JWT secret, and the Render log says which variable to fix.
4. **Apply**. The first build takes a few minutes. On its first start the API also loads the bundled puzzles into the database (about 19 000 rows, in one go; the log says `Imported 19398 puzzles in … ms`). When it's live, open `https://<your-service>.onrender.com/actuator/health` and expect `{"status":"UP"}`.

<details>
<summary>Without the blueprint (manual setup)</summary>

**New → Web Service** → your repo → Runtime **Docker**, Dockerfile path `backend/Dockerfile`, Docker build context `backend`, Instance type **Free**, Health check path `/actuator/health`. Add the variables above, plus `SPRING_PROFILES_ACTIVE=prod` and `JWT_SECRET` (generate with `openssl rand -base64 48`).
</details>

## Step 3: Point the frontend at the API

Edit [`frontend/vercel.json`](../frontend/vercel.json) and replace the rewrite destination with your Render URL:

```json
{ "source": "/api/:path*", "destination": "https://<your-service>.onrender.com/api/:path*" }
```

Commit and push. (The URL isn't a secret, and Vercel rewrites can't read environment variables, so it lives in the file.)

## Step 4: Frontend (Vercel)

1. On <https://vercel.com>: **Add New → Project**, import the repository.
2. **Root Directory: `frontend`**. Vercel detects Vite; build command `npm run build`, output `dist` (both already set in `vercel.json`).
3. No environment variables are needed.
4. **Deploy.** You get `https://<project>.vercel.app`.

## Step 5: First login and lock-down

1. Open `https://<project>.vercel.app/register` and register using your `BOOTSTRAP_INVITE_CODE` as the invite code. Because the database is empty, this account becomes **admin**.
2. In Render, **delete `BOOTSTRAP_INVITE_CODE`** and save (the service restarts). It only ever works on an empty database, but there's no reason to keep it.
3. Go to **Invites** and create a code for each friend.

## Step 6 (optional): Nice-to-haves

- **Error alerts (Sentry, free plan):** create a project at sentry.io (platform: React). In its settings, turn on *Prevent Storing of IP Addresses*. Copy the DSN, add it in Vercel → Project → Settings → Environment Variables as `VITE_SENTRY_DSN` (Production), and redeploy. You then get an email when someone's browser crashes or the API returns a 500. The DSN isn't a secret (it ends up in the public JavaScript, as Sentry intends), but keep it out of Git anyway. Remove the variable and redeploy to switch it off.
- **Push notifications:** a notification on members' phones and computers when someone logs a game against them ("Ola Hansen registrerte et parti mot deg"), so they confirm it instead of waiting for the 48-hour auto-confirm, when someone challenges them to an online game, and when it's their move in a daily game.
  1. Make a key pair once, on your own computer (Node only, nothing to install):
     ```bash
     node -e "const e=require('crypto').createECDH('prime256v1');e.generateKeys();console.log('PUSH_VAPID_PUBLIC_KEY='+e.getPublicKey('base64url'));console.log('PUSH_VAPID_PRIVATE_KEY='+e.getPrivateKey('base64url'))"
     ```
     (`npx web-push generate-vapid-keys` gives the same kind of pair.)
  2. In Render → the service → **Environment**, add `PUSH_VAPID_PUBLIC_KEY` and `PUSH_VAPID_PRIVATE_KEY`. `APP_PUBLIC_URL` must be set too (the push services want a contact address; or set `PUSH_SUBJECT` to `mailto:you@…`). The log says "Push notifications are on".
  3. Each member turns them on per device in **Settings → Notifications**, and can send themselves a test. On iPhone and iPad this only works after adding the site to the home screen and opening it from there (iOS 16.4 or newer).

  **The private key is a secret:** keep it in Render only, never in a file in the repo. Changing the keys means everyone has to turn notifications on again. Leave the variables out to turn push off.
- **Google Chat messages:** a message in a Google Chat space when a live game starts and when a game is logged (a finished live game's result goes in the same thread as its start), and when someone is about to run out of time in a daily game (see *Daily-game reminders* below).
  1. In Google Chat, open the space → its name at the top → **Apps & integrations** → **Webhooks** → **Add webhook**. Give it a name (e.g. *Trafonsjakk*) and save. Copy the link. It looks like `https://chat.googleapis.com/v1/spaces/…/messages?key=…&token=…`.
  2. In Render → the service → **Environment**, add `GOOGLE_CHAT_WEBHOOK_URL` with that link, and `APP_PUBLIC_URL` with the site's address (e.g. `https://<project>.vercel.app`, used for the "Følg direkte" / "Se partiet" links). Save; the service restarts.
  3. As admin, open **Admin → Google Chat → Send a test message**.

  This needs a Google Workspace account (incoming webhooks aren't offered for personal Gmail accounts), and the Workspace admin must allow webhooks. **The link is a secret:** anyone who has it can post in the space. Keep it in Render only, never in a file in the repo. Leave the variable out to turn messages off. Messages are in Norwegian; games dated more than 3 days back (old results entered afterwards) aren't announced.
- **Daily-game reminders:** when a player in a daily game (rated or casual, once both players have moved) has 6 hours left to make their move, the group's Chat space gets *"⏳ **Ola** har under 6 timer på seg i dagspartiet mot **Kari** – trekk innen kl. 21:30 (søndag), ellers taper Ola på tid. Til partiet"* (in the game's own thread), and Ola's devices get *"Under 6 timer igjen på trekket mot Kari"* if he has notifications on. Once per move. Nothing is posted between 23:00 and 07:00 Norwegian time: a reminder that would fall then comes at 22:00 the evening before instead (with more than 6 hours left, which the message says). Uses the Chat and push set-ups above, whichever are on; nothing else to configure in the API.

  **The API sends them itself, so only while it's awake.** The free API sleeps after 15 minutes without visitors. A reminder whose time came while it slept is sent when it next wakes (if the deadline hasn't passed; if it wakes in the night, the reminder waits for 07:00, or, if the deadline comes before 08:00, goes to the player's phone only). To make them arrive on time, let GitHub wake the API once an hour during the day:
  1. GitHub → the repository → **Settings → Secrets and variables → Actions → Variables** → **New repository variable**: `API_HEALTH_URL` = `https://<your-service>.onrender.com/actuator/health`.
  2. In [`.github/workflows/keep-warm.yml`](../.github/workflows/keep-warm.yml), uncomment `schedule:` and the line marked **A** (`'7 5-21 * * *'`), and push. Check under **Actions → Keep API warm** that the runs are green (or start one with *Run workflow*).

  What it costs (free tiers, on a month where nobody else uses the site; real use mostly overlaps with it):

  | | Per wake | Per month (17 wakes a day) | Free allowance |
  |---|---|---|---|
  | Render instance-hours | ~16 min (about a minute to start, then 15 min until it sleeps) | ~140 h | 750 h per workspace |
  | Neon compute | ~21 min (the minute sweep queries it while the API is up, then 5 min until it stops) at 0.25 CU | ~46 CU-hours | 100 CU-hours per project |

  Reminders are then at most about an hour late (GitHub's schedule can slip by a few minutes more). **Don't** ping around the clock or every 30 minutes: every 30 minutes would keep the database up about 70% of the time, ~130 CU-hours, and when Neon's 100 are used up it suspends the database until next month, which takes the whole site down. For the same reason, don't turn on both schedules in the workflow (they'd use ~95 of the 100). Without the schedule, reminders still go out whenever someone happens to be using the site.
- **On the tablet or phones:** open the site and choose *Add to Home Screen* (Safari: the share button; Chrome: the menu or the install prompt). It then opens full screen like an app, and the screen stays on during live games.
- **TV at the venue:** open `/tv` on the TV's browser (or a laptop on HDMI), log in once, and press the full-screen button. The browser stays logged in for up to 30 days of use.

- **Custom domain:** add it in Vercel → Project → Domains. Nothing changes on Render.
- **Avoid cold starts on chess night:** enable schedule **B** in `.github/workflows/keep-warm.yml` (instructions inside): every 14 minutes, 15:00–23:59 UTC, ~280 Render hours and ~70 Neon CU-hours a month. Use either this or the daily-game reminder schedule (A), not both. One always-on free instance would use about 744 of the 750 monthly hours, and more Neon compute than the free 100 CU-hours.
- **Backups:** Neon keeps a short restore window on the free plan. For peace of mind, run a periodic `pg_dump` from your own machine:
  `pg_dump "postgresql://<user>:<password>@<host>/<db>?sslmode=require" > trafonsjakk-$(date +%F).sql` (and don't commit the output).

---

## Before you push

- `git status` should show **no** `.env`, `.env.local` or `application-local.yml` files. They're git-ignored, but check anyway.
- Real secrets live **only** in Render's environment settings: `JWT_SECRET`, the `DATABASE_*` values, `BOOTSTRAP_INVITE_CODE`, `GOOGLE_CHAT_WEBHOOK_URL` and `PUSH_VAPID_PRIVATE_KEY`.
- The only credential-looking values in the repo are the documented local-dev placeholders (`trafonsjakk` DB password, `dev-only-insecure-jwt-secret…`, `let-me-in`). The prod profile refuses to start with the dev JWT secret.
- CI runs gitleaks on every push and fails the build if anything secret-shaped shows up.

## Updating

Push to `main`. Render rebuilds the API when `backend/**` changes (`buildFilter` in `render.yaml`); Vercel rebuilds the frontend. Flyway applies any new migrations on startup, and the API then adds any puzzles from the bundle that aren't in the database yet. Add a new migration with the next number (`V15__description.sql` after `V14__online_move_reminders.sql`) and never edit one that has been applied.

## Operating notes

| Situation | What happens |
|---|---|
| First visit after the API slept | The page shows skeletons while queries retry for up to about 50 s. Render wakes in roughly a minute; refresh if it takes longer. |
| Pending games while everything sleeps | Auto-confirm (48 h) runs on a schedule, on startup and before reads, so overdue games are confirmed the next time anyone opens the app. |
| Engine analysis | Nothing to set up: Vercel serves `frontend/public/engine` (Stockfish, about 7 MB) as static files with a one-year cache (`vercel.json`), and the work happens in each user's browser. |
| Online games while everything sleeps | The page of a clock game being played polls every second or two, which keeps the API awake. Clock games that someone abandons, and daily games past their deadline, are ended the next time anyone opens them or the lobby (or by the minute sweep while the API is up), so nothing is lost while it sleeps. A daily game's "your move" notification is sent when the move is made. |
| Daily-game reminders while everything sleeps | Sent by the API's minute sweep, so only while it's up. One that was due while it slept goes out at the first sweep after it wakes (about a minute after start), unless the deadline has passed (then the game is lost on time, as before). Each move is reminded at most once, even across restarts (`online_games.reminded_ply`). Keep them on time with the hourly wake-up above. |
| Puzzles | Nothing to set up: they're bundled with the API and loaded on startup. To update the set, rebuild the file with `scripts/build_puzzles.py` (see [DEVELOPMENT.md](DEVELOPMENT.md#puzzles)) and deploy; puzzles already in the database are kept. |
| Monthly awards while everything sleeps | A month is decided 3 days after it ends, hourly, on startup and before anyone reads the awards, so a sleeping server catches up the next time someone opens the app. Months are counted in Norwegian time (`app.awards.zone`). |
| Need to fix ratings | Admin → **Recompute ratings** replays every confirmed game. This is safe to run at any time. |
| Rotate `JWT_SECRET` | Change it in Render. Everyone is logged out once; nothing else is affected. |
| Leaked DB password | Reset it in Neon, update `DATABASE_PASSWORD` in Render. |
| Leaked push private key | Make a new key pair and put both in Render. Everyone has to turn notifications on again in Settings. |
| Leaked Google Chat webhook link | In the space, delete the webhook (Apps & integrations → Webhooks) and add a new one; put the new link in `GOOGLE_CHAT_WEBHOOK_URL`. |
| Chat messages stop | Admin → Google Chat → **Send a test message** says whether Google accepts them. The Render log says why one was dropped (it never shows the link). Messages that fail because Google is busy are retried twice. |

## Scaling past the free tier

Everything is stateless except the in-memory login-attempt counters (fine for one instance) and a few in-memory caches that are safe to have per instance (the puzzle lists, mistakes found in analysed games). If you run more than one API instance, move rate limiting to the database or Redis. Online games lock their rows and players in the database, so they're already safe across instances. Ratings recompute is serialised with a Postgres advisory lock, so it's already multi-instance safe.
