-- Chess puzzles from the Lichess puzzle database (public domain, CC0), bundled with the app and loaded into
-- `puzzles` on startup (PuzzleImporter). Lichess format: `fen` is the position before the opponent's move,
-- `moves` (UCI, space-separated) starts with that move, then the solver's, the opponent's reply, ...

CREATE TABLE puzzles (
    id               VARCHAR(10)  PRIMARY KEY,
    fen              VARCHAR(100) NOT NULL,
    moves            TEXT         NOT NULL,
    -- Lichess's rating of the puzzle; fixed here
    rating           INTEGER      NOT NULL,
    rating_deviation INTEGER      NOT NULL,
    popularity       INTEGER      NOT NULL,
    plays            INTEGER      NOT NULL,
    themes           TEXT[]       NOT NULL DEFAULT '{}',
    game_url         VARCHAR(200),
    opening_tags     TEXT[]       NOT NULL DEFAULT '{}'
);
CREATE INDEX ix_puzzles_rating ON puzzles (rating);
CREATE INDEX ix_puzzles_themes ON puzzles USING GIN (themes);

-- Each player's puzzle rating (Glicko-2, the puzzle as the opponent), and counts over rated attempts.
CREATE TABLE puzzle_ratings (
    user_id         BIGINT           PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    rating          DOUBLE PRECISION NOT NULL DEFAULT 1500,
    rd              DOUBLE PRECISION NOT NULL DEFAULT 350,
    volatility      DOUBLE PRECISION NOT NULL DEFAULT 0.06,
    attempts        INTEGER          NOT NULL DEFAULT 0,
    solved          INTEGER          NOT NULL DEFAULT 0,
    -- rated puzzles solved in a row now, and the most ever
    streak          INTEGER          NOT NULL DEFAULT 0,
    best_streak     INTEGER          NOT NULL DEFAULT 0,
    last_attempt_at TIMESTAMPTZ,
    -- the trainer puzzle handed out and not played yet, and when: it comes back until it's played, so
    -- reloading the page doesn't skip it (see PuzzleService.next)
    current_puzzle    VARCHAR(10)    REFERENCES puzzles (id) ON DELETE SET NULL,
    current_served_at TIMESTAMPTZ
);
CREATE INDEX ix_puzzle_ratings_rating ON puzzle_ratings (rating);

-- Every try at a puzzle. Only a player's first try at each puzzle is rated.
CREATE TABLE puzzle_attempts (
    id            BIGSERIAL        PRIMARY KEY,
    user_id       BIGINT           NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    puzzle_id     VARCHAR(10)      NOT NULL REFERENCES puzzles (id) ON DELETE CASCADE,
    solved        BOOLEAN          NOT NULL,
    rated         BOOLEAN          NOT NULL,
    seconds       INTEGER          NOT NULL CHECK (seconds BETWEEN 0 AND 3600),
    -- equal when not rated
    rating_before DOUBLE PRECISION NOT NULL,
    rating_after  DOUBLE PRECISION NOT NULL,
    -- DAILY: the day's puzzle (Europe/Oslo)
    source        VARCHAR(7)       NOT NULL CHECK (source IN ('TRAINER', 'DAILY')),
    attempted_at  TIMESTAMPTZ      NOT NULL DEFAULT now()
);
CREATE INDEX ix_puzzle_attempts_user_puzzle ON puzzle_attempts (user_id, puzzle_id);
CREATE UNIQUE INDEX ux_puzzle_attempts_rated ON puzzle_attempts (user_id, puzzle_id) WHERE rated;
CREATE INDEX ix_puzzle_attempts_user_time ON puzzle_attempts (user_id, attempted_at) WHERE rated;
CREATE INDEX ix_puzzle_attempts_puzzle_time ON puzzle_attempts (puzzle_id, attempted_at);

-- Puzzle Rush: the puzzles served (in order); score and finished_at are set when the run is handed in.
CREATE TABLE puzzle_rush_runs (
    id          BIGSERIAL   PRIMARY KEY,
    user_id     BIGINT      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    mode        VARCHAR(13) NOT NULL CHECK (mode IN ('THREE_MINUTES', 'FIVE_MINUTES', 'SURVIVAL')),
    puzzle_ids  TEXT[]      NOT NULL,
    score       INTEGER     CHECK (score >= 0),
    started_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ,
    CONSTRAINT ck_puzzle_rush_runs_finished CHECK ((score IS NULL) = (finished_at IS NULL))
);
CREATE INDEX ix_puzzle_rush_runs_best ON puzzle_rush_runs (mode, user_id, score) WHERE finished_at IS NOT NULL;
