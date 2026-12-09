-- Daily games: the ply whose player has been reminded that their move is due (see ReminderSchedule and
-- DeadlineReminders). Set with a conditional UPDATE, so each move is reminded at most once, even with two sweeps
-- at once or several servers. The next move changes plies, which makes it stale: nothing to reset.
ALTER TABLE online_games ADD COLUMN reminded_ply INT;
