package no.trafonsjakk.online;

/** The moves of a game being played, and its version (which changes with every move): see {@link FairPlay}. */
public record PlayingMoves(long id, long version, String moves) {
}
