-- Online tournaments: the same formats (round-robin, knockout, Swiss), played as online games that the
-- server starts round by round and whose results it records itself. See docs/ARCHITECTURE.md §3.5a.

-- ---- the tournament: how it's played -----------------------------------------------------------------------

ALTER TABLE tournaments
    ADD COLUMN play_mode         VARCHAR(6)  NOT NULL DEFAULT 'OTB' CHECK (play_mode IN ('OTB', 'ONLINE')),
    -- the clock of every game (online only), as on a challenge
    ADD COLUMN tc_kind           VARCHAR(5)  CHECK (tc_kind IN ('LIVE', 'DAILY')),
    ADD COLUMN initial_seconds   INTEGER     NOT NULL DEFAULT 0,
    ADD COLUMN increment_seconds INTEGER     NOT NULL DEFAULT 0,
    ADD COLUMN days_per_move     INTEGER     NOT NULL DEFAULT 0,
    -- whether the games move the online rating
    ADD COLUMN rated             BOOLEAN     NOT NULL DEFAULT TRUE,
    -- start the next round as soon as the last game of a round ends (off: the organiser starts it)
    ADD COLUMN auto_advance      BOOLEAN     NOT NULL DEFAULT TRUE,
    -- clock tournaments: when everyone has agreed to play, shown on the page; auto_start: begin by itself then
    ADD COLUMN starts_at         TIMESTAMPTZ,
    ADD COLUMN auto_start        BOOLEAN     NOT NULL DEFAULT FALSE,
    -- the round whose games have been started (null before the start)
    ADD COLUMN online_round      INTEGER     CHECK (online_round >= 1),
    ADD CONSTRAINT ck_tournaments_play_mode CHECK (
        (play_mode = 'OTB' AND tc_kind IS NULL AND starts_at IS NULL AND NOT auto_start AND online_round IS NULL)
        OR (play_mode = 'ONLINE' AND (
            (tc_kind = 'LIVE' AND initial_seconds BETWEEN 60 AND 10800 AND increment_seconds BETWEEN 0 AND 60
                AND days_per_move = 0)
            OR (tc_kind = 'DAILY' AND days_per_move BETWEEN 1 AND 14 AND initial_seconds = 0 AND increment_seconds = 0
                AND starts_at IS NULL)))),
    ADD CONSTRAINT ck_tournaments_auto_start CHECK (NOT auto_start OR starts_at IS NOT NULL);

CREATE INDEX ix_tournaments_online_running ON tournaments (id)
    WHERE play_mode = 'ONLINE' AND status IN ('REGISTRATION', 'IN_PROGRESS');

-- A player who left a running online tournament: their remaining games are lost by forfeit
ALTER TABLE tournament_participants ADD COLUMN withdrawn_at TIMESTAMPTZ;

-- Who lost a match without playing it (didn't make a first move in time, or withdrew); BOTH: neither showed up
ALTER TABLE tournament_matches ADD COLUMN forfeit VARCHAR(5) CHECK (forfeit IN ('WHITE', 'BLACK', 'BOTH'));

-- ---- the games ---------------------------------------------------------------------------------------------

-- The pairing an online game was started for. A knockout match can have several (a drawn game is replayed).
ALTER TABLE online_games ADD COLUMN tournament_match_id BIGINT REFERENCES tournament_matches (id) ON DELETE SET NULL;
CREATE INDEX ix_online_games_match ON online_games (tournament_match_id) WHERE tournament_match_id IS NOT NULL;
-- One game being played per pairing: two results arriving at once can't start a round (or a replay) twice
CREATE UNIQUE INDEX ux_online_games_active_per_match ON online_games (tournament_match_id)
    WHERE tournament_match_id IS NOT NULL AND status = 'ACTIVE';

-- Tournament games: whether each player has opened the game. When White never makes a first move, Black wins
-- by forfeit if Black showed up, and otherwise neither gets the point. Set once, by a conditional UPDATE.
ALTER TABLE online_games
    ADD COLUMN white_present BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN black_present BOOLEAN NOT NULL DEFAULT FALSE;
