package no.trafonsjakk.tournament;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface TournamentParticipantRepository
        extends JpaRepository<TournamentParticipant, TournamentParticipant.Key> {

    @Query("select p from TournamentParticipant p join fetch p.user where p.tournament.id = :tournamentId")
    List<TournamentParticipant> findByTournamentId(@Param("tournamentId") Long tournamentId);

    @Query("select p.tournament.id, count(p) from TournamentParticipant p group by p.tournament.id")
    List<Object[]> countPerTournament();

    /** Online tournaments being played, not withdrawn from, that this player is in. */
    @Query("select p.tournament.id from TournamentParticipant p where p.user.id = :userId and p.withdrawnAt is null "
            + "and p.tournament.playMode = no.trafonsjakk.tournament.PlayMode.ONLINE "
            + "and p.tournament.status = no.trafonsjakk.tournament.TournamentStatus.IN_PROGRESS order by p.tournament.id")
    List<Long> findRunningOnlineFor(@Param("userId") Long userId);

    /** Players in such tournaments whose account is disabled or deleted: they can't play their games. */
    @Query("select distinct p.user.id from TournamentParticipant p where p.user.enabled = false and p.withdrawnAt is null "
            + "and p.tournament.playMode = no.trafonsjakk.tournament.PlayMode.ONLINE "
            + "and p.tournament.status = no.trafonsjakk.tournament.TournamentStatus.IN_PROGRESS")
    List<Long> findInactiveInRunningOnline();

    @Modifying
    @Query("delete from TournamentParticipant p where p.tournament.id = :tournamentId")
    void deleteByTournamentId(@Param("tournamentId") Long tournamentId);
}
