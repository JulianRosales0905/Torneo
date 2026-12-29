import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CalendarDays,
  Check,
  Database,
  Download,
  Edit3,
  FileText,
  Layers,
  List,
  Lock,
  MapPin,
  Minus,
  Moon,
  Plus,
  Sparkles,
  Sun,
  Trash2,
  Trophy,
  Unlock,
  X,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import { Court, Match, MatchEvent, MatchStage, MatchStatus, Player, ScheduleConflict, Team, Tournament } from '../types';
import {
  formatDateTime,
  formatHour12h,
  fromDatetimeLocalValue,
  STAGE_LABELS,
  STATUS_LABELS,
  toDatetimeLocalValue,
} from '../utils/formatters';
import { downloadCalendarAsPng } from '../utils/calendarImageExport';
import { formatPenalties, isKnockout } from '../utils/matches';
import { useEscapeKey } from '../utils/useEscapeKey';
import { FixtureGeneratorModal } from './FixtureGeneratorModal';
import { MatchEvents } from './MatchEvents';
import { PenaltiesDraft, penaltiesDecided, PenaltiesInput } from './PenaltiesInput';
import { PlanillasModal } from './PlanillasModal';
import { toast } from './Toaster';

interface MatchesViewProps {
  tournament: Tournament;
  matches: Match[];
  teams: Team[];
  courts: Court[];
  events: MatchEvent[];
  players: Player[];
  eventsEnabled: boolean;
  onRefresh: () => Promise<void>;
}

interface MatchFormState {
  id?: string;
  home_team_id: string;
  away_team_id: string;
  court_id: string;
  scheduled_at: string;
  duration_minutes: number;
  stage: MatchStage;
  group_name: string;
  round_number: number;
  home_score: string;
  away_score: string;
  status: MatchStatus;
  notes: string;
}

function getLocalDateKey(iso: string | null): string {
  if (!iso) return 'unscheduled';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'unscheduled';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatDayHeader(dateKey: string): { weekday: string; dayMonth: string } {
  if (dateKey === 'unscheduled') {
    return { weekday: 'Sin fecha', dayMonth: 'Por programar' };
  }
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const weekday = dt.toLocaleDateString('es-ES', { weekday: 'long' });
  const dayMonth = dt.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });
  return {
    weekday: weekday.charAt(0).toUpperCase() + weekday.slice(1),
    dayMonth: dayMonth.toUpperCase(),
  };
}

function formatTimeOnly(iso: string | null): { time: string; isNight: boolean } {
  if (!iso) return { time: '--:--', isNight: false };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { time: '--:--', isNight: false };
  return {
    time: formatHour12h(d.getHours(), d.getMinutes()),
    isNight: d.getHours() >= 18,
  };
}

