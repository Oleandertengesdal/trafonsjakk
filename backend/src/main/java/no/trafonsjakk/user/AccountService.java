package no.trafonsjakk.user;

import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import no.trafonsjakk.auth.LoginAttemptService;
import no.trafonsjakk.auth.TokenService;
import no.trafonsjakk.common.ApiException;
import no.trafonsjakk.common.ClientAddress;
import no.trafonsjakk.common.CurrentUser;
import no.trafonsjakk.live.LiveGameRepository;
import no.trafonsjakk.online.OnlineGameService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * A person's own data: download all of it, or delete the account.
 * <p>
 * Deleting keeps the games, because they're the opponents' history and ratings too, but removes the person:
 * the name becomes {@link #DELETED_NAME}, the username {@code deleted_<id>}, the password can never match,
 * and their comments, likes and kudos go. Comments that others replied to keep their place without text,
 * the same as when a comment is deleted normally.
 */
@Service
public class AccountService {

    public static final String DELETED_NAME = "Slettet spiller";
    public static final String DELETED_PREFIX = "deleted_";

    private static final SecureRandom RANDOM = new SecureRandom();

    private final UserRepository users;
    private final JdbcTemplate jdbc;
    private final PasswordEncoder passwordEncoder;
    private final LoginAttemptService attempts;
    private final TokenService tokens;
    private final LiveGameRepository live;
    private final OnlineGameService online;
    private final TransactionTemplate tx;

    public AccountService(UserRepository users, JdbcTemplate jdbc, PasswordEncoder passwordEncoder,
                          LoginAttemptService attempts, TokenService tokens, LiveGameRepository live,
                          OnlineGameService online, PlatformTransactionManager txManager) {
        this.online = online;
        this.tx = new TransactionTemplate(txManager);
        this.users = users;
        this.jdbc = jdbc;
        this.passwordEncoder = passwordEncoder;
        this.attempts = attempts;
        this.tokens = tokens;
        this.live = live;
    }

    /** Everything stored about the person, as plain JSON-friendly maps. */
    @Transactional(readOnly = true)
    public Map<String, Object> export(CurrentUser actor) {
        long id = actor.id();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("exportedAt", Instant.now());
        out.put("account", rows("""
                select username, real_name, role, created_at, rating, rating_deviation, rated_games, peak_rating, last_game_at,
                       online_rating, online_rating_deviation, online_rated_games, online_peak_rating, online_last_game_at
                from users where id = ?""", id).getFirst());
        out.put("games", rows("""
                select g.id, w.username as white, b.username as black, g.result, g.status, g.played_at, g.opening, g.eco,
                       g.notes, g.moves, g.dispute_reason, r.username as reported_by, g.created_at, g.mode, g.time_control
                from games g join users w on w.id = g.white_id join users b on b.id = g.black_id
                join users r on r.id = g.reported_by
                where g.white_id = ? or g.black_id = ? order by g.played_at, g.id""", id, id));
        out.put("ratingHistory", rows("""
                select game_id, pool, rating_before, rating_after, rd_after, played_at
                from rating_history where user_id = ? order by played_at, id""", id));
        out.put("comments", rows("""
                select id, game_id, parent_id, body, created_at, edited_at, deleted_at
                from game_comments where author_id = ? order by created_at, id""", id));
        out.put("commentLikes", rows("select comment_id, created_at from comment_likes where user_id = ? order by created_at", id));
        out.put("kudosGiven", rows("select game_id, created_at from game_kudos where user_id = ? order by created_at", id));
        out.put("monthlyAwards", rows("""
                select month, kind, games, points, rating_change from monthly_awards where user_id = ? order by month, kind""", id));
        out.put("tournaments", rows("""
                select t.id, t.name, t.format, t.status, p.seed, p.joined_at
                from tournament_participants p join tournaments t on t.id = p.tournament_id
                where p.user_id = ? order by p.joined_at""", id));
        out.put("liveGames", rows("""
                select l.id, w.username as white, b.username as black, l.status, l.moves, l.game_id, l.started_at, l.updated_at
                from live_games l join users w on w.id = l.white_id join users b on b.id = l.black_id
                where l.white_id = ? or l.black_id = ? order by l.started_at""", id, id));
        out.put("onlineGames", rows("""
                select o.id, w.username as white, b.username as black, o.rated, o.kind, o.initial_seconds, o.increment_seconds,
                       o.days_per_move, o.status, o.result, o.end_reason, o.moves, o.game_id, o.started_at, o.ended_at
                from online_games o join users w on w.id = o.white_id join users b on b.id = o.black_id
                where o.white_id = ? or o.black_id = ? order by o.started_at, o.id""", id, id));
        out.put("onlineChat", rows("""
                select online_game_id, body as text, sent_at
                from online_chat_messages where author_id = ? order by sent_at, id""", id));
        out.put("puzzleRating", rows("""
                select rating, rd, volatility, attempts, solved, streak, best_streak, last_attempt_at
                from puzzle_ratings where user_id = ?""", id));
        out.put("puzzleAttempts", rows("""
                select puzzle_id, solved, rated, seconds, rating_before, rating_after, source, attempted_at
                from puzzle_attempts where user_id = ? order by attempted_at, id""", id));
        out.put("puzzleRushRuns", rows("""
                select mode, score, started_at, finished_at
                from puzzle_rush_runs where user_id = ? order by started_at, id""", id));
        // Which browsers get notifications, not their keys
        out.put("pushSubscriptions", rows("""
                select endpoint, created_at from push_subscriptions where user_id = ? order by created_at, id""", id));
        out.put("improveAttempts", rows("""
                select game_id, ply, solved, attempted_at
                from improve_attempts where user_id = ? order by attempted_at, id""", id));
        out.put("onlineChallenges", rows("""
                select c.id, c.created_by = ? as created_by_me, o.username as opponent, c.colour, c.rated, c.kind,
                       c.initial_seconds, c.increment_seconds, c.days_per_move, c.status, c.created_at, c.expires_at
                from online_challenges c left join users o on o.id = c.opponent_id
                where c.created_by = ? or c.opponent_id = ? order by c.created_at, c.id""", id, id, id));
        out.put("invitesCreated", rows("""
                select created_at, expires_at, max_uses, use_count, revoked_at
                from invite_codes where created_by = ? order by created_at""", id));
        return out;
    }

    /**
     * Needs the current password, guarded by the same lockout as logging in. Once the account is gone, the person is
     * withdrawn from online tournaments being played, so nobody waits for their moves.
     */
    public void delete(CurrentUser actor, String password, ClientAddress from) {
        tx.executeWithoutResult(s -> remove(actor, password, from));
        online.withdrawInactive(actor.id());
    }

    private void remove(CurrentUser actor, String password, ClientAddress from) {
        User u = users.findById(actor.id()).orElseThrow(() -> ApiException.unauthorized("auth.not_logged_in", "Not logged in"));
        attempts.assertPasswordCheckAllowed(u.getId());
        if (password == null || !passwordEncoder.matches(password, u.getPasswordHash())) {
            attempts.recordPasswordCheckFailure(u.getId(), u.getUsername(), from);
            throw ApiException.badRequest("auth.wrong_current_password", "Your current password is incorrect");
        }
        if (u.getRole() == Role.ADMIN && users.countByRoleAndEnabledTrue(Role.ADMIN) <= 1) {
            throw ApiException.conflict("account.last_admin", "Make someone else an admin before you delete your account");
        }
        long id = u.getId();
        Instant now = Instant.now();

        jdbc.update("delete from comment_likes where user_id = ? or comment_id in (select id from game_comments where author_id = ?)", id, id);
        // A thread start that someone else replied to keeps its place, without text, so the replies still make sense
        jdbc.update("""
                update game_comments c set body = '', deleted_at = coalesce(c.deleted_at, ?)
                where c.author_id = ? and c.parent_id is null
                  and exists (select 1 from game_comments r where r.parent_id = c.id and r.author_id <> ?)""",
                Timestamp.from(now), id, id);
        jdbc.update("delete from game_comments where author_id = ? and (parent_id is not null or deleted_at is null)", id);
        jdbc.update("""
                delete from game_comments c where c.parent_id is null and c.deleted_at is not null
                  and not exists (select 1 from game_comments r where r.parent_id = c.id)""");
        jdbc.update("delete from game_kudos where user_id = ?", id);
        jdbc.update("delete from online_chat_messages where author_id = ?", id);
        jdbc.update("delete from improve_attempts where user_id = ?", id);
        // Puzzle results go too: the anonymised account mustn't stay on the puzzle leaderboards
        jdbc.update("delete from puzzle_attempts where user_id = ?", id);
        jdbc.update("delete from puzzle_rush_runs where user_id = ?", id);
        jdbc.update("delete from puzzle_ratings where user_id = ?", id);
        jdbc.update("delete from password_reset_tokens where user_id = ?", id);
        jdbc.update("delete from push_subscriptions where user_id = ?", id);
        jdbc.update("update invite_codes set revoked_at = ? where created_by = ? and revoked_at is null", Timestamp.from(now), id);
        live.abandonAllFor(id, now);
        // Out of tournaments that haven't started. Each is locked first, as for every change to its players: one that
        // is being started right now is waited for, and then no longer matches.
        List<Long> joined = jdbc.queryForList("""
                select t.id from tournaments t where t.status = 'REGISTRATION'
                  and exists (select 1 from tournament_participants p where p.tournament_id = t.id and p.user_id = ?)
                order by t.id for update of t""", Long.class, id);
        joined.forEach(t -> jdbc.update("delete from tournament_participants where tournament_id = ? and user_id = ?", t, id));
        // Online games they're in stop without a result (a tournament's are lost instead: see withdrawInactive), and
        // their challenges are withdrawn
        jdbc.update("""
                update online_games set status = 'ABORTED', ended_at = ?, draw_offer_by = null, version = version + 1
                where status = 'ACTIVE' and tournament_match_id is null and (white_id = ? or black_id = ?)""", Timestamp.from(now), id, id);
        jdbc.update("update online_challenges set status = 'CANCELLED' where status = 'OPEN' and (created_by = ? or opponent_id = ?)", id, id);
        tokens.revokeAllForUser(id);

        byte[] noise = new byte[16];
        RANDOM.nextBytes(noise);
        // Not a BCrypt hash, so no password can ever match it
        u.anonymise(DELETED_PREFIX + id, DELETED_NAME, "!deleted!" + HexFormat.of().formatHex(noise), now);
    }

    private List<Map<String, Object>> rows(String sql, Object... args) {
        return jdbc.queryForList(sql, args).stream().map(AccountService::plain).toList();
    }

    /** JDBC hands back SQL date types; turn them into values JSON shows as readable dates. */
    private static Map<String, Object> plain(Map<String, Object> row) {
        Map<String, Object> out = new LinkedHashMap<>();
        row.forEach((k, v) -> out.put(camel(k), switch (v) {
            case Timestamp t -> t.toInstant();
            case java.sql.Date d -> d.toLocalDate();
            case null -> null;
            default -> v;
        }));
        return out;
    }

    private static String camel(String column) {
        StringBuilder sb = new StringBuilder();
        boolean up = false;
        for (char c : column.toCharArray()) {
            if (c == '_') {
                up = true;
            } else {
                sb.append(up ? Character.toUpperCase(c) : c);
                up = false;
            }
        }
        return sb.toString();
    }
}
