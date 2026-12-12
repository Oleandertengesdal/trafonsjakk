package no.trafonsjakk.tournament;

/** Round names in Norwegian, for the chat and push messages ("Runde 2", "Finalen"). The website names its own. */
public final class RoundNames {

    private RoundNames() {
    }

    /** "Runde 2", or for the last knockout rounds "Finalen", "Semifinalen", "Kvartfinalen". */
    public static String norwegian(TournamentFormat format, int round, int totalRounds) {
        if (format == TournamentFormat.SINGLE_ELIMINATION && totalRounds > 0) {
            switch (totalRounds - round) {
                case 0 -> {
                    return "Finalen";
                }
                case 1 -> {
                    return "Semifinalen";
                }
                case 2 -> {
                    return "Kvartfinalen";
                }
                default -> {
                }
            }
        }
        return "Runde " + round;
    }
}