export const MatchesView: React.FC<MatchesViewProps> = ({
  tournament,
  matches,
  teams,
  courts,
  events,
  players,
  eventsEnabled,
  onRefresh,
}) => {
  const [viewMode, setViewMode] = useState<'calendar' | 'groups' | 'list'>('calendar');
  const [filterCourt, setFilterCourt] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterStage, setFilterStage] = useState<string>('all');
  const [calendarLocked, setCalendarLocked] = useState<boolean>(() => {
    return localStorage.getItem(`torneopro-lock-${tournament.id}`) === 'true';
  });
  const [showGenerator, setShowGenerator] = useState(false);
  const [planillas, setPlanillas] = useState<{ matchId?: string } | null>(null);

  const toggleCalendarLock = () => {
    const next = !calendarLocked;
    setCalendarLocked(next);
    localStorage.setItem(`torneopro-lock-${tournament.id}`, String(next));
  };
  const [editingMatch, setEditingMatch] = useState<MatchFormState | null>(null);
  const [conflicts, setConflicts] = useState<ScheduleConflict[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Dedicated Score / Result modal state
  const [scoreModal, setScoreModal] = useState<{
    match: Match;
    home_score: number;
    away_score: number;
    status: 'finished' | 'in_progress';
    notes: string;
    penalties: PenaltiesDraft;
  } | null>(null);
  const [savingScore, setSavingScore] = useState(false);

  // Quick score inline editing state (kept for list view quick click)
  const [quickScores, setQuickScores] = useState<Record<string, { home: string; away: string }>>({});

  useEscapeKey(scoreModal !== null || editingMatch !== null, () => {
    setScoreModal(null);
    setEditingMatch(null);
  });

  const scoreIsTiedKnockout =
    scoreModal !== null &&
    eventsEnabled &&
    scoreModal.status === 'finished' &&
    isKnockout(scoreModal.match) &&
    scoreModal.home_score === scoreModal.away_score;

  const openScoreModal = (m: Match, home = m.home_score ?? 0, away = m.away_score ?? 0) => {
    setScoreModal({
      match: m,
      home_score: home,
      away_score: away,
      penalties: {
        home: m.home_penalties != null ? String(m.home_penalties) : '',
        away: m.away_penalties != null ? String(m.away_penalties) : '',
      },
      status: m.status === 'in_progress' ? 'in_progress' : 'finished',
      notes: m.notes || '',
    });
  };

  const handleSaveScoreModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scoreModal) return;
    const { penalties } = scoreModal;
    if (scoreIsTiedKnockout && !penaltiesDecided(penalties)) {
      toast('Esta llave está empatada: registra los penales para definir al ganador.', 'error');
      return;
    }
    setSavingScore(true);
    try {
      await api.updateMatch(scoreModal.match.id, {
        home_score: Math.max(0, Number(scoreModal.home_score) || 0),
        away_score: Math.max(0, Number(scoreModal.away_score) || 0),
        status: scoreModal.status,
        notes: scoreModal.notes,
        ...(eventsEnabled && isKnockout(scoreModal.match)
          ? {
              home_penalties: scoreIsTiedKnockout ? Number(penalties.home) : null,
              away_penalties: scoreIsTiedKnockout ? Number(penalties.away) : null,
            }
          : {}),
        allow_conflicts: true,
      });
      setScoreModal(null);
      toast('Resultado guardado');
      await onRefresh();
    } finally {
      setSavingScore(false);
    }
  };

  const teamsMap = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const courtsMap = useMemo(() => new Map(courts.map((c) => [c.id, c])), [courts]);

  const stageFilterOptions = useMemo(() => {
    const opts = new Set<string>();
    for (const m of matches) {
      if (m.stage === 'group' && m.group_name) opts.add(`group:${m.group_name}`);
      else opts.add(`stage:${m.stage}`);
    }
    return Array.from(opts).sort();
  }, [matches]);

  const filteredMatches = useMemo(() => {
    return matches.filter((m) => {
      if (filterCourt !== 'all' && (m.court_id || 'none') !== filterCourt) return false;
      if (filterStatus !== 'all' && m.status !== filterStatus) return false;
      if (filterStage !== 'all') {
        if (filterStage.startsWith('group:')) {
          const g = filterStage.slice(6);
          if (m.group_name !== g) return false;
        } else if (filterStage.startsWith('stage:')) {
          const st = filterStage.slice(6);
          if (m.stage !== st) return false;
        }
      }
      return true;
    });
  }, [matches, filterCourt, filterStatus, filterStage]);

  // Calendar grouping: by local calendar day, sorted chronologically by time
  const calendarDays = useMemo(() => {
    const map = new Map<string, Match[]>();
    for (const m of filteredMatches) {
      const key = getLocalDateKey(m.scheduled_at);
      const arr = map.get(key) || [];
      arr.push(m);
      map.set(key, arr);
    }

    const keys = Array.from(map.keys()).sort((a, b) => {
      if (a === 'unscheduled') return 1;
      if (b === 'unscheduled') return -1;
      return a.localeCompare(b);
    });

    return keys.map((key) => {
      const items = [...(map.get(key) || [])].sort((a, b) => {
        if (a.scheduled_at && b.scheduled_at) {
          const cmp = a.scheduled_at.localeCompare(b.scheduled_at);
          if (cmp !== 0) return cmp;
        }
        return (a.court_id || '').localeCompare(b.court_id || '');
      });
      return { dateKey: key, matches: items };
    });
  }, [filteredMatches]);

  // List grouping: by round/stage
  const groupedMatches = useMemo(() => {
    const groups = new Map<string, Match[]>();
    for (const m of filteredMatches) {
      const label =
        m.stage === 'league'
          ? `Fecha ${m.round_number}`
          : m.stage === 'group'
          ? `${m.group_name || 'Grupos'} — Fecha ${m.round_number}`
          : STAGE_LABELS[m.stage];
      const arr = groups.get(label) || [];
      arr.push(m);
      groups.set(label, arr);
    }
    return Array.from(groups.entries());
  }, [filteredMatches]);

  const openNewMatch = () => {
    setConflicts([]);
    setFormError(null);
    setEditingMatch({
      home_team_id: teams[0]?.id || '',
      away_team_id: teams[1]?.id || '',
      court_id: courts.find((c) => c.is_active)?.id || '',
      scheduled_at: '',
      duration_minutes: tournament.match_duration_minutes,
      stage:
        tournament.format === 'groups_playoffs'
          ? 'group'
          : tournament.format === 'knockout'
          ? 'quarterfinal'
          : 'league',
      group_name: '',
      round_number: 1,
      home_score: '',
      away_score: '',
      status: 'scheduled',
      notes: '',
    });
  };

  const openEditMatch = (m: Match) => {
    setConflicts([]);
    setFormError(null);
    setEditingMatch({
      id: m.id,
      home_team_id: m.home_team_id || '',
      away_team_id: m.away_team_id || '',
      court_id: m.court_id || '',
      scheduled_at: toDatetimeLocalValue(m.scheduled_at),
      duration_minutes: m.duration_minutes,
      stage: m.stage,
      group_name: m.group_name || '',
      round_number: m.round_number,
      home_score: m.home_score !== null ? String(m.home_score) : '',
      away_score: m.away_score !== null ? String(m.away_score) : '',
      status: m.status,
      notes: m.notes || '',
    });
  };

  const saveMatch = async (allowConflicts = false) => {
    if (!editingMatch) return;
    setSaving(true);
    setFormError(null);
    setConflicts([]);

    const payload = {
      tournament_id: tournament.id,
      home_team_id: editingMatch.home_team_id || null,
      away_team_id: editingMatch.away_team_id || null,
      court_id: editingMatch.court_id || null,
      scheduled_at: fromDatetimeLocalValue(editingMatch.scheduled_at),
      duration_minutes: Number(editingMatch.duration_minutes) || 60,
      stage: editingMatch.stage,
      group_name: editingMatch.group_name.trim() || null,
      round_number: Number(editingMatch.round_number) || 1,
      home_score: editingMatch.home_score === '' ? null : Number(editingMatch.home_score),
      away_score: editingMatch.away_score === '' ? null : Number(editingMatch.away_score),
      status: editingMatch.status,
      notes: editingMatch.notes,
      allow_conflicts: allowConflicts,
    };

    try {
      if (editingMatch.id) {
        await api.updateMatch(editingMatch.id, payload);
      } else {
        await api.createMatch(payload);
      }
      setEditingMatch(null);
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.conflicts) {
        setConflicts(err.conflicts);
        setFormError(err.message);
      } else {
        setFormError(err instanceof Error ? err.message : 'Error al guardar el partido');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleQuickScoreSave = async (m: Match) => {
    const draft = quickScores[m.id];
    if (!draft) return;
    const hs = draft.home === '' ? null : Number(draft.home);
    const as = draft.away === '' ? null : Number(draft.away);
    if (hs === null || as === null || Number.isNaN(hs) || Number.isNaN(as)) return;

    // Un empate en llave necesita penales: se completa en el diálogo de resultado
    if (eventsEnabled && isKnockout(m) && hs === as) {
      setQuickScores((prev) => {
        const next = { ...prev };
        delete next[m.id];
        return next;
      });
      openScoreModal(m, hs, as);
      return;
    }

    await api.updateMatch(m.id, {
      home_score: hs,
      away_score: as,
      status: 'finished',
      ...(m.home_penalties != null ? { home_penalties: null, away_penalties: null } : {}),
      allow_conflicts: true,
    });
    setQuickScores((prev) => {
      const next = { ...prev };
      delete next[m.id];
      return next;
    });
    await onRefresh();
  };

  const handleDelete = async (id: string) => {
    if (!confirm('¿Eliminar este partido?')) return;
    await api.deleteMatch(id);
    await onRefresh();
  };

  const stageTag = (m: Match) => {
    if (m.stage === 'group') return `${m.group_name || 'Grupo'} · F${m.round_number}`;
    if (m.stage === 'league') return `Fecha ${m.round_number}`;
    return STAGE_LABELS[m.stage];
  };

  const handleDownloadCalendarImage = () => {
    downloadCalendarAsPng({
      tournament,
      matches: filteredMatches,
      teamsMap,
      courtsMap,
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-3xl font-display tracking-wider text-white">
              Calendario de Partidos y Cruces
            </h2>
            {matches.length > 0 && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
                <Database className="w-3.5 h-3.5" />
                {matches.length} guardados en BD
              </span>
            )}
          </div>
          <p className="text-sm text-slate-400">
            Visualiza todos los encuentros organizados por día y hora, edita canchas o carga marcadores al instante.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {matches.length > 0 && (
            <button
              onClick={toggleCalendarLock}
              title={
                calendarLocked
                  ? 'Calendario fijado (protegido contra regeneración accidental)'
                  : 'Fijar calendario para evitar regenerarlo por error'
              }
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-semibold border transition-colors cursor-pointer ${
                calendarLocked
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25'
                  : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
              }`}
            >
              {calendarLocked ? (
                <>
                  <Lock className="w-4 h-4" />
                  Calendario Fijado
                </>
              ) : (
                <>
                  <Unlock className="w-4 h-4 text-slate-400" />
                  Fijar Calendario
                </>
              )}
            </button>
          )}
          {filteredMatches.length > 0 && (
            <button
              onClick={handleDownloadCalendarImage}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-sm font-semibold border border-slate-700 transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4 text-emerald-400" />
              Descargar Imagen
            </button>
          )}
          {matches.length > 0 && (
            <button
              onClick={() => setPlanillas({})}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-sm font-semibold border border-slate-700 transition-colors cursor-pointer"
            >
              <FileText className="w-4 h-4 text-emerald-400" />
              Planillas
            </button>
          )}
          <button
            onClick={() => !calendarLocked && setShowGenerator(true)}
            disabled={calendarLocked}
            title={
              calendarLocked
                ? 'Desbloquea "Calendario Fijado" si deseas volver a generar cruces'
                : 'Generar cruces automáticamente'
            }
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed text-white text-sm font-semibold shadow-lg shadow-emerald-950/30 transition-colors cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            Generar Cruces
          </button>
          <button
            onClick={openNewMatch}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-sm font-medium border border-slate-700 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Nuevo Partido
          </button>
        </div>
      </div>

      {/* Filters & View Switcher */}
      <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3 bg-slate-900 border border-slate-800 rounded-2xl p-3 sm:p-3.5">
        {/* Calendar vs Groups vs List toggle */}
        <div className="inline-flex w-full sm:w-auto rounded-xl bg-slate-950 border border-slate-800 p-0.5">
          <button
            onClick={() => setViewMode('calendar')}
            className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              viewMode === 'calendar'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            Calendario
          </button>
          <button
            onClick={() => setViewMode('groups')}
            className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              viewMode === 'groups'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Por Grupos
          </button>
          <button
            onClick={() => setViewMode('list')}
            className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              viewMode === 'list'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            Lista
          </button>
        </div>

        <select
          value={filterStage}
          onChange={(e) => setFilterStage(e.target.value)}
          className="w-full sm:w-auto bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 sm:py-1.5 text-xs sm:text-sm text-slate-200"
        >
          <option value="all">Todas las fases / grupos</option>
          {stageFilterOptions.map((opt) => (
            <option key={opt} value={opt}>
              {opt.startsWith('group:')
                ? opt.slice(6)
                : STAGE_LABELS[opt.slice(6) as MatchStage] || opt}
            </option>
          ))}
        </select>

        <select
          value={filterCourt}
          onChange={(e) => setFilterCourt(e.target.value)}
          className="w-full sm:w-auto bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 sm:py-1.5 text-xs sm:text-sm text-slate-200"
        >
          <option value="all">Todas las canchas</option>
          <option value="none">Sin cancha asignada</option>
          {courts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="w-full sm:w-auto bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 sm:py-1.5 text-xs sm:text-sm text-slate-200"
        >
          <option value="all">Todos los estados</option>
          <option value="scheduled">Programados</option>
          <option value="in_progress">En juego</option>
          <option value="finished">Finalizados</option>
          <option value="postponed">Postergados</option>
        </select>

        <span className="text-xs text-slate-400 sm:ml-auto tabular-nums text-right">
          {filteredMatches.length} de {matches.length} partidos
        </span>
      </div>

      {/* Empty State */}
      {filteredMatches.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center space-y-3">
          <CalendarDays className="w-9 h-9 text-slate-600 mx-auto" />
          <p className="text-slate-300 font-medium">Aún no hay partidos para mostrar.</p>
          <p className="text-sm text-slate-500">
            Usa el botón "Generar Cruces" para armar automáticamente el calendario o agrega un partido manualmente.
          </p>
        </div>
      ) : viewMode === 'calendar' ? (
        /* ==================== CALENDAR VIEW (COLUMNS BY DAY) ==================== */
        <div
          className={`grid grid-cols-1 gap-5 ${
            calendarDays.length === 1
              ? 'max-w-2xl'
              : calendarDays.length === 2
              ? 'lg:grid-cols-2'
              : calendarDays.length === 3
              ? 'lg:grid-cols-3'
              : 'md:grid-cols-2 xl:grid-cols-4'
          }`}
        >
          {calendarDays.map(({ dateKey, matches: dayMatches }) => {
            const { weekday, dayMonth } = formatDayHeader(dateKey);
            const finishedInDay = dayMatches.filter((m) => m.status === 'finished').length;

            return (
              <div
                key={dateKey}
                className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden flex flex-col"
              >
                {/* Day Column Header */}
                <div className="px-4 py-3.5 border-b border-slate-800 bg-slate-950/70 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                      {weekday}
                    </div>
                    <div className="text-2xl font-display tracking-wider text-white leading-tight">
                      {dayMonth}
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-400 tabular-nums">
                      {dayMatches.length} {dayMatches.length === 1 ? 'partido' : 'partidos'}
                    </span>
                    {finishedInDay > 0 && (
                      <div className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
                        {finishedInDay} jugados
                      </div>
                    )}
                  </div>
                </div>

                {/* Day Matches Timeline */}
                <div className="p-3 space-y-2.5 flex-1">
                  {dayMatches.map((m) => {
                    const home = m.home_team_id ? teamsMap.get(m.home_team_id) : null;
                    const away = m.away_team_id ? teamsMap.get(m.away_team_id) : null;
                    const court = m.court_id ? courtsMap.get(m.court_id) : null;
                    const { time, isNight } = formatTimeOnly(m.scheduled_at);
                    const draft = quickScores[m.id];

                    return (
                      <div
                        key={m.id}
                        className={`rounded-xl border p-3 space-y-2.5 transition-colors ${
                          m.status === 'finished'
                            ? 'bg-slate-950/50 border-emerald-500/25'
                            : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        {/* Top Meta: Time + Court + Stage */}
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-md tabular-nums ${
                              isNight
                                ? 'bg-indigo-500/20 text-indigo-300'
                                : 'bg-amber-500/20 text-amber-300'
                            }`}
                          >
                            {isNight ? (
                              <Moon className="w-3 h-3" />
                            ) : (
                              <Sun className="w-3 h-3" />
                            )}
                            {time}
                          </span>

                          <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-800 text-slate-300 truncate">
                            {stageTag(m)}
                          </span>
                        </div>

                        {/* Teams & Score */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: home?.color || '#475569' }}
                              />
                              <span className="text-sm font-semibold text-slate-100 truncate">
                                {home ? home.name : 'Por definir'}
                              </span>
                            </div>
                            {draft ? (
                              <input
                                type="number"
                                min={0}
                                value={draft.home}
                                onChange={(e) =>
                                  setQuickScores((p) => ({
                                    ...p,
                                    [m.id]: { ...draft, home: e.target.value },
                                  }))
                                }
                                className="w-11 bg-slate-900 border border-emerald-500 rounded px-1 py-0.5 text-center text-xs font-bold text-white"
                              />
                            ) : (
                              <span className="font-mono font-bold text-sm text-white tabular-nums">
                                {m.home_score ?? '-'}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: away?.color || '#475569' }}
                              />
                              <span className="text-sm font-semibold text-slate-100 truncate">
                                {away ? away.name : 'Por definir'}
                              </span>
                            </div>
                            {draft ? (
                              <input
                                type="number"
                                min={0}
                                value={draft.away}
                                onChange={(e) =>
                                  setQuickScores((p) => ({
                                    ...p,
                                    [m.id]: { ...draft, away: e.target.value },
                                  }))
                                }
                                className="w-11 bg-slate-900 border border-emerald-500 rounded px-1 py-0.5 text-center text-xs font-bold text-white"
                              />
                            ) : (
                              <span className="font-mono font-bold text-sm text-white tabular-nums">
                                {m.away_score ?? '-'}
                              </span>
                            )}
                          </div>
                        </div>

                        {formatPenalties(m) && (
                          <p className="text-[11px] font-semibold text-amber-300 text-right">
                            {formatPenalties(m)}
                          </p>
                        )}

                        {/* Bottom Footer: Court + Quick Score / Edit / Delete */}
                        <div className="pt-2 border-t border-slate-800/70 flex items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-400 flex items-center gap-1 truncate">
                            <MapPin className="w-3 h-3 text-slate-500 shrink-0" />
                            <span className="truncate">{court ? court.name : 'Sin cancha'}</span>
                          </span>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              onClick={() => openScoreModal(m)}
                              title="Registrar o editar resultado del partido"
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                                m.status === 'finished'
                                  ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/25'
                                  : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                              }`}
                            >
                              <Trophy className="w-3 h-3" />
                              {m.status === 'finished' ? 'Editar marcador' : 'Resultado'}
                            </button>
                            <button
                              onClick={() => setPlanillas({ matchId: m.id })}
                              title="Planillas de este partido"
                              aria-label="Planillas de este partido"
                              className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => openEditMatch(m)}
                              title="Editar horario, cancha o equipos"
                              className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDelete(m.id)}
                              title="Eliminar partido"
                              className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : viewMode === 'groups' ? (
        /* ==================== MATCHES BY GROUP VIEW ==================== */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {Array.from(
            filteredMatches.reduce((acc, m) => {
              const key =
                m.stage === 'group' && m.group_name
                  ? m.group_name
                  : STAGE_LABELS[m.stage] || 'Otros';
              const list = acc.get(key) || [];
              list.push(m);
              acc.set(key, list);
              return acc;
            }, new Map<string, Match[]>())
          )
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([groupLabel, groupItems]) => {
              const doneCount = groupItems.filter((m) => m.status === 'finished').length;
              return (
                <div
                  key={groupLabel}
                  className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden flex flex-col"
                >
                  <div className="bg-emerald-600 px-4 py-3 flex items-center justify-between text-white">
                    <h3 className="font-display text-xl tracking-wider uppercase flex items-center gap-2">
                      <Layers className="w-4 h-4" />
                      {groupLabel}
                    </h3>
                    <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-black/20 tabular-nums">
                      {doneCount} / {groupItems.length} jugados
                    </span>
                  </div>

                  <div className="p-3.5 space-y-2">
                    {groupItems.map((m) => {
                      const home = m.home_team_id ? teamsMap.get(m.home_team_id) : null;
                      const away = m.away_team_id ? teamsMap.get(m.away_team_id) : null;
                      const court = m.court_id ? courtsMap.get(m.court_id) : null;
                      const isFinished = m.status === 'finished';
                      const hs = m.home_score ?? 0;
                      const as = m.away_score ?? 0;
                      const { time } = formatTimeOnly(m.scheduled_at);
                      const { dayMonth } = formatDayHeader(getLocalDateKey(m.scheduled_at));

                      return (
                        <div
                          key={m.id}
                          className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 ${
                            isFinished
                              ? 'bg-slate-950/75 border-emerald-500/25'
                              : 'bg-slate-950/50 border-slate-800'
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold flex-wrap">
                              {isFinished && (
                                <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              )}
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: home?.color || '#475569' }}
                              />
                              <span
                                className={`truncate ${
                                  isFinished && hs > as
                                    ? 'text-emerald-400 font-bold'
                                    : 'text-slate-100'
                                }`}
                              >
                                {home?.name || 'Por definir'}
                              </span>
                              <span className="text-[10px] font-bold text-slate-500">VS</span>
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: away?.color || '#475569' }}
                              />
                              <span
                                className={`truncate ${
                                  isFinished && as > hs
                                    ? 'text-emerald-400 font-bold'
                                    : 'text-slate-100'
                                }`}
                              >
                                {away?.name || 'Por definir'}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 text-[11px] text-slate-400">
                              <span className="tabular-nums">
                                {dayMonth} · {time}
                              </span>
                              {court && (
                                <span className="inline-flex items-center gap-0.5">
                                  <MapPin className="w-3 h-3 text-slate-500" />
                                  {court.name}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {isFinished ? (
                              <span className="px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 font-mono text-xs font-extrabold tabular-nums">
                                {hs} - {as}
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openScoreModal(m)}
                                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-emerald-600 text-slate-200 hover:text-white text-[11px] font-bold cursor-pointer"
                              >
                                Marcador
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditMatch(m)}
                              title="Editar partido"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
        </div>
      ) : (
        /* ==================== CLASSIC LIST VIEW (BY ROUND/STAGE) ==================== */
        <div className="space-y-6">
          {groupedMatches.map(([groupLabel, groupItems]) => (
            <div key={groupLabel} className="space-y-3">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-emerald-400 px-1">
                {groupLabel}
              </h3>
              <div className="grid grid-cols-1 gap-3">
                {groupItems.map((m) => {
                  const home = m.home_team_id ? teamsMap.get(m.home_team_id) : null;
                  const away = m.away_team_id ? teamsMap.get(m.away_team_id) : null;
                  const court = m.court_id ? courtsMap.get(m.court_id) : null;
                  const draft = quickScores[m.id];

                  return (
                    <div
                      key={m.id}
                      className="bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors"
                    >
                      <div className="flex flex-wrap items-center gap-3 lg:w-64 shrink-0">
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                            m.status === 'finished'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : m.status === 'in_progress'
                              ? 'bg-amber-500/20 text-amber-300'
                              : m.status === 'postponed'
                              ? 'bg-rose-500/15 text-rose-400'
                              : 'bg-sky-500/15 text-sky-400'
                          }`}
                        >
                          {STATUS_LABELS[m.status]}
                        </span>
                        <div className="text-xs text-slate-300 flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-slate-500" />
                          {formatDateTime(m.scheduled_at)}
                        </div>
                        <div className="text-xs text-slate-400 flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-slate-500" />
                          {court ? court.name : 'Sin cancha'}
                        </div>
                      </div>

                      <div className="flex-1 flex items-center justify-center gap-3">
                        <div className="flex-1 flex items-center justify-end gap-2 text-right">
                          <span className="font-medium text-slate-100 text-sm sm:text-base">
                            {home ? home.name : 'Por definir'}
                          </span>
                          {home && (
                            <span
                              className="w-3 h-3 rounded-full shrink-0"
                              style={{ backgroundColor: home.color }}
                            />
                          )}
                        </div>

                        {draft ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={0}
                              value={draft.home}
                              onChange={(e) =>
                                setQuickScores((p) => ({
                                  ...p,
                                  [m.id]: { ...draft, home: e.target.value },
                                }))
                              }
                              className="w-12 bg-slate-950 border border-emerald-500 rounded px-1.5 py-1 text-center text-sm font-bold text-white"
                            />
                            <span className="text-slate-500">-</span>
                            <input
                              type="number"
                              min={0}
                              value={draft.away}
                              onChange={(e) =>
                                setQuickScores((p) => ({
                                  ...p,
                                  [m.id]: { ...draft, away: e.target.value },
                                }))
                              }
                              className="w-12 bg-slate-950 border border-emerald-500 rounded px-1.5 py-1 text-center text-sm font-bold text-white"
                            />
                            <button
                              onClick={() => handleQuickScoreSave(m)}
                              title="Guardar marcador y finalizar"
                              className="p-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() =>
                              setQuickScores((p) => ({
                                ...p,
                                [m.id]: {
                                  home: m.home_score !== null ? String(m.home_score) : '0',
                                  away: m.away_score !== null ? String(m.away_score) : '0',
                                },
                              }))
                            }
                            title="Haz clic para cargar marcador rápido"
                            className="px-3.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 hover:border-emerald-500/60 font-mono font-bold text-base text-white min-w-[78px] text-center transition-colors cursor-pointer"
                          >
                            {m.home_score !== null && m.away_score !== null
                              ? `${m.home_score} - ${m.away_score}`
                              : 'vs'}
                            {formatPenalties(m) && (
                              <span className="block font-sans text-[10px] font-semibold text-amber-300">
                                {formatPenalties(m)}
                              </span>
                            )}
                          </button>
                        )}

                        <div className="flex-1 flex items-center gap-2 text-left">
                          {away && (
                            <span
                              className="w-3 h-3 rounded-full shrink-0"
                              style={{ backgroundColor: away.color }}
                            />
                          )}
                          <span className="font-medium text-slate-100 text-sm sm:text-base">
                            {away ? away.name : 'Por definir'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 lg:w-52 shrink-0">
                        <button
                          onClick={() => openScoreModal(m)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                            m.status === 'finished'
                              ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/25'
                              : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                          }`}
                        >
                          <Trophy className="w-3.5 h-3.5" />
                          Resultado
                        </button>
                        <button
                          onClick={() => setPlanillas({ matchId: m.id })}
                          title="Planillas de este partido"
                          aria-label="Planillas de este partido"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                        >
                          <FileText className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => openEditMatch(m)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Editar
                        </button>
                        <button
                          onClick={() => handleDelete(m.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                          title="Eliminar partido"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Dedicated Score / Result Modal */}
      {scoreModal && (() => {
        const homeTeam = scoreModal.match.home_team_id
          ? teamsMap.get(scoreModal.match.home_team_id)
          : null;
        const awayTeam = scoreModal.match.away_team_id
          ? teamsMap.get(scoreModal.match.away_team_id)
          : null;
        const courtObj = scoreModal.match.court_id
          ? courtsMap.get(scoreModal.match.court_id)
          : null;

        return (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Registrar resultado"
              className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md max-h-[90dvh] overflow-y-auto shadow-2xl">
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
                <div>
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">
                    <Trophy className="w-5 h-5 text-emerald-400" />
                    Registrar Resultado
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {formatDateTime(scoreModal.match.scheduled_at)} ·{' '}
                    {courtObj ? courtObj.name : 'Sin cancha'}
                  </p>
                </div>
                <button
                  onClick={() => setScoreModal(null)}
                  aria-label="Cerrar"
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveScoreModal} className="p-5 space-y-5">
                {/* Scoreboard Controls */}
                <div className="grid grid-cols-2 gap-3">
                  {/* Home */}
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 flex flex-col items-center gap-3 text-center">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center font-extrabold text-xs text-white shadow"
                      style={{ backgroundColor: homeTeam?.color || '#475569' }}
                    >
                      {homeTeam?.short_name || homeTeam?.name.slice(0, 3).toUpperCase() || 'LOC'}
                    </div>
                    <div className="text-xs font-bold text-slate-200 line-clamp-2 min-h-[2rem]">
                      {homeTeam?.name || 'Local'}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setScoreModal((prev) =>
                            prev
                              ? { ...prev, home_score: Math.max(0, prev.home_score - 1) }
                              : null
                          )
                        }
                        className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 text-white flex items-center justify-center cursor-pointer"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        type="number"
                        min={0}
                        value={scoreModal.home_score}
                        onChange={(e) =>
                          setScoreModal((prev) =>
                            prev ? { ...prev, home_score: Math.max(0, Number(e.target.value)) } : null
                          )
                        }
                        className="w-14 text-center text-2xl font-display font-bold bg-slate-900 border border-slate-700 rounded-lg py-1 text-white tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setScoreModal((prev) =>
                            prev ? { ...prev, home_score: prev.home_score + 1 } : null
                          )
                        }
                        className="w-9 h-9 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Away */}
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 flex flex-col items-center gap-3 text-center">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center font-extrabold text-xs text-white shadow"
                      style={{ backgroundColor: awayTeam?.color || '#475569' }}
                    >
                      {awayTeam?.short_name || awayTeam?.name.slice(0, 3).toUpperCase() || 'VIS'}
                    </div>
                    <div className="text-xs font-bold text-slate-200 line-clamp-2 min-h-[2rem]">
                      {awayTeam?.name || 'Visitante'}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setScoreModal((prev) =>
                            prev
                              ? { ...prev, away_score: Math.max(0, prev.away_score - 1) }
                              : null
                          )
                        }
                        className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 text-white flex items-center justify-center cursor-pointer"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        type="number"
                        min={0}
                        value={scoreModal.away_score}
                        onChange={(e) =>
                          setScoreModal((prev) =>
                            prev ? { ...prev, away_score: Math.max(0, Number(e.target.value)) } : null
                          )
                        }
                        className="w-14 text-center text-2xl font-display font-bold bg-slate-900 border border-slate-700 rounded-lg py-1 text-white tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setScoreModal((prev) =>
                            prev ? { ...prev, away_score: prev.away_score + 1 } : null
                          )
                        }
                        className="w-9 h-9 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Match Status */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setScoreModal((prev) => (prev ? { ...prev, status: 'finished' } : null))
                    }
                    className={`py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                      scoreModal.status === 'finished'
                        ? 'bg-emerald-600 border-emerald-500 text-white'
                        : 'bg-slate-950 border-slate-700 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    Finalizado (suma puntos)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setScoreModal((prev) => (prev ? { ...prev, status: 'in_progress' } : null))
                    }
                    className={`py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                      scoreModal.status === 'in_progress'
                        ? 'bg-amber-600 border-amber-500 text-white'
                        : 'bg-slate-950 border-slate-700 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    En juego (marcador parcial)
                  </button>
                </div>

                {scoreIsTiedKnockout && (
                  <PenaltiesInput
                    value={scoreModal.penalties}
                    onChange={(penalties) =>
                      setScoreModal((prev) => (prev ? { ...prev, penalties } : null))
                    }
                    homeName={homeTeam?.name || 'local'}
                    awayName={awayTeam?.name || 'visitante'}
                  />
                )}

                {eventsEnabled && (
                  <MatchEvents
                    match={{
                      ...scoreModal.match,
                      home_score: scoreModal.home_score,
                      away_score: scoreModal.away_score,
                    }}
                    home={homeTeam}
                    away={awayTeam}
                    events={events}
                    players={players}
                    onChanged={onRefresh}
                  />
                )}

                {/* Notes */}
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Notas (opcional)
                  </label>
                  <input
                    type="text"
                    value={scoreModal.notes}
                    onChange={(e) =>
                      setScoreModal((prev) => (prev ? { ...prev, notes: e.target.value } : null))
                    }
                    placeholder="Ej: Partido suspendido 10 min por lluvia"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                  />
                </div>

                <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setScoreModal(null)}
                    className="px-4 py-2 rounded-lg text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={savingScore}
                    className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-bold cursor-pointer"
                  >
                    {savingScore ? 'Guardando...' : 'Guardar Resultado'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {planillas && (
        <PlanillasModal
          tournament={tournament}
          teams={teams}
          matches={matches}
          courts={courts}
          players={players}
          initialMatchId={planillas.matchId}
          onClose={() => setPlanillas(null)}
        />
      )}

      {/* Fixture Generator Modal */}
      {showGenerator && (
        <FixtureGeneratorModal
          tournament={tournament}
          matches={matches}
          onClose={() => setShowGenerator(false)}
          onGenerated={onRefresh}
        />
      )}

      {/* Create / Edit Match Modal */}
      {editingMatch && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-xl max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
              <h3 className="text-lg font-semibold text-white">
                {editingMatch.id ? 'Editar Partido (Cancha, Horario, Cruce)' : 'Nuevo Partido'}
              </h3>
              <button
                onClick={() => setEditingMatch(null)}
                aria-label="Cerrar"
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {formError && (
                <div className="bg-rose-500/10 border border-rose-500/30 rounded-lg p-3.5 space-y-2">
                  <div className="flex items-center gap-2 text-rose-300 text-sm font-medium">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {formError}
                  </div>
                  {conflicts.length > 0 && (
                    <ul className="list-disc list-inside text-xs text-rose-200 space-y-1">
                      {conflicts.map((c, idx) => (
                        <li key={idx}>{c.message}</li>
                      ))}
                    </ul>
                  )}
                  {conflicts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => saveMatch(true)}
                      className="text-xs px-3 py-1.5 rounded bg-amber-600 hover:bg-amber-500 text-white font-medium cursor-pointer"
                    >
                      Ignorar conflicto y guardar de todas formas
                    </button>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Equipo Local
                  </label>
                  <select
                    value={editingMatch.home_team_id}
                    onChange={(e) =>
                      setEditingMatch({ ...editingMatch, home_team_id: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                  >
                    <option value="">-- Por definir --</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} {t.group_name ? `(${t.group_name})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Equipo Visitante
                  </label>
                  <select
                    value={editingMatch.away_team_id}
                    onChange={(e) =>
                      setEditingMatch({ ...editingMatch, away_team_id: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                  >
                    <option value="">-- Por definir --</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} {t.group_name ? `(${t.group_name})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Cancha
                  </label>
                  <select
                    value={editingMatch.court_id}
                    onChange={(e) =>
                      setEditingMatch({ ...editingMatch, court_id: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                  >
                    <option value="">-- Sin cancha asignada --</option>
                    {courts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {!c.is_active ? '(Inactiva)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Fecha y Hora
                  </label>
                  <input
                    type="datetime-local"
                    value={editingMatch.scheduled_at}
                    onChange={(e) =>
                      setEditingMatch({ ...editingMatch, scheduled_at: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Fase</label>
                  <select
                    value={editingMatch.stage}
                    onChange={(e) =>
                      setEditingMatch({ ...editingMatch, stage: e.target.value as MatchStage })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-sm text-white"
                  >
                    {Object.entries(STAGE_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Fecha / Ronda</label>
                  <input
                    type="number"
                    min={1}
                    value={editingMatch.round_number}
                    onChange={(e) =>
                      setEditingMatch({ ...editingMatch, round_number: Number(e.target.value) })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Duración (min)</label>
                  <input
                    type="number"
                    min={15}
                    max={240}
                    value={editingMatch.duration_minutes}
                    onChange={(e) =>
                      setEditingMatch({ ...editingMatch, duration_minutes: Number(e.target.value) })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Goles Local
                  </label>
                  <input
                    type="number"
                    min={0}
                    placeholder="-"
                    value={editingMatch.home_score}
                    onChange={(e) =>
                      setEditingMatch({ ...editingMatch, home_score: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Goles Visitante
                  </label>
                  <input
                    type="number"
                    min={0}
                    placeholder="-"
                    value={editingMatch.away_score}
                    onChange={(e) =>
                      setEditingMatch({ ...editingMatch, away_score: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Estado</label>
                  <select
                    value={editingMatch.status}
                    onChange={(e) =>
                      setEditingMatch({ ...editingMatch, status: e.target.value as MatchStatus })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-sm text-white"
                  >
                    {Object.entries(STATUS_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Notas / Árbitro / Observaciones
                </label>
                <input
                  type="text"
                  value={editingMatch.notes}
                  onChange={(e) => setEditingMatch({ ...editingMatch, notes: e.target.value })}
                  placeholder="Ej: Árbitro asignado, partido destacado..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingMatch(null)}
                  className="px-4 py-2 rounded-lg text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveMatch(false)}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
                >
                  {saving ? 'Guardando...' : 'Guardar Cambios'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
