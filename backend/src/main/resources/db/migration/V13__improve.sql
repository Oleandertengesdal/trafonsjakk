-- "Improve your game": every try at finding the better move in a position where the player went wrong in one of
-- their own games (the mistakes themselves are worked out from game_analyses, not stored).
-- moves_hash: the move text the try was made on (as game_analyses.moves_hash); after the moves are changed, the
-- same ply can be another position, so older tries no longer count.
CREATE TABLE improve_attempts (
    id           BIGSERIAL   PRIMARY KEY,
    user_id      BIGINT      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    game_id      BIGINT      NOT NULL REFERENCES games (id) ON DELETE CASCADE,
    ply          INT         NOT NULL CHECK (ply >= 1),
    moves_hash   CHAR(64)    NOT NULL,
    solved       BOOLEAN     NOT NULL,
    attempted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX improve_attempts_lookup ON improve_attempts (user_id, game_id, ply);
CREATE INDEX improve_attempts_game ON improve_attempts (game_id);
