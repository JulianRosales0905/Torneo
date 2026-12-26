import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock,
  FileText,
  HelpCircle,
  MapPin,
  Minus,
  Plus,
  Radio,
  RotateCcw,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { Court, Match, MatchEvent, Player, Team, Tournament } from '../types';
import { formatHour12h, STAGE_LABELS } from '../utils/formatters';
import { formatPenalties, isKnockout } from '../utils/matches';
import { MatchEvents } from './MatchEvents';
import { PenaltiesDraft, penaltiesDecided, PenaltiesInput } from './PenaltiesInput';
import { RosterModal } from './RosterModal';
import { toast } from './Toaster';

const TUTORIAL_STORAGE_KEY = 'torneopro-live-tutorial-dismissed';

interface LiveScoringViewProps {
  tournament: Tournament;
  matches: Match[];
  teams: Team[];
  courts: Court[];
  events: MatchEvent[];
  players: Player[];
  eventsEnabled: boolean;
  playersEnabled?: boolean;
  onGoToTeams?: () => void;
  onMatchUpdated: (m: Match) => void;
  onRefresh: () => Promise<void>;
}

const COURT_ACCENTS = [
  {
    headerBg: 'bg-emerald-600',
    ring: 'border-emerald-500/40',
    badge: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    dot: 'bg-emerald-400',
  },
  {
    headerBg: 'bg-sky-600',
    ring: 'border-sky-500/40',
    badge: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
    dot: 'bg-sky-400',
  },
  {
    headerBg: 'bg-amber-600',
    ring: 'border-amber-500/40',
    badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    dot: 'bg-amber-400',
  },
];

