package no.trafonsjakk.puzzle;

import java.math.BigInteger;
import java.time.LocalDate;
import java.util.List;

/**
 * Which of the candidates is the puzzle of the day. Depends only on the date and the (fixed) candidate list,
 * so every server and every request agrees without storing anything. Walking the list with a large stride
 * that shares no factor with its length visits every candidate once before any comes back, and makes
 * neighbouring days land far apart.
 */
final class DailyPick {

    private static final long STRIDE = 7_919;
    private static final long OFFSET = 104_729;

    private DailyPick() {
    }

    static <T> T pick(LocalDate date, List<T> candidates) {
        int n = candidates.size();
        if (n == 0) {
            throw new IllegalArgumentException("No candidates");
        }
        long stride = STRIDE;
        while (BigInteger.valueOf(stride).gcd(BigInteger.valueOf(n)).intValue() != 1) {
            stride++;
        }
        return candidates.get((int) Math.floorMod(date.toEpochDay() * stride + OFFSET, (long) n));
    }
}
