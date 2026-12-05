package no.trafonsjakk.puzzle;

/** Puzzle Rush modes. Timed modes end with the clock or the third miss; survival only with the third miss. */
public enum RushMode {
    THREE_MINUTES(180),
    FIVE_MINUTES(300),
    SURVIVAL(null);

    private final Integer seconds;

    RushMode(Integer seconds) {
        this.seconds = seconds;
    }

    /** The time limit, or null for no clock. */
    public Integer seconds() {
        return seconds;
    }
}
