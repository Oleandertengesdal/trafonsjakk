package no.trafonsjakk.push;

import java.time.Duration;
import no.trafonsjakk.online.DeadlineText;
import no.trafonsjakk.online.ReminderSchedule;
import no.trafonsjakk.push.PushService.Message;
import no.trafonsjakk.tournament.RoundNames;

/** The text of push notifications, in Norwegian (the group's language). Plain text: no markup. */
final class PushMessages {

    private PushMessages() {
    }

    /** To a player who has to confirm a game someone else logged. */
    static Message confirm(PushEvents.ConfirmationNeeded e) {
        String what = switch (e.result()) {
            case WHITE_WIN -> e.white() + " vant med hvit (1–0)";
            case BLACK_WIN -> e.black() + " vant med svart (0–1)";
            case DRAW -> "Remis (½–½)";
        };
        return new Message(e.reporter() + " registrerte et parti mot deg", what + ". Trykk for å bekrefte eller bestride.",
                "/games/" + e.gameId(), "confirm-" + e.gameId());
    }

    /** To a member someone challenged to an online game. */
    static Message challenge(PushEvents.ChallengeReceived e) {
        String what = e.timeControl().endsWith("d")
                ? "Dagsparti, " + e.timeControl().substring(0, e.timeControl().length() - 1) + " dager per trekk"
                : "Parti med klokke, " + e.timeControl();
        return new Message(e.challenger() + " utfordrer deg", what + (e.rated() ? ", ratet" : ", uratet")
                + ". Trykk for å svare.", "/play", "challenge-" + e.challengeId());
    }

    /** To the player whose turn it is in a daily game. One per game: a newer move replaces it. */
    static Message yourMove(PushEvents.YourMove e) {
        return new Message("Ditt trekk mot " + e.opponent(), e.opponent() + " spilte " + e.lastMove() + ".",
                "/play/" + e.onlineGameId(), "move-" + e.onlineGameId());
    }

    /** To a player about to run out of time in a daily game. Replaces the "your move" notification. */
    static Message deadlineSoon(PushEvents.DeadlineSoon e) {
        String left = DeadlineText.timeLeft(Duration.between(e.at(), e.deadline()));
        return new Message(Character.toUpperCase(left.charAt(0)) + left.substring(1) + " igjen på trekket mot " + e.opponent(),
                "Trekk innen " + DeadlineText.due(e.deadline(), ReminderSchedule.ZONE) + ", ellers taper du på tid.",
                "/play/" + e.onlineGameId(), "move-" + e.onlineGameId());
    }

    /** To each player of a tournament game the server has just started. Replaced by the "your move" ones that follow. */
    static Message tournamentGame(PushEvents.TournamentGameStarted e) {
        String title = (e.game() > 1 ? "Omspill" : RoundNames.norwegian(e.format(), e.round(), e.totalRounds())) + " i " + e.tournament();
        String days = e.timeControl().substring(0, e.timeControl().length() - 1);
        String clock = e.timeControl().endsWith("d") ? days + ("1".equals(days) ? " dag" : " dager") + " per trekk"
                : e.timeControl();
        return new Message(title, "Du har " + (e.white() ? "hvit" : "svart") + " mot " + e.opponent() + " (" + clock
                + "). Trykk for å spille.", "/play/" + e.onlineGameId(), "move-" + e.onlineGameId());
    }

    static Message test() {
        return new Message("Varsler er på", "Her kommer beskjed når noen registrerer et parti mot deg.", "/settings", "test");
    }
}
