-- Chat between the two players of an online game, during and after it
CREATE TABLE online_chat_messages (
    id             BIGSERIAL PRIMARY KEY,
    online_game_id BIGINT       NOT NULL REFERENCES online_games (id) ON DELETE CASCADE,
    author_id      BIGINT       NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    body           VARCHAR(300) NOT NULL CHECK (length(btrim(body)) > 0),
    sent_at        TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX ix_online_chat_game ON online_chat_messages (online_game_id, id);
CREATE INDEX ix_online_chat_author ON online_chat_messages (author_id, sent_at);
