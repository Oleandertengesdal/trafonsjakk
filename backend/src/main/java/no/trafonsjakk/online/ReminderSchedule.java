package no.trafonsjakk.online;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;

/**
 * When to remind a player in a daily game that their move is due. Pure: the time, the deadline and the zone in,
 * a decision out.
 * <p>
 * The rule: {@link #WARNING} before the deadline. If that falls in the night ({@link #QUIET_FROM} to
 * {@link #QUIET_UNTIL}, local time), at {@link #EVENING} the evening before instead, so the group chat never
 * buzzes at night and the player still hears about it in time. Reminders are worked out on real time
 * (instants) and only the night is local, so summer time changes need nothing special.
 */
public final class ReminderSchedule {

    /** The club's time zone: the night is a Norwegian night. */
    public static final ZoneId ZONE = ZoneId.of("Europe/Oslo");
    /** How long before the deadline the player is reminded. */
    public static final Duration WARNING = Duration.ofHours(6);
    /** Nothing goes to the group chat from this time… */
    public static final LocalTime QUIET_FROM = LocalTime.of(23, 0);
    /** …until this time (exclusive: a reminder may go at 07:00). */
    public static final LocalTime QUIET_UNTIL = LocalTime.of(7, 0);
    /** A reminder that would fall in the night comes at this time the evening before. */
    public static final LocalTime EVENING = LocalTime.of(22, 0);
    /**
     * A reminder missed in the evening (the server was asleep) waits for the morning only if the player would
     * still have at least this long then; otherwise it goes to the player's own devices at once.
     */
    public static final Duration MORNING_MARGIN = Duration.ofHours(1);

    /** What to do about a pending move now. */
    public enum Action {
        /** Not yet (or wait for the morning). */
        NOT_YET,
        /** Remind: the group chat and the player's devices. */
        REMIND,
        /** Remind the player's devices only: it's night and the deadline comes before the morning. */
        PUSH_ONLY,
        /** The deadline has passed: the game is lost on time, nothing to remind about. */
        TOO_LATE
    }

    private ReminderSchedule() {
    }

    /** When a player whose move is due at {@code deadline} should be reminded. Never at night. */
    public static Instant remindAt(Instant deadline, ZoneId zone) {
        Instant mark = deadline.minus(WARNING);
        ZonedDateTime local = mark.atZone(zone);
        if (!quiet(local.toLocalTime())) {
            return mark;
        }
        LocalDate evening = local.toLocalTime().isBefore(QUIET_UNTIL) ? local.toLocalDate().minusDays(1) : local.toLocalDate();
        return ZonedDateTime.of(evening, EVENING, zone).toInstant();
    }

    /** Whether {@code t} is in the night, when nothing is posted to the group chat. */
    public static boolean quiet(Instant t, ZoneId zone) {
        return quiet(t.atZone(zone).toLocalTime());
    }

    private static boolean quiet(LocalTime t) {
        return !t.isBefore(QUIET_FROM) || t.isBefore(QUIET_UNTIL);
    }

    /** The end of the night {@code t} is in. */
    static Instant morningAfter(Instant t, ZoneId zone) {
        ZonedDateTime local = t.atZone(zone);
        LocalDate day = local.toLocalTime().isBefore(QUIET_UNTIL) ? local.toLocalDate() : local.toLocalDate().plusDays(1);
        return ZonedDateTime.of(day, QUIET_UNTIL, zone).toInstant();
    }

    /**
     * What to do at {@code now} about a move due at {@code deadline}, not yet reminded. A reminder whose time has
     * come is sent even if late (the server may have been asleep), but never after the deadline, and a late one
     * isn't posted at night: it waits for the morning, or, if the deadline comes first, goes to the player only.
     */
    public static Action decide(Instant deadline, Instant now, ZoneId zone) {
        if (!now.isBefore(deadline)) {
            return Action.TOO_LATE;
        }
        if (now.isBefore(remindAt(deadline, zone))) {
            return Action.NOT_YET;
        }
        if (!quiet(now, zone)) {
            return Action.REMIND;
        }
        return deadline.isBefore(morningAfter(now, zone).plus(MORNING_MARGIN)) ? Action.PUSH_ONLY : Action.NOT_YET;
    }
}
