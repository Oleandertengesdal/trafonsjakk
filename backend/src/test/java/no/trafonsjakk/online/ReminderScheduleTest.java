package no.trafonsjakk.online;

import static no.trafonsjakk.online.ReminderSchedule.Action.NOT_YET;
import static no.trafonsjakk.online.ReminderSchedule.Action.PUSH_ONLY;
import static no.trafonsjakk.online.ReminderSchedule.Action.REMIND;
import static no.trafonsjakk.online.ReminderSchedule.Action.TOO_LATE;
import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class ReminderScheduleTest {

    private static final ZoneId OSLO = ZoneId.of("Europe/Oslo");

    /** A time in Oslo, "2026-12-08T15:30". */
    private static Instant oslo(String local) {
        return LocalDateTime.parse(local).atZone(OSLO).toInstant();
    }

    private static Instant remindAt(String deadline) {
        return ReminderSchedule.remindAt(oslo(deadline), OSLO);
    }

    @Test
    void theConstantsAreTheRule() {
        assertThat(ReminderSchedule.ZONE).isEqualTo(OSLO);
        assertThat(ReminderSchedule.WARNING).isEqualTo(Duration.ofHours(6));
        assertThat(ReminderSchedule.QUIET_FROM).hasToString("23:00");
        assertThat(ReminderSchedule.QUIET_UNTIL).hasToString("07:00");
        assertThat(ReminderSchedule.EVENING).hasToString("22:00");
        assertThat(ReminderSchedule.MORNING_MARGIN).isEqualTo(Duration.ofHours(1));
    }

    // ---- remindAt -----------------------------------------------------------------------------------------

    @ParameterizedTest(name = "deadline {0} → remind {1}")
    @CsvSource({
            // Daytime: six hours before
            "2026-12-08T21:30, 2026-12-08T15:30",
            "2026-12-08T18:00, 2026-12-08T12:00",
            "2026-12-08T13:00, 2026-12-08T07:00", // six-hour mark exactly when the night ends: not quiet
            "2026-12-09T04:59, 2026-12-08T22:59", // mark just before the night: as it is
            // Six-hour mark at night: 22:00 the evening before
            "2026-12-09T05:00, 2026-12-08T22:00", // mark exactly 23:00: quiet
            "2026-12-09T05:30, 2026-12-08T22:00", // mark 23:30, same evening
            "2026-12-09T06:00, 2026-12-08T22:00", // mark at midnight
            "2026-12-09T08:00, 2026-12-08T22:00", // mark 02:00, past midnight: the evening before
            "2026-12-09T12:59, 2026-12-08T22:00", // mark 06:59: still the evening before
    })
    void sixHoursBeforeUnlessThatIsAtNight(String deadline, String expected) {
        assertThat(remindAt(deadline)).isEqualTo(oslo(expected));
    }

    @Test
    void aNightReminderComesAtMostFifteenHoursEarly() {
        // The earliest: a mark at 06:59 is moved back to 22:00, nine hours earlier
        Instant deadline = oslo("2026-12-09T12:59");
        assertThat(Duration.between(remindAt("2026-12-09T12:59"), deadline)).isEqualTo(Duration.ofHours(14).plusMinutes(59));
    }

    @Test
    void springForward() {
        // Oslo, Sunday 29 March 2026: 02:00 becomes 03:00. Mark 01:30 (UTC+1) → 22:00 Saturday (UTC+1)
        assertThat(remindAt("2026-03-29T08:30")).isEqualTo(oslo("2026-03-28T22:00"));
        assertThat(remindAt("2026-03-29T08:30")).isEqualTo(Instant.parse("2026-03-28T21:00:00Z"));
        // Deadline 09:30 CEST = 07:30 UTC; six hours earlier is 01:30 UTC = 03:30 CEST: quiet
        assertThat(ReminderSchedule.remindAt(Instant.parse("2026-03-29T07:30:00Z"), OSLO)).isEqualTo(oslo("2026-03-28T22:00"));
        // Deadline 13:30 CEST (11:30 UTC): six real hours earlier is 05:30 UTC = 07:30 CEST, after the night
        assertThat(ReminderSchedule.remindAt(Instant.parse("2026-03-29T11:30:00Z"), OSLO)).isEqualTo(Instant.parse("2026-03-29T05:30:00Z"));
        // Deadline 12:30 CEST (10:30 UTC): 04:30 UTC = 06:30 CEST: quiet
        assertThat(ReminderSchedule.remindAt(Instant.parse("2026-03-29T10:30:00Z"), OSLO)).isEqualTo(Instant.parse("2026-03-28T21:00:00Z"));
        // Monday's evening reminders are at 22:00 summer time
        assertThat(remindAt("2026-03-30T08:00")).isEqualTo(Instant.parse("2026-03-29T20:00:00Z"));
    }

    @Test
    void fallBack() {
        // Oslo, Sunday 25 October 2026: 03:00 becomes 02:00 again. Saturday's 22:00 is still summer time
        assertThat(remindAt("2026-10-25T07:00")).isEqualTo(Instant.parse("2026-10-24T20:00:00Z"));
        // Deadline 12:30 CET (11:30 UTC): six real hours before is 05:30 UTC = 06:30 CET: quiet
        assertThat(ReminderSchedule.remindAt(Instant.parse("2026-10-25T11:30:00Z"), OSLO)).isEqualTo(Instant.parse("2026-10-24T20:00:00Z"));
        // Deadline 13:00 CET (12:00 UTC): 06:00 UTC = 07:00 CET, exactly when the night ends
        assertThat(ReminderSchedule.remindAt(Instant.parse("2026-10-25T12:00:00Z"), OSLO)).isEqualTo(Instant.parse("2026-10-25T06:00:00Z"));
        // The repeated hour: 02:30 happens twice and is quiet both times
        Instant firstHalfPast2 = Instant.parse("2026-10-25T00:30:00Z");
        Instant secondHalfPast2 = Instant.parse("2026-10-25T01:30:00Z");
        assertThat(ReminderSchedule.remindAt(firstHalfPast2.plus(ReminderSchedule.WARNING), OSLO)).isEqualTo(Instant.parse("2026-10-24T20:00:00Z"));
        assertThat(ReminderSchedule.remindAt(secondHalfPast2.plus(ReminderSchedule.WARNING), OSLO)).isEqualTo(Instant.parse("2026-10-24T20:00:00Z"));
        // Sunday evening is winter time
        assertThat(remindAt("2026-10-26T08:00")).isEqualTo(Instant.parse("2026-10-25T21:00:00Z"));
    }

    @Test
    void theReminderIsAlwaysOutsideTheNightAndNeverLaterThanSixHoursBefore() {
        Instant from = oslo("2026-03-27T00:00");
        for (Instant deadline = from; deadline.isBefore(from.plus(Duration.ofDays(220))); deadline = deadline.plus(Duration.ofMinutes(7))) {
            Instant at = ReminderSchedule.remindAt(deadline, OSLO);
            assertThat(ReminderSchedule.quiet(at, OSLO)).as("deadline %s", deadline).isFalse();
            assertThat(at).as("deadline %s", deadline).isBeforeOrEqualTo(deadline.minus(ReminderSchedule.WARNING));
            assertThat(Duration.between(at, deadline)).as("deadline %s", deadline).isLessThanOrEqualTo(Duration.ofHours(16));
        }
    }

    @Test
    void oneDayAndSevenDayGames() {
        // A one-day game: moved at 14:00, deadline 14:00 the next day, reminded at 08:00 that morning
        Instant moved = oslo("2026-12-08T14:00");
        assertThat(ReminderSchedule.remindAt(moved.plus(Duration.ofDays(1)), OSLO)).isEqualTo(oslo("2026-12-09T08:00"));
        // Moved at 09:00: deadline 09:00, the six-hour mark is 03:00, so 22:00 the evening the move was made
        moved = oslo("2026-12-08T09:00");
        assertThat(ReminderSchedule.remindAt(moved.plus(Duration.ofDays(1)), OSLO)).isEqualTo(oslo("2026-12-08T22:00"));
        // A seven-day game: the same rule, a week later
        assertThat(ReminderSchedule.remindAt(moved.plus(Duration.ofDays(7)), OSLO)).isEqualTo(oslo("2026-12-14T22:00"));
        assertThat(ReminderSchedule.remindAt(oslo("2026-12-08T19:45").plus(Duration.ofDays(7)), OSLO)).isEqualTo(oslo("2026-12-15T13:45"));
    }

    @Test
    void anyZone() {
        ZoneId utc = ZoneOffset.UTC;
        assertThat(ReminderSchedule.remindAt(Instant.parse("2026-12-09T09:00:00Z"), utc)).isEqualTo(Instant.parse("2026-12-08T22:00:00Z"));
        assertThat(ReminderSchedule.remindAt(Instant.parse("2026-12-09T15:00:00Z"), utc)).isEqualTo(Instant.parse("2026-12-09T09:00:00Z"));
    }

    // ---- quiet --------------------------------------------------------------------------------------------

    @ParameterizedTest(name = "{0} quiet: {1}")
    @CsvSource({
            "2026-12-08T22:59:59, false",
            "2026-12-08T23:00, true",
            "2026-12-09T00:00, true",
            "2026-12-09T06:59:59, true",
            "2026-12-09T07:00, false",
            "2026-12-09T12:00, false",
    })
    void theNightIsFromElevenToSeven(String local, boolean quiet) {
        assertThat(ReminderSchedule.quiet(oslo(local), OSLO)).isEqualTo(quiet);
    }

    // ---- decide -------------------------------------------------------------------------------------------

    private static ReminderSchedule.Action decide(String deadline, String now) {
        return ReminderSchedule.decide(oslo(deadline), oslo(now), OSLO);
    }

    @Test
    void remindsFromTheTimeUntilTheDeadline() {
        assertThat(decide("2026-12-08T21:30", "2026-12-08T15:29:59")).isEqualTo(NOT_YET);
        assertThat(decide("2026-12-08T21:30", "2026-12-08T15:30")).isEqualTo(REMIND);
        assertThat(decide("2026-12-08T21:30", "2026-12-08T21:29:59")).isEqualTo(REMIND);
        assertThat(decide("2026-12-08T21:30", "2026-12-08T21:30")).isEqualTo(TOO_LATE);
        assertThat(decide("2026-12-08T21:30", "2026-12-09T10:00")).isEqualTo(TOO_LATE);
    }

    @Test
    void aNightDeadlineIsRemindedTheEveningBefore() {
        assertThat(decide("2026-12-09T08:00", "2026-12-08T21:59")).isEqualTo(NOT_YET);
        assertThat(decide("2026-12-09T08:00", "2026-12-08T22:00")).isEqualTo(REMIND);
        assertThat(decide("2026-12-09T08:00", "2026-12-08T22:59")).isEqualTo(REMIND);
    }

    @Test
    void aReminderMissedInTheEveningWaitsForTheMorningIfThereIsTime() {
        // The server slept through 22:00. Deadline 09:00: tell them at 07:00, not in the night
        assertThat(decide("2026-12-09T09:00", "2026-12-08T23:30")).isEqualTo(NOT_YET);
        assertThat(decide("2026-12-09T09:00", "2026-12-09T03:00")).isEqualTo(NOT_YET);
        assertThat(decide("2026-12-09T09:00", "2026-12-09T07:00")).isEqualTo(REMIND);
        assertThat(decide("2026-12-09T08:00", "2026-12-09T06:59")).isEqualTo(NOT_YET); // exactly an hour left at 07:00
        // Less than an hour left in the morning: only the player's own devices, now, and nothing in the group chat
        assertThat(decide("2026-12-09T07:59", "2026-12-09T03:00")).isEqualTo(PUSH_ONLY);
        assertThat(decide("2026-12-09T05:30", "2026-12-08T23:10")).isEqualTo(PUSH_ONLY);
        assertThat(decide("2026-12-09T05:30", "2026-12-09T05:30")).isEqualTo(TOO_LATE);
    }

    @Test
    void aDeadlineAlreadyCloseWhenTheMoveStartsIsRemindedAtOnce() {
        // Can't happen with whole days per move, but if it did: straight away (outside the night)
        assertThat(decide("2026-12-08T14:00", "2026-12-08T12:00")).isEqualTo(REMIND);
        assertThat(decide("2026-12-08T14:00", "2026-12-08T13:59")).isEqualTo(REMIND);
    }
}
