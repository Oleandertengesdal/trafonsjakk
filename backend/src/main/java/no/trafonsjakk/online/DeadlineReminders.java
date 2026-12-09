package no.trafonsjakk.online;

import java.time.Instant;
import java.util.List;
import java.util.Objects;
import no.trafonsjakk.chess.Color;
import no.trafonsjakk.notify.ChatEvents;
import no.trafonsjakk.online.ReminderSchedule.Action;
import no.trafonsjakk.push.PushEvents;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Reminds a player in a daily game that their move is due ({@link ReminderSchedule}): a message in the group's
 * Google Chat space and a push notification to their own devices. Once per move: the game row remembers the ply
 * that was reminded, set with a conditional UPDATE, so only one of two sweeps running at once (or two servers)
 * sends it, and a restart doesn't send it again. Before both players have moved there's no reminder: missing
 * one of the first moves only calls the game off.
 * <p>
 * Runs every minute while the API is up. The free API sleeps when idle, so a reminder whose time came while it
 * slept goes out at the next sweep after it wakes, unless the deadline has passed by then.
 */
@Component
public class DeadlineReminders {

    private final OnlineGameRepository onlineGames;
    private final ApplicationEventPublisher events;
    private final JdbcTemplate jdbc;
    private final TransactionTemplate tx;
    private final TransactionTemplate readOnly;

    public DeadlineReminders(OnlineGameRepository onlineGames, ApplicationEventPublisher events, JdbcTemplate jdbc,
                             PlatformTransactionManager txManager) {
        this.onlineGames = onlineGames;
        this.events = events;
        this.jdbc = jdbc;
        this.tx = new TransactionTemplate(txManager);
        this.readOnly = new TransactionTemplate(txManager);
        this.readOnly.setReadOnly(true);
    }

    private record Due(long gameId, int ply, Instant deadline, long playerId, String player, String opponent, Action action) {
    }

    @Scheduled(fixedDelayString = "PT1M", initialDelayString = "PT1M")
    public void sweep() {
        remind(Instant.now());
    }

    /** Sends the reminders due at {@code now}. Returns how many this call sent. */
    public int remind(Instant now) {
        List<Due> due = readOnly.execute(s -> onlineGames.findActive().stream()
                .filter(g -> !g.timeControl().live() && g.getPlies() >= 2 && !Objects.equals(g.getRemindedPly(), g.getPlies()))
                .map(g -> {
                    Clock c = g.clock();
                    Color side = c.toMove();
                    return new Due(g.getId(), g.getPlies(), c.deadline(), g.player(side).getId(), g.player(side).getRealName(),
                            g.player(side.other()).getRealName(), ReminderSchedule.decide(c.deadline(), now, ReminderSchedule.ZONE));
                })
                .filter(d -> d.action() == Action.REMIND || d.action() == Action.PUSH_ONLY)
                .toList());
        int sent = 0;
        for (Due d : due) {
            if (Boolean.TRUE.equals(tx.execute(s -> claim(d, now)))) {
                sent++;
            }
        }
        return sent;
    }

    /** Marks the move as reminded and sends the reminder (once the transaction commits). False if someone else did. */
    private boolean claim(Due d, Instant now) {
        int claimed = jdbc.update("UPDATE online_games SET reminded_ply = ? WHERE id = ? AND status = 'ACTIVE' AND plies = ? "
                + "AND reminded_ply IS DISTINCT FROM ?", d.ply(), d.gameId(), d.ply(), d.ply());
        if (claimed != 1) {
            return false;
        }
        if (d.action() == Action.REMIND) {
            events.publishEvent(new ChatEvents.DeadlineSoon(d.gameId(), d.player(), d.opponent(), d.deadline(), now));
        }
        events.publishEvent(new PushEvents.DeadlineSoon(d.gameId(), d.playerId(), d.opponent(), d.deadline(), now));
        return true;
    }
}
