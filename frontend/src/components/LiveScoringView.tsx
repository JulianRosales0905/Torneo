import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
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
  const [selectedDay, setSelectedDay] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'in_progress' | 'scheduled' | 'finished'>('all');
  const [busyMatchId, setBusyMatchId] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [penaltiesDraft, setPenaltiesDraft] = useState<Record<string, PenaltiesDraft>>({});
  const [openEvents, setOpenEvents] = useState<Record<string, boolean>>({});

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

  const liveMatches = useMemo(
    () => matches.filter((m) => m.status === 'in_progress'),
    [matches]
  );

  const filteredMatches = useMemo(() => {
    return matches.filter((m) => {
      if (selectedDay !== 'all' && getLocalDateKey(m.scheduled_at) !== selectedDay) return false;
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      return true;
    });
  }, [matches, selectedDay, statusFilter]);

  // Group filtered matches by Day -> Time Slot (so simultaneous matches appear side by side)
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
      toast('Esta llave está empatada: registra los penales para definir al ganador.', 'error');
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

  const renderScoreboardCard = (m: Match) => {
    const home = m.home_team_id ? teamsMap.get(m.home_team_id) : null;
    const away = m.away_team_id ? teamsMap.get(m.away_team_id) : null;
    const court = m.court_id ? courtsMap.get(m.court_id) : null;
    const isBusy = busyMatchId === m.id;
    const isLive = m.status === 'in_progress';
    const isFinished = m.status === 'finished';

    return (
      <div
        key={m.id}
        className={`rounded-2xl border p-4 space-y-4 transition-all ${
          isLive
            ? 'bg-slate-900 border-amber-500/60 ring-1 ring-amber-500/30 shadow-lg'
            : isFinished
            ? 'bg-slate-900/90 border-emerald-500/35'
            : 'bg-slate-900 border-slate-800'
        }`}
      >
        {/* Top Bar: Court + Stage + Status */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-xs font-bold text-slate-200">
              <MapPin className="w-3.5 h-3.5 text-emerald-400" />
              {court ? court.name : 'Sin cancha'}
            </span>
            <span className="text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-800 text-slate-300">
              {formatStageTag(m)}
            </span>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full ${
              isLive
                ? 'bg-amber-500/20 text-amber-300'
                : isFinished
                ? 'bg-emerald-500/15 text-emerald-400'
                : 'bg-sky-500/15 text-sky-400'
            }`}
          >
            {isLive && <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />}
            {STATUS_LABELS[m.status]}
          </span>
        </div>

        {/* Live Scoreboard Controls */}
        <div className="grid grid-cols-2 gap-3">
          {/* Home Team */}
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 flex flex-col items-center gap-2.5 text-center">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center font-extrabold text-xs text-white shadow"
              style={{ backgroundColor: home?.color || '#475569' }}
            >
              {home?.short_name || home?.name.slice(0, 3).toUpperCase() || 'LOC'}
            </div>
            <div className="text-xs sm:text-sm font-bold text-slate-100 line-clamp-2 min-h-[2.25rem] flex items-center">
              {home ? home.name : 'Por definir'}
            </div>

            <div className="flex items-center gap-1 sm:gap-2">
              <button
                type="button"
                disabled={isBusy || isFinished || (m.home_score ?? 0) <= 0}
                onClick={() => handleGoalDelta(m, 'home', -1)}
                className="w-11 h-11 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-white flex items-center justify-center cursor-pointer"
                title="Restar 1 gol"
                aria-label="Restar 1 gol"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-8 sm:w-10 text-center text-3xl font-display font-bold text-white tabular-nums">
                {m.home_score ?? 0}
              </span>
              <button
                type="button"
                disabled={isBusy || isFinished}
                onClick={() => handleGoalDelta(m, 'home', 1)}
                className="w-11 h-11 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-35 text-white flex items-center justify-center cursor-pointer"
                title="Sumar 1 gol"
                aria-label="Sumar 1 gol"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Away Team */}
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 flex flex-col items-center gap-2.5 text-center">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center font-extrabold text-xs text-white shadow"
              style={{ backgroundColor: away?.color || '#475569' }}
            >
              {away?.short_name || away?.name.slice(0, 3).toUpperCase() || 'VIS'}
            </div>
            <div className="text-xs sm:text-sm font-bold text-slate-100 line-clamp-2 min-h-[2.25rem] flex items-center">
              {away ? away.name : 'Por definir'}
            </div>

            <div className="flex items-center gap-1 sm:gap-2">
              <button
                type="button"
                disabled={isBusy || isFinished || (m.away_score ?? 0) <= 0}
                onClick={() => handleGoalDelta(m, 'away', -1)}
                className="w-11 h-11 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-white flex items-center justify-center cursor-pointer"
                title="Restar 1 gol"
                aria-label="Restar 1 gol"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-8 sm:w-10 text-center text-3xl font-display font-bold text-white tabular-nums">
                {m.away_score ?? 0}
              </span>
              <button
                type="button"
                disabled={isBusy || isFinished}
                onClick={() => handleGoalDelta(m, 'away', 1)}
                className="w-11 h-11 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-35 text-white flex items-center justify-center cursor-pointer"
                title="Sumar 1 gol"
                aria-label="Sumar 1 gol"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {isTiedKnockout(m) && eventsEnabled && m.home_score !== null && !isFinished && (
          <PenaltiesInput
            value={penaltiesFor(m)}
            onChange={(v) => setPenaltiesDraft((p) => ({ ...p, [m.id]: v }))}
            homeName={home?.name || 'local'}
            awayName={away?.name || 'visitante'}
          />
        )}
        {isFinished && formatPenalties(m) && (
          <p className="text-center text-xs font-bold text-amber-300">{formatPenalties(m)}</p>
        )}

        {/* Notes & Action Buttons */}
        <div className="space-y-2.5 pt-1">
          {eventsEnabled && home && away && (
            <details
              open={openEvents[m.id] ?? isLive}
              onToggle={(e) => {
                const open = e.currentTarget.open;
                setOpenEvents((p) => ({ ...p, [m.id]: open }));
              }}
              className="border border-slate-800 rounded-xl px-3 py-2"
            >
              <summary className="text-xs font-semibold text-slate-300 cursor-pointer select-none">
                Goles y tarjetas ({events.filter((e) => e.match_id === m.id).length})
              </summary>
              <div className="pt-3">
                <MatchEvents
                  match={m}
                  home={home}
                  away={away}
                  events={events}
                  players={players}
                  onChanged={onRefresh}
                  hideTitle
                />
              </div>
            </details>
          )}
          {!isFinished && (
            <input
              type="text"
              value={notesDraft[m.id] !== undefined ? notesDraft[m.id] : m.notes || ''}
              onChange={(e) => setNotesDraft((p) => ({ ...p, [m.id]: e.target.value }))}
              onBlur={() => handleSaveNotes(m)}
              aria-label="Notas del partido"
              placeholder="Notas del partido (opcional)..."
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-200"
            />
          )}
          {isFinished && m.notes && (
            <p className="text-xs text-slate-400 bg-slate-950/60 border border-slate-800 rounded-lg px-3 py-1.5">
              {m.notes}
            </p>
          )}

          <div className="flex items-center justify-end gap-2">
            {m.status === 'scheduled' && (
              <>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleStartMatch(m)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  Iniciar Partido
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleFinishMatch(m)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Guardar Final
                </button>
              </>
            )}

            {isLive && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleFinishMatch(m)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold shadow cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                Finalizar Partido y Sumar Puntos
              </button>
            )}

            {isFinished && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleReopenMatch(m)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reabrir para editar marcador
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-display tracking-wider text-white flex items-center gap-2.5">
            <Radio className="w-6 h-6 text-amber-400" />
            Mesa de Control — Marcador en Vivo
          </h2>
          <p className="text-sm text-slate-400">
            Controla los partidos que se juegan a la misma hora en cada cancha, suma goles al instante y finaliza encuentros para actualizar la tabla.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold">
          <span className="px-3 py-1.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 tabular-nums">
            {liveMatches.length} en juego
          </span>
          <span className="px-3 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 tabular-nums">
            {matches.filter((m) => m.status === 'finished').length} / {matches.length} finalizados
          </span>
        </div>
      </div>

      {/* Live Now Highlight Section */}
      {liveMatches.length > 0 && statusFilter !== 'finished' && (
        <div className="bg-amber-500/5 border border-amber-500/30 rounded-2xl p-4 sm:p-5 space-y-4">
          <h3 className="text-sm font-bold uppercase tracking-wider text-amber-300 flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse" />
            Jugándose ahora mismo ({liveMatches.length})
          </h3>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {liveMatches.map(renderScoreboardCard)}
          </div>
        </div>
      )}

      {/* Day & Status Filters */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setSelectedDay('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              selectedDay === 'all'
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-950 text-slate-300 border border-slate-800 hover:bg-slate-800'
            }`}
          >
            Todos los días
          </button>
          {availableDays.map((dk) => (
            <button
              key={dk}
              onClick={() => setSelectedDay(dk)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                selectedDay === dk
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-950 text-slate-300 border border-slate-800 hover:bg-slate-800'
              }`}
            >
              {formatDayChip(dk)}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80">
          {(
            [
              ['all', 'Todos'],
              ['in_progress', 'En juego'],
              ['scheduled', 'Por jugar'],
              ['finished', 'Finalizados'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              onClick={() => setStatusFilter(val)}
              className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                statusFilter === val
                  ? 'bg-slate-700 text-white'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Matches Grouped by Day -> Simultaneous Time Slot */}
      {groupedByDayAndTime.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center space-y-2">
          <Trophy className="w-8 h-8 text-slate-600 mx-auto" />
          <p className="text-slate-300 font-medium">
            No hay partidos para mostrar en {tournament.name} con este filtro.
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {groupedByDayAndTime.map((dayGroup) => (
            <div key={dayGroup.dayKey} className="space-y-4">
              <h3 className="text-xl font-display tracking-wider text-emerald-400 border-b border-slate-800 pb-2">
                {dayGroup.label}
              </h3>

              <div className="space-y-5">
                {dayGroup.slots.map((slot) => (
                  <div key={`${dayGroup.dayKey}-${slot.sortMin}`} className="space-y-3">
                    <div className="flex items-center gap-2.5">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900 border border-slate-700 text-xs font-bold text-white tabular-nums">
                        <Clock className="w-3.5 h-3.5 text-emerald-400" />
                        Turno {slot.label}
                      </span>
                      <span className="text-xs text-slate-400">
                        {slot.matches.length}{' '}
                        {slot.matches.length === 1
                          ? 'partido en este turno'
                          : 'partidos en paralelo'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {slot.matches.map(renderScoreboardCard)}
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
