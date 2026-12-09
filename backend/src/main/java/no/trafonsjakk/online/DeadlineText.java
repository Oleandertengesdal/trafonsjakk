package no.trafonsjakk.online;

import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;

/** How a move's deadline is put in the reminders (chat and push), in Norwegian. */
public final class DeadlineText {

    private static final String[] DAYS = {"mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag", "søndag"};

    private DeadlineText() {
    }

    /** "under 6 timer", "under én time": always true, in whole hours rounded up. */
    public static String timeLeft(Duration left) {
        long hours = Math.ceilDiv(Math.max(0, left.toMinutes()), 60);
        return hours <= 1 ? "under én time" : "under " + hours + " timer";
    }

    /** "kl. 21:30 (søndag)", local time. */
    public static String due(Instant deadline, ZoneId zone) {
        ZonedDateTime t = deadline.atZone(zone);
        return "kl. %02d:%02d (%s)".formatted(t.getHour(), t.getMinute(), day(t.getDayOfWeek()));
    }

    private static String day(DayOfWeek d) {
        return DAYS[d.getValue() - 1];
    }
}
