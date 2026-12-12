package no.trafonsjakk.notify;

import java.time.Duration;
import no.trafonsjakk.notify.ChatEvents.DeadlineSoon;
import no.trafonsjakk.notify.ChatEvents.GameLogged;
import no.trafonsjakk.notify.ChatEvents.LiveGameStarted;
import no.trafonsjakk.notify.ChatEvents.TournamentFinished;
import no.trafonsjakk.notify.ChatEvents.TournamentRoundStarted;
import no.trafonsjakk.tournament.RoundNames;
import no.trafonsjakk.online.DeadlineText;
import no.trafonsjakk.online.ReminderSchedule;

/**
 * The text of the chat messages, in Norwegian (the group's language). Google Chat formatting: {@code *bold*},
 * {@code _italic_}, {@code <url|text>} for links; {@code < > &} in names are escaped so a name can't become a link.
 */
final class ChatMessages {

    private ChatMessages() {
    }

    static String liveStarted(LiveGameStarted e, String site) {
        return "♟️ " + bold(e.white()) + " (hvit) mot " + bold(e.black()) + " (svart) har startet et parti."
                + link(site, "/live/" + e.liveId(), "Følg direkte");
    }

    static String gameLogged(GameLogged e, String site) {
        String what = switch (e.result()) {
            case WHITE_WIN -> bold(e.white()) + " slo " + bold(e.black()) + " med hvit (1–0)";
            case BLACK_WIN -> bold(e.black()) + " slo " + bold(e.white()) + " med svart (0–1)";
            case DRAW -> bold(e.white()) + " og " + bold(e.black()) + " spilte remis (½–½)";
        };
        String where = e.tournament() == null ? "" : " i " + italic(e.tournament());
        return "🏁 " + what + where + "." + link(site, "/games/" + e.gameId(), "Se partiet");
    }

    static String deadlineSoon(DeadlineSoon e, String site) {
        String left = DeadlineText.timeLeft(Duration.between(e.at(), e.deadline()));
        return "⏳ " + bold(e.player()) + " har " + left + " på seg i dagspartiet mot " + bold(e.opponent()) + " – trekk innen "
                + DeadlineText.due(e.deadline(), ReminderSchedule.ZONE) + ", ellers taper " + escape(e.player()) + " på tid."
                + link(site, "/play/" + e.onlineGameId(), "Til partiet");
    }

    /** "Runde 2 i Julecupen har startet – 4 partier, 10+5." */
    static String roundStarted(TournamentRoundStarted e, String site) {
        String clock = e.timeControl().endsWith("d")
                ? days(Integer.parseInt(e.timeControl().substring(0, e.timeControl().length() - 1))) + " per trekk"
                : e.timeControl();
        return "🏆 " + RoundNames.norwegian(e.format(), e.round(), e.totalRounds()) + " i " + bold(e.tournament())
                + " har startet – " + e.games() + (e.games() == 1 ? " parti" : " partier") + ", " + clock + "."
                + link(site, "/tournaments/" + e.tournamentId(), "Følg turneringen");
    }

    static String tournamentFinished(TournamentFinished e, String site) {
        String who = e.winner() == null ? "Ingen vinner denne gangen." : "Vinner: " + bold(e.winner()) + ". Gratulerer!";
        return "🏆 " + bold(e.tournament()) + " er ferdig. " + who + link(site, "/tournaments/" + e.tournamentId(), "Se tabellen");
    }

    private static String days(int n) {
        return n == 1 ? "1 dag" : n + " dager";
    }

    static String test() {
        return "✅ Trafonsjakk er koblet til denne chatten. Her kommer beskjed når et parti starter direkte eller blir registrert, "
                + "og når noen snart går tom for tid i et dagsparti.";
    }

    private static String bold(String s) {
        return "*" + escape(s) + "*";
    }

    private static String italic(String s) {
        return "_" + escape(s) + "_";
    }

    /** No link without a site address (APP_PUBLIC_URL): the message still says what happened. */
    private static String link(String site, String path, String text) {
        return site == null || site.isBlank() ? "" : " <" + site.replaceAll("/+$", "") + path + "|" + text + ">";
    }

    static String escape(String s) {
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
    }
}
