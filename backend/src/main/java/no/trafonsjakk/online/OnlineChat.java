package no.trafonsjakk.online;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import no.trafonsjakk.common.ApiException;
import no.trafonsjakk.online.OnlineDtos.ChatMessageDto;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * The chat between the two players of an online game. Spectators neither see nor write it. It stays open
 * after the game ("gg"). Messages are plain text; the page shows them as text, never as HTML.
 */
@Component
class OnlineChat {

    static final int MAX_LENGTH = 300;
    /** Shown on the page: older messages stay in the database (and in the players' data export). */
    static final int SHOWN = 100;
    /** At most this many messages per player per {@link #BURST_WINDOW}. */
    static final int BURST = 5;
    static final Duration BURST_WINDOW = Duration.ofSeconds(10);
    /** A game's chat isn't a messaging service. */
    static final int MAX_PER_PLAYER = 300;

    private final JdbcTemplate jdbc;

    OnlineChat(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Checks and stores a message. Call with the game row locked, so the limits can't be raced. */
    void say(long onlineGameId, long authorId, String raw, Instant now) {
        String text = clean(raw);
        if (text.isEmpty() || text.length() > MAX_LENGTH) {
            throw ApiException.badRequest("online.chat_invalid", "A message has 1 to " + MAX_LENGTH + " characters")
                    .with("max", MAX_LENGTH);
        }
        Integer recent = jdbc.queryForObject("""
                SELECT count(*) FROM online_chat_messages WHERE online_game_id = ? AND author_id = ? AND sent_at > ?""",
                Integer.class, onlineGameId, authorId, Timestamp.from(now.minus(BURST_WINDOW)));
        if (recent != null && recent >= BURST) {
            throw ApiException.tooManyRequests("online.chat_too_fast", "Slow down a little", BURST_WINDOW);
        }
        Integer total = jdbc.queryForObject("SELECT count(*) FROM online_chat_messages WHERE online_game_id = ? AND author_id = ?",
                Integer.class, onlineGameId, authorId);
        if (total != null && total >= MAX_PER_PLAYER) {
            throw ApiException.conflict("online.chat_full", "That's enough chat for one game");
        }
        jdbc.update("INSERT INTO online_chat_messages (online_game_id, author_id, body, sent_at) VALUES (?, ?, ?, ?)",
                onlineGameId, authorId, text, Timestamp.from(now));
    }

    /** The latest {@link #SHOWN} messages, oldest first. */
    List<ChatMessageDto> messages(long onlineGameId) {
        return jdbc.query("""
                SELECT * FROM (SELECT id, author_id, body, sent_at FROM online_chat_messages
                               WHERE online_game_id = ? ORDER BY id DESC LIMIT ?) m ORDER BY id""",
                (rs, i) -> new ChatMessageDto(rs.getLong("id"), rs.getLong("author_id"), rs.getString("body"),
                        rs.getTimestamp("sent_at").toInstant()),
                onlineGameId, SHOWN);
    }

    /** One line of text: control characters (newlines included) become spaces, and runs of spaces one. */
    static String clean(String raw) {
        return raw == null ? "" : raw.replaceAll("\\p{Cntrl}", " ").replaceAll("\\s{2,}", " ").strip();
    }
}
