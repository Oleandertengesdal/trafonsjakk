package no.trafonsjakk.online;

/** Why an online game ended. */
public enum EndReason {
    CHECKMATE, STALEMATE, REPETITION, FIFTY_MOVES, INSUFFICIENT_MATERIAL,
    RESIGNATION, AGREEMENT,
    TIMEOUT,
    /** Out of time, but the opponent couldn't have mated: a draw. */
    TIMEOUT_VS_INSUFFICIENT,
    /**
     * Tournament games: a player didn't make their first move in time, or withdrew from the tournament. Lost
     * without being rated. On a game called off without a result: neither player showed up.
     */
    FORFEIT,
    /** Tournament games: a player withdrew from the tournament during the game. Rated once both had moved. */
    WITHDREW
}
