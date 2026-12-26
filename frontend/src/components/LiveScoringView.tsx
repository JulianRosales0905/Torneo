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
import { formatHour12h, STAGE_LABELS, STATUS_LABELS } from '../utils/formatters';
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

function getTimeSlot(iso: string | null): { sortMin: number; label: string } {
  if (!iso) return { sortMin: 9999, label: 'Sin hora' };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { sortMin: 9999, label: 'Sin hora' };
  return {
    sortMin: d.getHours() * 60 + d.getMinutes(),
    label: formatHour12h(d.getHours(), d.getMinutes()),
  };
}

function formatStageTag(m: Match): string {
  if (m.stage === 'group' && m.group_name) return `${m.group_name} · F${m.round_number}`;
  if (m.stage === 'league') return `F${m.round_number}`;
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
  const courtsMap = useMemo(() => new Map(courts.map((c) => [c.id, c])), [courts]);

  const availableDays = useMemo(() => {
    const set = new Set<string>();
    for (const m of matches) set.add(getLocalDateKey(m.scheduled_at));
    return Array.from(set).sort((a, b) => {
      if (a === 'unscheduled') return 1;
      if (b === 'unscheduled') return -1;
      return a.localeCompare(b);
    });
  }, [matches]);

  // Auto-select the first day that still has live or scheduled matches (so the view starts clean & focused)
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
  const [statusFilter, setStatusFilter] = useState<'all' | 'in_progress' | 'scheduled' | 'finished'>('all');
  const [busyMatchId, setBusyMatchId] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [penaltiesDraft, setPenaltiesDraft] = useState<Record<string, PenaltiesDraft>>({});
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    if (selectedDay !== 'all' && availableDays.length > 0 && !availableDays.includes(selectedDay)) {
      setSelectedDay(defaultDay);
    }
  }, [availableDays, defaultDay, selectedDay]);

  const liveMatches = useMemo(
    () => matches.filter((m) => m.status === 'in_progress'),
    [matches]
  );

  const finishedCount = useMemo(
    () => matches.filter((m) => m.status === 'finished').length,
    [matches]
  );

  const filteredMatches = useMemo(() => {
    return matches.filter((m) => {
      if (selectedDay !== 'all' && getLocalDateKey(m.scheduled_at) !== selectedDay) return false;
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      return true;
    });
  }, [matches, selectedDay, statusFilter]);

  // Group by Day -> Time Slot (parallel courts side by side)
  const groupedByDayAndTime = useMemo(() => {
    const dayMap = new Map<string, Match[]>();
    for (const m of filteredMatches) {
      const dk = getLocalDateKey(m.scheduled_at);
      const arr = dayMap.get(dk) || [];
      arr.push(m);
      dayMap.set(dk, arr);
    }

    const sortedDays = Array.from(dayMap.keys()).sort((a, b) => {
      if (a === 'unscheduled') return 1;
      if (b === 'unscheduled') return -1;
      return a.localeCompare(b);
    });

    return sortedDays.map((dayKey) => {
      const dayItems = dayMap.get(dayKey) || [];
      const slotMap = new Map<number, { label: string; matches: Match[] }>();
      for (const m of dayItems) {
        const { sortMin, label } = getTimeSlot(m.scheduled_at);
        const slot = slotMap.get(sortMin) || { label, matches: [] };
        slot.matches.push(m);
        slotMap.set(sortMin, slot);
      }

      const slots = Array.from(slotMap.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([sortMin, slot]) => ({
          sortMin,
          label: slot.label,
          matches: [...slot.matches].sort((a, b) => {
            const cA = a.court_id ? courtsMap.get(a.court_id)?.name || '' : 'ZZZ';
            const cB = b.court_id ? courtsMap.get(b.court_id)?.name || '' : 'ZZZ';
            return cA.localeCompare(cB);
          }),
        }));

      return { dayKey, label: formatDayChip(dayKey), slots };
    });
  }, [filteredMatches, courtsMap]);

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

  const renderCompactCard = (m: Match) => {
    const home = m.home_team_id ? teamsMap.get(m.home_team_id) : null;
    const away = m.away_team_id ? teamsMap.get(m.away_team_id) : null;
    const court = m.court_id ? courtsMap.get(m.court_id) : null;
    const isBusy = busyMatchId === m.id;
    const isLive = m.status === 'in_progress';
    const isFinished = m.status === 'finished';
    const isExpanded = expandedId === m.id;
    const matchEventsCount = events.filter((e) => e.match_id === m.id).length;

    const homeScore = m.home_score ?? 0;
    const awayScore = m.away_score ?? 0;
    const homeWinning = isFinished && homeScore > awayScore;
    const awayWinning = isFinished && awayScore > homeScore;

    return (
      <div
        key={m.id}
        className={`rounded-2xl border transition-all overflow-hidden ${
          isLive
            ? 'bg-slate-900 border-amber-500/60 ring-1 ring-amber-500/25 shadow-lg'
            : isFinished
            ? 'bg-slate-900/90 border-emerald-500/30'
            : 'bg-slate-900 border-slate-800 hover:border-slate-700'
        }`}
      >
        {/* Slim Header: Court + Stage + Primary Status Action */}
        <div className="px-3.5 py-2 border-b border-slate-800/80 bg-slate-950/50 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-200 truncate">
              <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              {court ? court.name : 'Sin cancha'}
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 shrink-0">
              {formatStageTag(m)}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {m.status === 'scheduled' && (
              <>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleStartMatch(m)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer"
                >
                  <Play className="w-3 h-3" />
                  Iniciar
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleFinishMatch(m)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer"
                >
                  <CheckCircle2 className="w-3 h-3" />
                  Finalizar
                </button>
              </>
            )}

            {isLive && (
              <>
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                  En vivo
                </span>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleFinishMatch(m)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer"
                >
                  <CheckCircle2 className="w-3 h-3" />
                  Finalizar
                </button>
              </>
            )}

            {isFinished && (
              <>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400">
                  {STATUS_LABELS.finished}
                </span>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleReopenMatch(m)}
                  title="Reabrir para editar marcador"
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Compact Scoreboard Body (2 sleek horizontal rows) */}
        <div className="px-3.5 py-3 space-y-2">
          {/* Home Row */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="w-7 h-7 rounded-lg flex items-center justify-center font-extrabold text-[10px] text-white shrink-0 shadow-xs"
                style={{ backgroundColor: home?.color || '#475569' }}
              >
                {home?.short_name || home?.name.slice(0, 3).toUpperCase() || 'LOC'}
              </span>
              <span
                className={`text-sm font-bold truncate ${
                  homeWinning ? 'text-emerald-400' : 'text-slate-100'
                }`}
              >
                {home ? home.name : 'Por definir'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {!isFinished && (
                <button
                  type="button"
                  disabled={isBusy || homeScore <= 0}
                  onClick={() => handleGoalDelta(m, 'home', -1)}
                  aria-label="Restar gol local"
                  className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-white flex items-center justify-center cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
              )}
              <span
                className={`w-9 text-center text-2xl font-display font-bold tabular-nums ${
                  homeWinning ? 'text-emerald-400' : 'text-white'
                }`}
              >
                {m.home_score ?? 0}
              </span>
              {!isFinished && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleGoalDelta(m, 'home', 1)}
                  aria-label="Sumar gol local"
                  className="w-8 h-8 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 text-white flex items-center justify-center cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Away Row */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="w-7 h-7 rounded-lg flex items-center justify-center font-extrabold text-[10px] text-white shrink-0 shadow-xs"
                style={{ backgroundColor: away?.color || '#475569' }}
              >
                {away?.short_name || away?.name.slice(0, 3).toUpperCase() || 'VIS'}
              </span>
              <span
                className={`text-sm font-bold truncate ${
                  awayWinning ? 'text-emerald-400' : 'text-slate-100'
                }`}
              >
                {away ? away.name : 'Por definir'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {!isFinished && (
                <button
                  type="button"
                  disabled={isBusy || awayScore <= 0}
                  onClick={() => handleGoalDelta(m, 'away', -1)}
                  aria-label="Restar gol visitante"
                  className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-white flex items-center justify-center cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
              )}
              <span
                className={`w-9 text-center text-2xl font-display font-bold tabular-nums ${
                  awayWinning ? 'text-emerald-400' : 'text-white'
                }`}
              >
                {m.away_score ?? 0}
              </span>
              {!isFinished && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleGoalDelta(m, 'away', 1)}
                  aria-label="Sumar gol visitante"
                  className="w-8 h-8 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 text-white flex items-center justify-center cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Penalties inline only when knockout match is tied */}
          {isTiedKnockout(m) && eventsEnabled && m.home_score !== null && !isFinished && (
            <div className="pt-1">
              <PenaltiesInput
                value={penaltiesFor(m)}
                onChange={(v) => setPenaltiesDraft((p) => ({ ...p, [m.id]: v }))}
                homeName={home?.name || 'local'}
                awayName={away?.name || 'visitante'}
              />
            </div>
          )}
          {isFinished && formatPenalties(m) && (
            <p className="text-center text-xs font-bold text-amber-300 pt-0.5">
              {formatPenalties(m)}
            </p>
          )}
        </div>

        {/* Slim Collapsible Footer for Events & Notes */}
        <div className="px-3.5 py-1.5 border-t border-slate-800/70 bg-slate-950/35">
          <button
            type="button"
            onClick={() => setExpandedId(isExpanded ? null : m.id)}
            className="w-full flex items-center justify-between text-[11px] font-medium text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              <FileText className="w-3 h-3" />
              {eventsEnabled ? `Goles, tarjetas y notas` : 'Notas del partido'}
              {matchEventsCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-emerald-500/15 text-emerald-400 font-bold text-[10px]">
                  {matchEventsCount}
                </span>
              )}
              {m.notes && <span className="text-slate-500 truncate max-w-[140px]">· {m.notes}</span>}
            </span>
            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {isExpanded && (
            <div className="pt-3 pb-1.5 space-y-3">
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
              {!isFinished && (
                <input
                  type="text"
                  value={notesDraft[m.id] !== undefined ? notesDraft[m.id] : m.notes || ''}
                  onChange={(e) => setNotesDraft((p) => ({ ...p, [m.id]: e.target.value }))}
                  onBlur={() => handleSaveNotes(m)}
                  aria-label="Notas del partido"
                  placeholder="Observaciones o notas (se guardan al salir)..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-200"
                />
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-3xl font-display tracking-wider text-white flex items-center gap-2">
            <Radio className="w-6 h-6 text-amber-400" />
            Marcador en Vivo
          </h2>
          <p className="text-xs sm:text-sm text-slate-400">
            Toca <strong>+</strong> o <strong>-</strong> para anotar goles y pulsa <strong>Finalizar</strong> para actualizar la tabla.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold">
          {liveMatches.length > 0 && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 tabular-nums">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
              {liveMatches.length} en vivo
            </span>
          )}
          <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 tabular-nums">
            {finishedCount} / {matches.length} jugados
          </span>
        </div>
      </div>

      {/* Live Now Strip (only when there are matches actively playing) */}
      {liveMatches.length > 0 && statusFilter !== 'finished' && (
        <div className="bg-amber-500/5 border border-amber-500/30 rounded-2xl p-3.5 space-y-3">
          <div className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
            En juego ahora ({liveMatches.length})
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {liveMatches.map(renderCompactCard)}
          </div>
        </div>
      )}

      {/* Single Compact Filter Bar: Day Tabs + Status Pills */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2.5">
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

        <div className="inline-flex rounded-xl bg-slate-950 border border-slate-800 p-0.5 self-start md:self-auto">
          {(
            [
              ['all', 'Todos'],
              ['in_progress', 'En vivo'],
              ['scheduled', 'Por jugar'],
              ['finished', 'Finalizados'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              onClick={() => setStatusFilter(val)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                statusFilter === val
                  ? 'bg-slate-700 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Matches Grouped by Time Slot */}
      {groupedByDayAndTime.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-2">
          <Trophy className="w-7 h-7 text-slate-600 mx-auto" />
          <p className="text-sm text-slate-300 font-medium">
            No hay partidos en {tournament.name} con este filtro.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {groupedByDayAndTime.map((dayGroup) => (
            <div key={dayGroup.dayKey} className="space-y-4">
              {selectedDay === 'all' && (
                <h3 className="text-lg font-display tracking-wider text-emerald-400 border-b border-slate-800 pb-1.5">
                  {dayGroup.label}
                </h3>
              )}

              <div className="space-y-4">
                {dayGroup.slots.map((slot) => (
                  <div key={`${dayGroup.dayKey}-${slot.sortMin}`} className="space-y-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-xs font-bold text-white tabular-nums">
                        <Clock className="w-3.5 h-3.5 text-emerald-400" />
                        {slot.label}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {slot.matches.length}{' '}
                        {slot.matches.length === 1 ? 'partido' : 'en paralelo'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                      {slot.matches.map(renderCompactCard)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
