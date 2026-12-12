package no.trafonsjakk.tournament;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import no.trafonsjakk.online.TimeControl;
import no.trafonsjakk.user.User;

@Entity
@Table(name = "tournaments")
public class Tournament {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 80)
    private String name;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private TournamentFormat format;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 15)
    private TournamentStatus status = TournamentStatus.REGISTRATION;

    @Column(name = "double_round_robin", nullable = false)
    private boolean doubleRoundRobin;

    /** Swiss only: how many rounds (set at the start; the rounds are paired one at a time). */
    @Column(name = "swiss_rounds")
    private Integer swissRounds;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "created_by", nullable = false)
    private User createdBy;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "winner_id")
    private User winner;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "started_at")
    private Instant startedAt;

    @Column(name = "completed_at")
    private Instant completedAt;

    @Version
    private long version;

    // ---- online tournaments (V15) -------------------------------------------------------------------------

    @Enumerated(EnumType.STRING)
    @Column(name = "play_mode", nullable = false, length = 6)
    private PlayMode playMode = PlayMode.OTB;

    @Enumerated(EnumType.STRING)
    @Column(name = "tc_kind", length = 5)
    private TimeControl.Kind tcKind;

    @Column(name = "initial_seconds", nullable = false)
    private int initialSeconds;

    @Column(name = "increment_seconds", nullable = false)
    private int incrementSeconds;

    @Column(name = "days_per_move", nullable = false)
    private int daysPerMove;

    @Column(nullable = false)
    private boolean rated = true;

    @Column(name = "auto_advance", nullable = false)
    private boolean autoAdvance = true;

    @Column(name = "starts_at")
    private Instant startsAt;

    @Column(name = "auto_start", nullable = false)
    private boolean autoStart;

    /** Online: the round whose games have been started. */
    @Column(name = "online_round")
    private Integer onlineRound;

    protected Tournament() {
    }

    public Tournament(String name, TournamentFormat format, boolean doubleRoundRobin, User createdBy) {
        this.name = name;
        this.format = format;
        this.doubleRoundRobin = doubleRoundRobin;
        this.createdBy = createdBy;
    }

    @PrePersist
    void onCreate() {
        createdAt = Instant.now();
    }

    /** Makes a new tournament one played online, with this clock for every game. */
    public void playOnline(TimeControl tc, boolean rated, boolean autoAdvance, Instant startsAt, boolean autoStart) {
        this.playMode = PlayMode.ONLINE;
        this.tcKind = tc.kind();
        this.initialSeconds = tc.initialSeconds();
        this.incrementSeconds = tc.incrementSeconds();
        this.daysPerMove = tc.daysPerMove();
        this.rated = rated;
        this.autoAdvance = autoAdvance;
        this.startsAt = startsAt;
        this.autoStart = autoStart;
    }

    /** The start time passed without starting: the organiser starts it now. */
    public void stopAutoStart() {
        this.autoStart = false;
    }

    public boolean online() {
        return playMode == PlayMode.ONLINE;
    }

    /** The clock of every game of an online tournament; null over the board. */
    public TimeControl timeControl() {
        return tcKind == null ? null : new TimeControl(tcKind, initialSeconds, incrementSeconds, daysPerMove);
    }

    public PlayMode getPlayMode() {
        return playMode;
    }

    public boolean isRated() {
        return rated;
    }

    public boolean isAutoAdvance() {
        return autoAdvance;
    }

    public Instant getStartsAt() {
        return startsAt;
    }

    public boolean isAutoStart() {
        return autoStart;
    }

    public Integer getOnlineRound() {
        return onlineRound;
    }

    public void setOnlineRound(Integer onlineRound) {
        this.onlineRound = onlineRound;
    }

    public void start(Instant at) {
        status = TournamentStatus.IN_PROGRESS;
        startedAt = at;
    }

    public void complete(User champion, Instant at) {
        status = TournamentStatus.COMPLETED;
        winner = champion;
        completedAt = at;
    }

    /** Undo completion after an admin voids or corrects a deciding game. */
    public void reopen() {
        status = TournamentStatus.IN_PROGRESS;
        winner = null;
        completedAt = null;
    }

    public void cancel(Instant at) {
        status = TournamentStatus.CANCELLED;
        completedAt = at;
    }

    public Long getId() {
        return id;
    }

    public String getName() {
        return name;
    }

    public TournamentFormat getFormat() {
        return format;
    }

    public TournamentStatus getStatus() {
        return status;
    }

    public Integer getSwissRounds() {
        return swissRounds;
    }

    public void setSwissRounds(Integer swissRounds) {
        this.swissRounds = swissRounds;
    }

    public boolean isDoubleRoundRobin() {
        return doubleRoundRobin;
    }

    public User getCreatedBy() {
        return createdBy;
    }

    public User getWinner() {
        return winner;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getStartedAt() {
        return startedAt;
    }

    public Instant getCompletedAt() {
        return completedAt;
    }
}