function getLocalDateKey(iso: string | null): string {
  if (!iso) return 'unscheduled';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'unscheduled';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatDayChip(dateKey: string): string {
  if (dateKey === 'unscheduled') return 'Sin fecha';
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const w = dt.toLocaleDateString('es-ES', { weekday: 'short' });
  const mon = dt.toLocaleDateString('es-ES', { month: 'short' });
  return `${w.charAt(0).toUpperCase() + w.slice(1)} ${d} ${mon}`;
}

function formatTimeLabel(iso: string | null): string {
  if (!iso) return 'Sin hora';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Sin hora';
  return formatHour12h(d.getHours(), d.getMinutes());
}

function formatStageTag(m: Match): string {
  if (m.stage === 'group' && m.group_name) return `${m.group_name} · F${m.round_number}`;
  if (m.stage === 'league') return `Fecha ${m.round_number}`;
  return STAGE_LABELS[m.stage] || m.stage;
}

export const LiveScoringView: React.FC<LiveScoringViewProps> = ({
  tournament,
  matches,
  teams,
  courts,
  events,
  players,
  eventsEnabled,
  playersEnabled = true,
  onGoToTeams,
  onMatchUpdated,
  onRefresh,
}) => {
  const teamsMap = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const playerCountByTeam = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of players) {
      counts.set(p.team_id, (counts.get(p.team_id) || 0) + 1);
    }
    return counts;
  }, [players]);

  const teamsWithRosterCount = useMemo(
    () => teams.filter((t) => (playerCountByTeam.get(t.id) || 0) > 0).length,
    [teams, playerCountByTeam]
  );
  const teamsMissingRoster = useMemo(
    () => teams.filter((t) => (playerCountByTeam.get(t.id) || 0) === 0),
    [teams, playerCountByTeam]
  );

  const availableDays = useMemo(() => {
    const set = new Set<string>();
    for (const m of matches) set.add(getLocalDateKey(m.scheduled_at));
    return Array.from(set).sort((a, b) => {
      if (a === 'unscheduled') return 1;
      if (b === 'unscheduled') return -1;
      return a.localeCompare(b);
    });
  }, [matches]);

  const defaultDay = useMemo(() => {
    const activeDay = availableDays.find((dk) =>
      matches.some(
        (m) =>
          getLocalDateKey(m.scheduled_at) === dk &&
          (m.status === 'in_progress' || m.status === 'scheduled')
      )
    );
    return activeDay || availableDays[0] || 'all';
  }, [availableDays, matches]);

  const [selectedDay, setSelectedDay] = useState<string>(defaultDay);
  const [mobileCourtFilter, setMobileCourtFilter] = useState<string>('all');
  const [selectedMatchByCourt, setSelectedMatchByCourt] = useState<Record<string, string>>({});
  const [busyMatchId, setBusyMatchId] = useState<string | null>(null);
  const [scoreDraft, setScoreDraft] = useState<Record<string, { home: string; away: string }>>({});
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [penaltiesDraft, setPenaltiesDraft] = useState<Record<string, PenaltiesDraft>>({});
  const [collapsedPlanillaByMatch, setCollapsedPlanillaByMatch] = useState<Record<string, boolean>>(
    {}
  );
  const [showFinishedByCourt, setShowFinishedByCourt] = useState<Record<string, boolean>>({});
  const [rosterTeam, setRosterTeam] = useState<Team | null>(null);
  const [showTutorial, setShowTutorial] = useState<boolean>(() => {
    try {
      return localStorage.getItem(TUTORIAL_STORAGE_KEY) !== '1';
    } catch {
      return true;
    }
  });

  const dismissTutorial = () => {
    setShowTutorial(false);
    try {
      localStorage.setItem(TUTORIAL_STORAGE_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    if (selectedDay !== 'all' && availableDays.length > 0 && !availableDays.includes(selectedDay)) {
      setSelectedDay(defaultDay);
    }
  }, [availableDays, defaultDay, selectedDay]);

  const dayMatches = useMemo(() => {
    return matches
      .filter((m) => selectedDay === 'all' || getLocalDateKey(m.scheduled_at) === selectedDay)
      .sort((a, b) => (a.scheduled_at || '9999').localeCompare(b.scheduled_at || '9999'));
  }, [matches, selectedDay]);

  const courtColumns = useMemo(() => {
    const orderedCourts: { id: string; name: string; surface?: string }[] = courts
      .filter((c) => c.is_active || dayMatches.some((m) => m.court_id === c.id))
      .map((c) => ({ id: c.id, name: c.name, surface: c.surface }));

    const hasUnassigned = dayMatches.some((m) => !m.court_id);
    if (hasUnassigned) {
      orderedCourts.push({ id: '__none__', name: 'Sin cancha asignada' });
    }

    return orderedCourts.map((court, idx) => {
      const cMatches = dayMatches.filter((m) =>
        court.id === '__none__' ? !m.court_id : m.court_id === court.id
      );
      const live = cMatches.filter((m) => m.status === 'in_progress');
      const upcoming = cMatches.filter((m) => m.status === 'scheduled' || m.status === 'postponed');
      const finished = cMatches.filter((m) => m.status === 'finished');

      const pendingPool = [...live, ...upcoming];
      const chosenId = selectedMatchByCourt[court.id];
      const chosen = chosenId ? cMatches.find((m) => m.id === chosenId) : null;

      // Featured match: user-selected match on this court (even if finished for editing), or first live/upcoming
      const featured = chosen || pendingPool[0] || null;
      const queue = pendingPool.filter((m) => m.id !== featured?.id);

      return {
        ...court,
        accent: COURT_ACCENTS[idx % COURT_ACCENTS.length],
        featured,
        queue,
        finished,
        total: cMatches.length,
      };
    });
  }, [courts, dayMatches, selectedMatchByCourt]);

  const liveCount = useMemo(
    () => matches.filter((m) => m.status === 'in_progress').length,
    [matches]
  );
  const finishedCount = useMemo(
    () => matches.filter((m) => m.status === 'finished').length,
    [matches]
  );

  const patchMatch = async (
    m: Match,
    patch: Partial<
      Pick<
        Match,
        'home_score' | 'away_score' | 'home_penalties' | 'away_penalties' | 'status' | 'notes'
      >
    >
  ) => {
    setBusyMatchId(m.id);
    try {
      const updated = await api.updateMatch(m.id, { ...patch, allow_conflicts: true });
      onMatchUpdated(updated);
      return updated;
    } finally {
      setBusyMatchId(null);
    }
  };

  const getEffectiveScores = (m: Match) => {
    const draft = scoreDraft[m.id];
    const home =
      draft !== undefined
        ? Math.max(0, Number.parseInt(draft.home, 10) || 0)
        : (m.home_score ?? 0);
    const away =
      draft !== undefined
        ? Math.max(0, Number.parseInt(draft.away, 10) || 0)
        : (m.away_score ?? 0);
    return { home, away };
  };

  const handleScoreInputChange = (m: Match, side: 'home' | 'away', raw: string) => {
    const cleaned = raw.replace(/\D/g, '').slice(0, 2);
    setScoreDraft((prev) => {
      const current = prev[m.id] || {
        home: String(m.home_score ?? 0),
        away: String(m.away_score ?? 0),
      };
      return {
        ...prev,
        [m.id]: { ...current, [side]: cleaned },
      };
    });
  };

  const commitScoreDraft = async (m: Match) => {
    const draft = scoreDraft[m.id];
    if (!draft) return;
    const nextHome = Math.max(0, Number.parseInt(draft.home, 10) || 0);
    const nextAway = Math.max(0, Number.parseInt(draft.away, 10) || 0);
    setScoreDraft((prev) => {
      const copy = { ...prev };
      delete copy[m.id];
      return copy;
    });
    if (nextHome === (m.home_score ?? 0) && nextAway === (m.away_score ?? 0)) return;
    await patchMatch(m, {
      home_score: nextHome,
      away_score: nextAway,
      status: m.status === 'scheduled' ? 'in_progress' : m.status,
    });
  };

  const handleGoalDelta = (m: Match, side: 'home' | 'away', delta: number) => {
    const { home, away } = getEffectiveScores(m);
    const nextHome = side === 'home' ? Math.max(0, home + delta) : home;
    const nextAway = side === 'away' ? Math.max(0, away + delta) : away;

    setScoreDraft((prev) => {
      const copy = { ...prev };
      delete copy[m.id];
      return copy;
    });

    patchMatch(m, {
      home_score: nextHome,
      away_score: nextAway,
      status: m.status === 'scheduled' ? 'in_progress' : m.status,
    });
  };

  const handleEnsureTeamScore = (m: Match, side: 'home' | 'away', minScore: number) => {
    const { home, away } = getEffectiveScores(m);
    if (side === 'home' && home < minScore) {
      patchMatch(m, {
        home_score: minScore,
        away_score: away,
        status: m.status === 'scheduled' ? 'in_progress' : m.status,
      });
    } else if (side === 'away' && away < minScore) {
      patchMatch(m, {
        home_score: home,
        away_score: minScore,
        status: m.status === 'scheduled' ? 'in_progress' : m.status,
      });
    }
  };

  const penaltiesFor = (m: Match): PenaltiesDraft =>
    penaltiesDraft[m.id] || {
      home: m.home_penalties != null ? String(m.home_penalties) : '',
      away: m.away_penalties != null ? String(m.away_penalties) : '',
    };

  const isTiedKnockout = (m: Match) => {
    const { home, away } = getEffectiveScores(m);
    return isKnockout(m) && home === away;
  };

  const handleSaveNotes = async (m: Match) => {
    const draft = notesDraft[m.id];
    if (draft === undefined || draft === m.notes) return;
    await patchMatch(m, { notes: draft });
  };

  const handleFinishMatch = async (m: Match, courtId: string) => {
    const { home, away } = getEffectiveScores(m);
    const tied = isKnockout(m) && home === away;
    const pens = penaltiesFor(m);
    if (tied && eventsEnabled && !penaltiesDecided(pens)) {
      toast('Llave empatada: registra los penales para definir al ganador.', 'error');
      return;
    }

    setScoreDraft((prev) => {
      const copy = { ...prev };
      delete copy[m.id];
      return copy;
    });

    await patchMatch(m, {
      ...(eventsEnabled && isKnockout(m)
        ? {
            home_penalties: tied ? Number(pens.home) : null,
            away_penalties: tied ? Number(pens.away) : null,
          }
        : {}),
      status: 'finished',
      home_score: home,
      away_score: away,
      notes: notesDraft[m.id] !== undefined ? notesDraft[m.id] : m.notes,
    });

    // Clear manual selection so the next pending match on this court comes up automatically
    setSelectedMatchByCourt((prev) => {
      const copy = { ...prev };
      delete copy[courtId];
      return copy;
    });

    toast('Planilla guardada y partido finalizado');
  };

  const handleSelectForCourt = (courtId: string, matchId: string) => {
    setSelectedMatchByCourt((prev) => ({ ...prev, [courtId]: matchId }));
  };

  const handleReopenMatch = async (m: Match, courtId: string) => {
    await patchMatch(m, { status: 'in_progress' });
    setSelectedMatchByCourt((prev) => ({ ...prev, [courtId]: m.id }));
  };

  const renderHeroScoreboard = (m: Match, courtId: string) => {
    const home = m.home_team_id ? teamsMap.get(m.home_team_id) : null;
    const away = m.away_team_id ? teamsMap.get(m.away_team_id) : null;
    const isBusy = busyMatchId === m.id;
    const isLive = m.status === 'in_progress';
    const isFinished = m.status === 'finished';
    const isPlanillaOpen = !collapsedPlanillaByMatch[m.id];
    const matchEventsCount = events.filter((e) => e.match_id === m.id).length;

    const draft = scoreDraft[m.id];
    const homeDisplay = draft !== undefined ? draft.home : String(m.home_score ?? 0);
    const awayDisplay = draft !== undefined ? draft.away : String(m.away_score ?? 0);
    const { home: homeScoreNum, away: awayScoreNum } = getEffectiveScores(m);

    return (
      <div
        className={`rounded-2xl border p-3.5 sm:p-4 space-y-4 transition-all ${
          isLive
            ? 'bg-slate-950 border-amber-500/60 ring-1 ring-amber-500/25 shadow-md'
            : isFinished
              ? 'bg-slate-950 border-emerald-500/50'
              : 'bg-slate-950 border-slate-800'
        }`}
      >
        {/* Status & Match Time Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {isLive ? (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                En carga
              </span>
            ) : isFinished ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400">
                Finalizado
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-sky-500/15 text-sky-400">
                Por registrar
              </span>
            )}
            <span className="text-xs font-bold text-slate-300 inline-flex items-center gap-1 tabular-nums">
              <Clock className="w-3.5 h-3.5 text-slate-500" />
              {formatTimeLabel(m.scheduled_at)}
            </span>
          </div>

          <span className="text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-800 text-slate-300">
            {formatStageTag(m)}
          </span>
        </div>

        {/* Editable Big Scoreboard Display (Type directly OR use + / -) */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-3 pt-1">
          {/* Home Team */}
          <div className="flex flex-col items-center text-center gap-1.5 min-w-0">
            <div
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center font-extrabold text-xs sm:text-sm text-white shadow-md"
              style={{ backgroundColor: home?.color || '#475569' }}
            >
              {home?.short_name || home?.name.slice(0, 3).toUpperCase() || 'LOC'}
            </div>
            <span className="text-xs sm:text-sm font-bold text-slate-100 line-clamp-2 min-h-[2.25rem] flex items-center justify-center px-1">
              {home ? home.name : 'Por definir'}
            </span>
          </div>

          {/* Direct Editable Score Inputs */}
          <div className="flex flex-col items-center gap-1">
            <div className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 rounded-2xl bg-slate-900 border border-slate-700 focus-within:border-emerald-500 transition-colors">
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={homeDisplay}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => handleScoreInputChange(m, 'home', e.target.value)}
                onBlur={() => commitScoreDraft(m)}
                aria-label={`Goles de ${home?.name || 'Local'}`}
                className="w-11 sm:w-13 text-center text-4xl sm:text-5xl font-display font-bold text-white bg-transparent outline-none tabular-nums leading-none"
              />
              <span className="text-2xl font-display text-slate-500 leading-none select-none">
                :
              </span>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={awayDisplay}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => handleScoreInputChange(m, 'away', e.target.value)}
                onBlur={() => commitScoreDraft(m)}
                aria-label={`Goles de ${away?.name || 'Visitante'}`}
                className="w-11 sm:w-13 text-center text-4xl sm:text-5xl font-display font-bold text-white bg-transparent outline-none tabular-nums leading-none"
              />
            </div>
            <span className="text-[10px] text-slate-500">Toca el número para escribir</span>
          </div>

          {/* Away Team */}
          <div className="flex flex-col items-center text-center gap-1.5 min-w-0">
            <div
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center font-extrabold text-xs sm:text-sm text-white shadow-md"
              style={{ backgroundColor: away?.color || '#475569' }}
            >
              {away?.short_name || away?.name.slice(0, 3).toUpperCase() || 'VIS'}
            </div>
            <span className="text-xs sm:text-sm font-bold text-slate-100 line-clamp-2 min-h-[2.25rem] flex items-center justify-center px-1">
              {away ? away.name : 'Por definir'}
            </span>
          </div>
        </div>

        {/* Quick +1 / -1 Buttons */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isBusy || homeScoreNum <= 0}
              onClick={() => handleGoalDelta(m, 'home', -1)}
              aria-label="Restar 1 gol al local"
              className="w-9 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleGoalDelta(m, 'home', 1)}
              className="flex-1 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1 shadow cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              1 GOL
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isBusy || awayScoreNum <= 0}
              onClick={() => handleGoalDelta(m, 'away', -1)}
              aria-label="Restar 1 gol al visitante"
              className="w-9 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleGoalDelta(m, 'away', 1)}
              className="flex-1 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1 shadow cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              1 GOL
            </button>
          </div>
        </div>

        {/* Penalties (only when knockout match is tied) */}
        {isTiedKnockout(m) && eventsEnabled && (
          <PenaltiesInput
            value={penaltiesFor(m)}
            onChange={(v) => setPenaltiesDraft((p) => ({ ...p, [m.id]: v }))}
            homeName={home?.name || 'local'}
            awayName={away?.name || 'visitante'}
          />
        )}

        {/* Planilla Section (OPEN BY DEFAULT for fast transcription of paper sheets) */}
        <div className="pt-2.5 border-t border-slate-800 space-y-3">
          <button
            type="button"
            onClick={() =>
              setCollapsedPlanillaByMatch((prev) => ({ ...prev, [m.id]: isPlanillaOpen }))
            }
            className="w-full flex items-center justify-between text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              <ClipboardList className="w-3.5 h-3.5 text-emerald-400" />
              {eventsEnabled ? 'Goleadores y tarjetas (Planilla)' : 'Observaciones del partido'}
              {matchEventsCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 font-bold text-[10px]">
                  {matchEventsCount}
                </span>
              )}
            </span>
            {isPlanillaOpen ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </button>

          {isPlanillaOpen && (
            <div className="space-y-3">
              {eventsEnabled && home && away && (
                <MatchEvents
                  match={m}
                  home={home}
                  away={away}
                  events={events}
                  players={players}
                  onChanged={onRefresh}
                  onEnsureTeamScore={(side, minScore) => handleEnsureTeamScore(m, side, minScore)}
                  onManageRoster={playersEnabled ? (t) => setRosterTeam(t) : undefined}
                  onGoToTeams={onGoToTeams}
                  hideTitle
                />
              )}
              <div className="flex items-center gap-2">
                <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <input
                  type="text"
                  value={notesDraft[m.id] !== undefined ? notesDraft[m.id] : m.notes || ''}
                  onChange={(e) => setNotesDraft((p) => ({ ...p, [m.id]: e.target.value }))}
                  onBlur={() => handleSaveNotes(m)}
                  aria-label="Observaciones del partido"
                  placeholder="Observaciones / incidencias de la planilla..."
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200"
                />
              </div>
            </div>
          )}
        </div>

        {/* Single Clear Save & Finish Button */}
        <button
          type="button"
          disabled={isBusy}
          onClick={() => handleFinishMatch(m, courtId)}
          className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-bold shadow cursor-pointer"
        >
          <CheckCircle2 className="w-4 h-4" />
          {isFinished ? 'Guardar Cambios' : 'Guardar Planilla y Finalizar Partido'}
        </button>
      </div>
    );
  };

  const visibleColumns = useMemo(() => {
    if (mobileCourtFilter === 'all') return courtColumns;
    return courtColumns.filter((c) => c.id === mobileCourtFilter);
  }, [courtColumns, mobileCourtFilter]);

  return (
    <div className="space-y-5">
      {/* Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-3xl font-display tracking-wider text-white flex items-center gap-2">
            <Radio className="w-6 h-6 text-amber-400" />
            Mesa de Control y Planillas
          </h2>
          <p className="text-xs sm:text-sm text-slate-400">
            Escribe el marcador directo o toca <strong>+</strong> en cada jugador para pasar la
            planilla y pulsar <strong>Guardar Planilla y Finalizar</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setShowTutorial((v) => !v)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 cursor-pointer transition-colors"
          >
            <HelpCircle className="w-3.5 h-3.5 text-emerald-400" />
            {showTutorial ? 'Ocultar guía' : 'Guía paso a paso'}
          </button>
          {liveCount > 0 && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 tabular-nums">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
              {liveCount} en carga
            </span>
          )}
          <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 tabular-nums">
            {finishedCount} / {matches.length} jugados
          </span>
        </div>
      </div>

      {/* Interactive Step-by-Step Guide (Tutorial) */}
      {showTutorial && (
        <div className="bg-slate-900 border border-emerald-500/35 rounded-2xl p-4 space-y-3 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-0.5">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                ¿Cómo registrar un partido desde la planilla? (3 pasos)
              </h3>
              <p className="text-xs text-slate-400">
                Sigue este orden para que los goles, tarjetas y la tabla de posiciones queden
                actualizados al instante.
              </p>
            </div>
            <button
              type="button"
              onClick={dismissTutorial}
              aria-label="Cerrar guía"
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {/* Step 1: Register players */}
            <div
              className={`rounded-xl border p-3 space-y-2 ${
                teamsMissingRoster.length > 0 && playersEnabled
                  ? 'bg-amber-500/10 border-amber-500/40'
                  : 'bg-slate-950/70 border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                  <span
                    className={`w-5 h-5 rounded-full text-[11px] font-extrabold flex items-center justify-center ${
                      teamsMissingRoster.length === 0 && teams.length > 0
                        ? 'bg-emerald-600 text-white'
                        : 'bg-amber-500 text-slate-950'
                    }`}
                  >
                    1
                  </span>
                  Registra los jugadores
                </span>
                {teams.length > 0 && (
                  <span className="text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                    {teamsWithRosterCount}/{teams.length} equipos
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                {teamsMissingRoster.length > 0 ? (
                  <>
                    Faltan jugadores en{' '}
                    <strong>
                      {teamsMissingRoster.length}{' '}
                      {teamsMissingRoster.length === 1 ? 'equipo' : 'equipos'}
                    </strong>
                    . Regístralos primero para elegir quién anotó cada gol.
                  </>
                ) : (
                  <>Todos los equipos ya tienen jugadores inscritos. ¡Listo para marcar goles!</>
                )}
              </p>
              {teamsMissingRoster.length > 0 && playersEnabled && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setRosterTeam(teamsMissingRoster[0])}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
                  >
                    <Users className="w-3 h-3" />
                    Registrar {teamsMissingRoster[0].name}
                  </button>
                  {onGoToTeams && (
                    <button
                      type="button"
                      onClick={onGoToTeams}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold cursor-pointer"
                    >
                      Ir a Equipos
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Step 2: Score & scorers */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-1.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                <span className="w-5 h-5 rounded-full bg-sky-600 text-white text-[11px] font-extrabold flex items-center justify-center">
                  2
                </span>
                Anota marcador y goles
              </span>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                Toca los números grandes para escribir el resultado de la planilla y pulsa{' '}
                <strong>+</strong> junto a cada jugador que hizo gol o recibió tarjeta{' '}
                <strong>TA / TR</strong>.
              </p>
            </div>

            {/* Step 3: Save & finish */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-1.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[11px] font-extrabold flex items-center justify-center">
                  3
                </span>
                Guarda y pasa al siguiente
              </span>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                Pulsa <strong>«Guardar Planilla y Finalizar»</strong>. El sistema guarda todo en la
                base de datos, actualiza la tabla de posiciones y carga el siguiente turno.
              </p>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={dismissTutorial}
              className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer"
            >
              Entendido, ocultar guía
            </button>
          </div>
        </div>
      )}

      {/* Compact Persistent Reminder if Tutorial is Closed and Teams Still Miss Players */}
      {!showTutorial && playersEnabled && teamsMissingRoster.length > 0 && (
        <div className="bg-amber-500/10 border border-amber-500/35 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-2 text-slate-200">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              <strong>{teamsMissingRoster.length}</strong>{' '}
              {teamsMissingRoster.length === 1 ? 'equipo aún no tiene' : 'equipos aún no tienen'}{' '}
              jugadores registrados para asignar goles.
            </span>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRosterTeam(teamsMissingRoster[0])}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
            >
              <Users className="w-3.5 h-3.5" />
              Registrar {teamsMissingRoster[0].name}
            </button>
            {onGoToTeams && (
              <button
                type="button"
                onClick={onGoToTeams}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
              >
                Ver Equipos
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Day Tabs + Mobile Court Quick Switcher */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {availableDays.map((dk) => (
            <button
              key={dk}
              onClick={() => setSelectedDay(dk)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                selectedDay === dk
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-950 text-slate-300 border border-slate-800 hover:bg-slate-800'
              }`}
            >
              {formatDayChip(dk)}
            </button>
          ))}
          {availableDays.length > 1 && (
            <button
              onClick={() => setSelectedDay('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                selectedDay === 'all'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              Todos
            </button>
          )}
        </div>

        {/* Mobile/Tablet Court Selector */}
        {courtColumns.length > 1 && (
          <div className="flex lg:hidden items-center gap-1.5 overflow-x-auto no-scrollbar pt-1 sm:pt-0 border-t sm:border-t-0 border-slate-800">
            <button
              onClick={() => setMobileCourtFilter('all')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                mobileCourtFilter === 'all'
                  ? 'bg-slate-700 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Todas las canchas
            </button>
            {courtColumns.map((c) => (
              <button
                key={c.id}
                onClick={() => setMobileCourtFilter(c.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  mobileCourtFilter === c.id
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Split Court Columns */}
      {courtColumns.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center space-y-2">
          <Trophy className="w-8 h-8 text-slate-600 mx-auto" />
          <p className="text-slate-300 font-medium">
            No hay partidos programados en {tournament.name} para este día.
          </p>
        </div>
      ) : (
        <div
          className={`grid grid-cols-1 gap-5 ${
            visibleColumns.length >= 2 ? 'lg:grid-cols-2' : 'max-w-2xl mx-auto'
          }`}
        >
          {visibleColumns.map((col) => {
            const showFinished = Boolean(showFinishedByCourt[col.id]);
            return (
              <div
                key={col.id}
                className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden flex flex-col"
              >
                {/* Court Column Header */}
                <div
                  className={`${col.accent.headerBg} px-4 py-3 flex items-center justify-between gap-2 text-white`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <MapPin className="w-4 h-4 shrink-0" />
                    <h3 className="font-display text-xl tracking-wider uppercase truncate">
                      {col.name}
                    </h3>
                  </div>
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-black/20 tabular-nums shrink-0">
                    {col.finished.length} / {col.total} jugados
                  </span>
                </div>

                {/* Court Body */}
                <div className="p-3.5 sm:p-4 space-y-4 flex-1">
                  {/* Featured Active / Selected Match */}
                  {col.featured ? (
                    renderHeroScoreboard(col.featured, col.id)
                  ) : (
                    <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-6 text-center space-y-1.5">
                      <CheckCircle2 className="w-7 h-7 text-emerald-400 mx-auto" />
                      <p className="text-sm font-semibold text-slate-200">
                        {col.total === 0
                          ? 'Sin partidos en esta cancha este día'
                          : '¡Todas las planillas cargadas en esta cancha!'}
                      </p>
                    </div>
                  )}

                  {/* Pending Queue for this Court */}
                  {col.queue.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1">
                        Otros partidos en {col.name} ({col.queue.length})
                      </h4>
                      <div className="space-y-2">
                        {col.queue.map((m) => {
                          const home = m.home_team_id ? teamsMap.get(m.home_team_id) : null;
                          const away = m.away_team_id ? teamsMap.get(m.away_team_id) : null;
                          return (
                            <div
                              key={m.id}
                              onClick={() => handleSelectForCourt(col.id, m.id)}
                              className="bg-slate-950/70 border border-slate-800 hover:border-emerald-500/50 rounded-xl px-3 py-2.5 flex items-center justify-between gap-2.5 transition-colors cursor-pointer"
                            >
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex items-center gap-2 text-[11px] text-slate-400">
                                  <span className="font-bold text-slate-200 tabular-nums">
                                    {formatTimeLabel(m.scheduled_at)}
                                  </span>
                                  <span>·</span>
                                  <span className="truncate">{formatStageTag(m)}</span>
                                </div>
                                <div className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-slate-100 truncate">
                                  <span
                                    className="w-2 h-2 rounded-full shrink-0"
                                    style={{ backgroundColor: home?.color || '#475569' }}
                                  />
                                  <span className="truncate">{home?.name || 'Por definir'}</span>
                                  <span className="text-slate-500 text-[10px] font-bold">VS</span>
                                  <span
                                    className="w-2 h-2 rounded-full shrink-0"
                                    style={{ backgroundColor: away?.color || '#475569' }}
                                  />
                                  <span className="truncate">{away?.name || 'Por definir'}</span>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSelectForCourt(col.id, m.id);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-emerald-600 text-slate-200 hover:text-white text-xs font-bold shrink-0 transition-colors cursor-pointer"
                              >
                                <ClipboardList className="w-3.5 h-3.5" />
                                Cargar
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Collapsible Finished Matches for this Court */}
                  {col.finished.length > 0 && (
                    <div className="pt-2 border-t border-slate-800">
                      <button
                        type="button"
                        onClick={() =>
                          setShowFinishedByCourt((p) => ({ ...p, [col.id]: !showFinished }))
                        }
                        className="w-full flex items-center justify-between text-xs font-semibold text-slate-400 hover:text-slate-200 py-1 cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                          Finalizados en {col.name} ({col.finished.length})
                        </span>
                        {showFinished ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>

                      {showFinished && (
                        <div className="mt-2 space-y-2">
                          {col.finished.map((m) => {
                            const home = m.home_team_id ? teamsMap.get(m.home_team_id) : null;
                            const away = m.away_team_id ? teamsMap.get(m.away_team_id) : null;
                            const hs = m.home_score ?? 0;
                            const as = m.away_score ?? 0;
                            const isBusy = busyMatchId === m.id;
                            return (
                              <div
                                key={m.id}
                                className="bg-slate-950/60 border border-emerald-500/25 rounded-xl px-3 py-2 flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="text-[10px] text-slate-500 tabular-nums">
                                    {formatTimeLabel(m.scheduled_at)} · {formatStageTag(m)}
                                  </div>
                                  <div className="flex items-center gap-1.5 text-xs font-semibold truncate">
                                    <span
                                      className={
                                        hs > as ? 'text-emerald-400 font-bold' : 'text-slate-200'
                                      }
                                    >
                                      {home?.name || 'Local'}
                                    </span>
                                    <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono font-bold tabular-nums">
                                      {hs} - {as}
                                    </span>
                                    <span
                                      className={
                                        as > hs ? 'text-emerald-400 font-bold' : 'text-slate-200'
                                      }
                                    >
                                      {away?.name || 'Visitante'}
                                    </span>
                                  </div>
                                  {formatPenalties(m) && (
                                    <div className="text-[10px] font-bold text-amber-300">
                                      {formatPenalties(m)}
                                    </div>
                                  )}
                                </div>

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleReopenMatch(m, col.id)}
                                  title="Editar planilla de este partido"
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 shrink-0 cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {rosterTeam && (
        <RosterModal
          team={rosterTeam}
          players={players}
          onClose={() => setRosterTeam(null)}
          onSaved={onRefresh}
        />
      )}
    </div>
  );
};
