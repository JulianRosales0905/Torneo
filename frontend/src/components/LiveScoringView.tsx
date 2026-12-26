import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  MapPin,
  Minus,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Trophy,
} from 'lucide-react';
import { api } from '../api/client';
import { Court, Match, MatchEvent, Player, Team, Tournament } from '../types';
import { formatHour12h, STAGE_LABELS } from '../utils/formatters';
import { formatPenalties, isKnockout } from '../utils/matches';
import { MatchEvents } from './MatchEvents';
import { PenaltiesDraft, penaltiesDecided, PenaltiesInput } from './PenaltiesInput';
import { toast } from './Toaster';

interface LiveScoringViewProps {
  tournament: Tournament;
  matches: Match[];
  teams: Team[];
  courts: Court[];
  events: MatchEvent[];
  players: Player[];
  eventsEnabled: boolean;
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
  onMatchUpdated,
  onRefresh,
}) => {
  const teamsMap = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);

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
  const [busyMatchId, setBusyMatchId] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [penaltiesDraft, setPenaltiesDraft] = useState<Record<string, PenaltiesDraft>>({});
  const [expandedEventsId, setExpandedEventsId] = useState<string | null>(null);
  const [showFinishedByCourt, setShowFinishedByCourt] = useState<Record<string, boolean>>({});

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

  // Build court columns: active courts + any court referenced in dayMatches + 'unassigned' if needed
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

      // Featured match at the top of the court column: active live match, or first upcoming match
      const featured = live[0] || upcoming[0] || null;
      const extraLive = live.slice(1);
      const queue = featured
        ? [...extraLive, ...upcoming.filter((m) => m.id !== featured.id)]
        : [];

      return {
        ...court,
        accent: COURT_ACCENTS[idx % COURT_ACCENTS.length],
        featured,
        queue,
        finished,
        total: cMatches.length,
      };
    });
  }, [courts, dayMatches]);

  const liveCount = useMemo(() => matches.filter((m) => m.status === 'in_progress').length, [matches]);
  const finishedCount = useMemo(() => matches.filter((m) => m.status === 'finished').length, [matches]);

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
      onMatchUpdated(await api.updateMatch(m.id, { ...patch, allow_conflicts: true }));
    } finally {
      setBusyMatchId(null);
    }
  };

  const handleStartMatch = (m: Match) => {
    patchMatch(m, {
      status: 'in_progress',
      home_score: m.home_score ?? 0,
      away_score: m.away_score ?? 0,
    });
  };

  const handleGoalDelta = (m: Match, side: 'home' | 'away', delta: number) => {
    const currentHome = m.home_score ?? 0;
    const currentAway = m.away_score ?? 0;
    const nextHome = side === 'home' ? Math.max(0, currentHome + delta) : currentHome;
    const nextAway = side === 'away' ? Math.max(0, currentAway + delta) : currentAway;

    patchMatch(m, {
      home_score: nextHome,
      away_score: nextAway,
      status: m.status === 'scheduled' ? 'in_progress' : m.status,
    });
  };

  const penaltiesFor = (m: Match): PenaltiesDraft =>
    penaltiesDraft[m.id] || {
      home: m.home_penalties != null ? String(m.home_penalties) : '',
      away: m.away_penalties != null ? String(m.away_penalties) : '',
    };

  const isTiedKnockout = (m: Match) =>
    isKnockout(m) && (m.home_score ?? 0) === (m.away_score ?? 0);

  const handleSaveNotes = async (m: Match) => {
    const draft = notesDraft[m.id];
    if (draft === undefined || draft === m.notes) return;
    await patchMatch(m, { notes: draft });
  };

  const handleFinishMatch = async (m: Match) => {
    const tied = isTiedKnockout(m);
    const pens = penaltiesFor(m);
    if (tied && eventsEnabled && !penaltiesDecided(pens)) {
      toast('Llave empatada: registra los penales para definir al ganador.', 'error');
      return;
    }
    await patchMatch(m, {
      ...(eventsEnabled && isKnockout(m)
        ? {
            home_penalties: tied ? Number(pens.home) : null,
            away_penalties: tied ? Number(pens.away) : null,
          }
        : {}),
      status: 'finished',
      home_score: m.home_score ?? 0,
      away_score: m.away_score ?? 0,
      notes: notesDraft[m.id] !== undefined ? notesDraft[m.id] : m.notes,
    });
    toast('Partido finalizado');
  };

  const handleReopenMatch = (m: Match) => {
    patchMatch(m, { status: 'in_progress' });
  };

  const renderHeroScoreboard = (m: Match) => {
    const home = m.home_team_id ? teamsMap.get(m.home_team_id) : null;
    const away = m.away_team_id ? teamsMap.get(m.away_team_id) : null;
    const isBusy = busyMatchId === m.id;
    const isLive = m.status === 'in_progress';
    const isExpanded = expandedEventsId === m.id;
    const matchEventsCount = events.filter((e) => e.match_id === m.id).length;

    const homeScore = m.home_score ?? 0;
    const awayScore = m.away_score ?? 0;

    return (
      <div
        className={`rounded-2xl border p-4 space-y-4 transition-all ${
          isLive
            ? 'bg-slate-950 border-amber-500/60 ring-1 ring-amber-500/25 shadow-md'
            : 'bg-slate-950 border-slate-800'
        }`}
      >
        {/* Status & Match Time Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {isLive ? (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                En juego
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-sky-500/15 text-sky-400">
                Próximo turno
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

        {/* Big Split Scoreboard Display */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-3 pt-1">
          {/* Home Team */}
          <div className="flex flex-col items-center text-center gap-2 min-w-0">
            <div
              className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center font-extrabold text-xs sm:text-sm text-white shadow-md"
              style={{ backgroundColor: home?.color || '#475569' }}
            >
              {home?.short_name || home?.name.slice(0, 3).toUpperCase() || 'LOC'}
            </div>
            <span className="text-xs sm:text-sm font-bold text-slate-100 line-clamp-2 min-h-[2.25rem] flex items-center justify-center px-1">
              {home ? home.name : 'Por definir'}
            </span>
          </div>

          {/* Center Score */}
          <div className="flex items-center gap-2 sm:gap-3 px-3 sm:px-4 py-2 rounded-2xl bg-slate-900 border border-slate-800">
            <span className="text-4xl sm:text-5xl font-display font-bold text-white tabular-nums leading-none">
              {homeScore}
            </span>
            <span className="text-2xl font-display text-slate-500 leading-none">:</span>
            <span className="text-4xl sm:text-5xl font-display font-bold text-white tabular-nums leading-none">
              {awayScore}
            </span>
          </div>

          {/* Away Team */}
          <div className="flex flex-col items-center text-center gap-2 min-w-0">
            <div
              className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center font-extrabold text-xs sm:text-sm text-white shadow-md"
              style={{ backgroundColor: away?.color || '#475569' }}
            >
              {away?.short_name || away?.name.slice(0, 3).toUpperCase() || 'VIS'}
            </div>
            <span className="text-xs sm:text-sm font-bold text-slate-100 line-clamp-2 min-h-[2.25rem] flex items-center justify-center px-1">
              {away ? away.name : 'Por definir'}
            </span>
          </div>
        </div>

        {/* Big Touch-Friendly +1 GOL / - Controls */}
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isBusy || homeScore <= 0}
              onClick={() => handleGoalDelta(m, 'home', -1)}
              aria-label="Restar 1 gol al local"
              className="w-10 h-11 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleGoalDelta(m, 'home', 1)}
              className="flex-1 h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1 shadow cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              1 GOL
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isBusy || awayScore <= 0}
              onClick={() => handleGoalDelta(m, 'away', -1)}
              aria-label="Restar 1 gol al visitante"
              className="w-10 h-11 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleGoalDelta(m, 'away', 1)}
              className="flex-1 h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1 shadow cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              1 GOL
            </button>
          </div>
        </div>

        {/* Penalties (only when knockout match is tied) */}
        {isTiedKnockout(m) && eventsEnabled && m.home_score !== null && (
          <PenaltiesInput
            value={penaltiesFor(m)}
            onChange={(v) => setPenaltiesDraft((p) => ({ ...p, [m.id]: v }))}
            homeName={home?.name || 'local'}
            awayName={away?.name || 'visitante'}
          />
        )}

        {/* Primary Action Row: Start / Finish */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {!isLive ? (
            <>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleStartMatch(m)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs sm:text-sm font-bold cursor-pointer"
              >
                <Play className="w-4 h-4" />
                Iniciar Partido
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleFinishMatch(m)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs sm:text-sm font-bold cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                Guardar Final
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleFinishMatch(m)}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-bold shadow cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              Finalizar Partido y Sumar Puntos
            </button>
          )}
        </div>

        {/* Collapsible Events & Notes Drawer */}
        <div className="pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={() => setExpandedEventsId(isExpanded ? null : m.id)}
            className="w-full flex items-center justify-between text-xs font-medium text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5" />
              {eventsEnabled ? 'Goleadores, tarjetas y notas' : 'Notas del partido'}
              {matchEventsCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 font-bold text-[10px]">
                  {matchEventsCount}
                </span>
              )}
            </span>
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {isExpanded && (
            <div className="pt-3 space-y-3">
              {eventsEnabled && home && away && (
                <MatchEvents
                  match={m}
                  home={home}
                  away={away}
                  events={events}
                  players={players}
                  onChanged={onRefresh}
                  hideTitle
                />
              )}
              <input
                type="text"
                value={notesDraft[m.id] !== undefined ? notesDraft[m.id] : m.notes || ''}
                onChange={(e) => setNotesDraft((p) => ({ ...p, [m.id]: e.target.value }))}
                onBlur={() => handleSaveNotes(m)}
                aria-label="Notas del partido"
                placeholder="Observaciones o incidencias (se guardan al salir)..."
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-200"
              />
            </div>
          )}
        </div>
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
            Mesa de Control por Canchas
          </h2>
          <p className="text-xs sm:text-sm text-slate-400">
            Controla cada cancha en paralelo: toca <strong>+1 GOL</strong> y pulsa <strong>Finalizar</strong> para pasar automáticamente al siguiente turno.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold">
          {liveCount > 0 && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 tabular-nums">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
              {liveCount} en vivo
            </span>
          )}
          <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 tabular-nums">
            {finishedCount} / {matches.length} jugados
          </span>
        </div>
      </div>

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
                  {/* Featured Active / Next Match */}
                  {col.featured ? (
                    renderHeroScoreboard(col.featured)
                  ) : (
                    <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-6 text-center space-y-1.5">
                      <CheckCircle2 className="w-7 h-7 text-emerald-400 mx-auto" />
                      <p className="text-sm font-semibold text-slate-200">
                        {col.total === 0
                          ? 'Sin partidos en esta cancha este día'
                          : '¡Jornada completada en esta cancha!'}
                      </p>
                    </div>
                  )}

                  {/* Upcoming Queue for this Court */}
                  {col.queue.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1">
                        Próximos en {col.name} ({col.queue.length})
                      </h4>
                      <div className="space-y-2">
                        {col.queue.map((m) => {
                          const home = m.home_team_id ? teamsMap.get(m.home_team_id) : null;
                          const away = m.away_team_id ? teamsMap.get(m.away_team_id) : null;
                          const isBusy = busyMatchId === m.id;
                          return (
                            <div
                              key={m.id}
                              className="bg-slate-950/70 border border-slate-800 hover:border-slate-700 rounded-xl px-3 py-2.5 flex items-center justify-between gap-2.5 transition-colors"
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
                                disabled={isBusy}
                                onClick={() => handleStartMatch(m)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-amber-600 text-slate-200 hover:text-white text-xs font-bold shrink-0 transition-colors cursor-pointer"
                              >
                                <Play className="w-3 h-3" />
                                Iniciar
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
                                  onClick={() => handleReopenMatch(m)}
                                  title="Reabrir para editar marcador"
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
    </div>
  );
};
