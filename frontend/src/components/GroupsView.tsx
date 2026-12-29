import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  Layers,
  MapPin,
  RotateCcw,
  Shuffle,
  Swords,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { Court, Match, Team, Tournament } from '../types';
import { formatHour12h } from '../utils/formatters';

interface GroupsViewProps {
  tournament: Tournament;
  teams: Team[];
  matches: Match[];
  courts: Court[];
  onRefresh: () => Promise<void>;
}

function formatShortDayTime(iso: string | null): string {
  if (!iso) return 'Por programar';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Por programar';
  const w = d.toLocaleDateString('es-ES', { weekday: 'short' });
  const day = d.getDate();
  const mon = d.toLocaleDateString('es-ES', { month: 'short' });
  const time = formatHour12h(d.getHours(), d.getMinutes());
  return `${w.charAt(0).toUpperCase() + w.slice(1)} ${day} ${mon} · ${time}`;
}

export const GroupsView: React.FC<GroupsViewProps> = ({
  tournament,
  teams,
  matches,
  courts,
  onRefresh,
}) => {
  const [activeTab, setActiveTab] = useState<'teams' | 'matches'>('teams');
  const [selectedGroupFilter, setSelectedGroupFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'finished'>('all');
  const [busyTeamId, setBusyTeamId] = useState<string | null>(null);
  const [sorting, setSorting] = useState(false);

  const numGroups = Math.max(2, tournament.num_groups || 2);
  const maxPerGroup = Math.max(2, tournament.teams_per_group || 4);

  const groupNames = useMemo(() => {
    const letters = 'ABCDEFGHIJKLMNOP';
    return Array.from({ length: numGroups }, (_, i) => `Grupo ${letters[i]}`);
  }, [numGroups]);

  const teamsMap = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const courtsMap = useMemo(() => new Map(courts.map((c) => [c.id, c])), [courts]);

  const unassignedTeams = useMemo(
    () => teams.filter((t) => !t.group_name || !groupNames.includes(t.group_name)),
    [teams, groupNames]
  );

  const teamsByGroup = useMemo(() => {
    const map = new Map<string, Team[]>();
    for (const g of groupNames) map.set(g, []);
    for (const t of teams) {
      if (t.group_name && map.has(t.group_name)) {
        map.get(t.group_name)!.push(t);
      }
    }
    return map;
  }, [teams, groupNames]);

  const matchesByGroup = useMemo(() => {
    const map = new Map<string, Match[]>();
    for (const g of groupNames) map.set(g, []);
    for (const m of matches) {
      if (m.stage !== 'group') continue;
      const gKey =
        m.group_name ||
        (m.home_team_id ? teamsMap.get(m.home_team_id)?.group_name : null) ||
        null;
      if (gKey && map.has(gKey)) {
        map.get(gKey)!.push(m);
      }
    }
    for (const [, list] of map) {
      list.sort((a, b) => {
        // Finished first or chronological
        const tA = a.scheduled_at || '9999';
        const tB = b.scheduled_at || '9999';
        return tA.localeCompare(tB);
      });
    }
    return map;
  }, [matches, groupNames, teamsMap]);

  const totalGroupMatches = useMemo(
    () => Array.from(matchesByGroup.values()).reduce((sum, list) => sum + list.length, 0),
    [matchesByGroup]
  );

  const handleAssignTeam = async (teamId: string, groupName: string | null) => {
    setBusyTeamId(teamId);
    try {
      await api.updateTeam(teamId, { group_name: groupName });
      await onRefresh();
    } finally {
      setBusyTeamId(null);
    }
  };

  const handleAutoSort = async () => {
    setSorting(true);
    try {
      await api.autoAssignGroups(tournament.id, true);
      await onRefresh();
    } finally {
      setSorting(false);
    }
  };

  const handleClearAll = async () => {
    if (!confirm('¿Quitar todos los equipos de sus grupos para reasignarlos?')) return;
    setSorting(true);
    try {
      await Promise.all(
        teams
          .filter((t) => t.group_name)
          .map((t) => api.updateTeam(t.id, { group_name: null }))
      );
      await onRefresh();
    } finally {
      setSorting(false);
    }
  };

  const renderGroupCard = (gName: string) => {
    const gTeams = teamsByGroup.get(gName) || [];
    const gMatches = matchesByGroup.get(gName) || [];
    const gFinished = gMatches.filter((m) => m.status === 'finished').length;
    const totalSlots = Math.max(maxPerGroup, gTeams.length);
    const slots = Array.from({ length: totalSlots }, (_, idx) => gTeams[idx] || null);

    return (
      <div
        key={gName}
        className="rounded-3xl border-2 overflow-hidden flex flex-col shadow-xl"
        style={{
          borderColor: 'rgba(255, 255, 255, 0.85)',
          backgroundColor: 'rgba(42, 26, 70, 0.55)',
        }}
      >
        {/* Card Header */}
        <div className="px-5 py-3.5 text-center relative">
          <h3
            className="text-base font-extrabold uppercase tracking-widest"
            style={{ color: '#ffffff' }}
          >
            {gName}
          </h3>
          <span
            className="text-[10px] font-semibold uppercase tracking-wider"
            style={{ color: 'rgba(233, 213, 255, 0.75)' }}
          >
            {gTeams.length} / {maxPerGroup} equipos
          </span>
        </div>

        {/* Numbered Rows */}
        <div className="flex-1 flex flex-col pb-2">
          {slots.map((team, idx) => {
            const isEven = idx % 2 === 0;
            return (
              <div
                key={team ? team.id : `${gName}-empty-${idx}`}
                className="group px-4 py-2.5 flex items-center justify-between gap-2 transition-colors"
                style={{
                  backgroundColor: isEven
                    ? 'rgba(255, 255, 255, 0.10)'
                    : 'rgba(255, 255, 255, 0.03)',
                }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="text-sm font-extrabold w-4 text-center shrink-0"
                    style={{ color: '#e9d5ff' }}
                  >
                    {idx + 1}
                  </span>
                  {team ? (
                    <span
                      className="text-sm font-bold uppercase tracking-wide truncate"
                      style={{ color: '#ffffff' }}
                      title={team.name}
                    >
                      {team.name}
                    </span>
                  ) : (
                    <span
                      className="text-xs font-medium uppercase tracking-wider italic"
                      style={{ color: 'rgba(233, 213, 255, 0.4)' }}
                    >
                      Por definir
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {team && (
                    <button
                      type="button"
                      disabled={busyTeamId === team.id}
                      onClick={() => handleAssignTeam(team.id, null)}
                      title="Quitar de este grupo"
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded-full transition-opacity cursor-pointer"
                      style={{ backgroundColor: 'rgba(0,0,0,0.35)', color: '#fda4af' }}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {/* Circular white-ringed team shield */}
                  <div
                    className="w-8 h-8 rounded-full flex items-center justify-center font-extrabold text-[10px] tracking-tight shrink-0 shadow-md border-2"
                    style={{
                      backgroundColor: team ? team.color : 'rgba(255, 255, 255, 0.08)',
                      borderColor: team ? '#ffffff' : 'rgba(255, 255, 255, 0.25)',
                      color: '#ffffff',
                    }}
                  >
                    {team ? team.short_name || team.name.slice(0, 3).toUpperCase() : '?'}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer button to inspect this group's matches */}
        {gMatches.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setSelectedGroupFilter(gName);
              setActiveTab('matches');
            }}
            className="mx-3 mb-3 py-1.5 px-3 rounded-xl text-[11px] font-bold flex items-center justify-between transition-colors cursor-pointer"
            style={{
              backgroundColor: 'rgba(255, 255, 255, 0.12)',
              color: '#f5f3ff',
            }}
          >
            <span className="inline-flex items-center gap-1.5">
              <Swords className="w-3.5 h-3.5 text-amber-300" />
              Ver enfrentamientos
            </span>
            <span className="tabular-nums opacity-85">
              {gFinished}/{gMatches.length} jugados
            </span>
          </button>
        )}
      </div>
    );
  };

  const visibleMatchGroups = useMemo(() => {
    return groupNames.filter(
      (g) => selectedGroupFilter === 'all' || selectedGroupFilter === g
    );
  }, [groupNames, selectedGroupFilter]);

  const firstGroup = groupNames[0];
  const secondGroup = groupNames[1];
  const extraGroups = groupNames.slice(2);

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-display tracking-wider text-white">
            Grupos y Enfrentamientos
          </h2>
          <p className="text-sm text-slate-400">
            {numGroups} grupos · hasta {maxPerGroup} equipos por grupo · clasifican los{' '}
            {tournament.qualifiers_per_group || 2} primeros de cada grupo a eliminación directa.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Sub-tabs: Equipos vs Enfrentamientos */}
          <div className="inline-flex rounded-xl bg-slate-900 border border-slate-800 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('teams')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                activeTab === 'teams'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Equipos por Grupo
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedGroupFilter('all');
                setActiveTab('matches');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                activeTab === 'matches'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Swords className="w-3.5 h-3.5" />
              Enfrentamientos ({totalGroupMatches})
            </button>
          </div>

          {activeTab === 'teams' && teams.some((t) => t.group_name) && (
            <button
              onClick={handleClearAll}
              disabled={sorting}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs sm:text-sm font-medium cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Limpiar
            </button>
          )}
          {activeTab === 'teams' && teams.length >= 2 && (
            <button
              onClick={handleAutoSort}
              disabled={sorting}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs sm:text-sm font-medium cursor-pointer"
            >
              <Shuffle className="w-4 h-4" />
              {sorting ? 'Sorteando...' : 'Sortear'}
            </button>
          )}
        </div>
      </div>

      {teams.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center space-y-2">
          <Users className="w-8 h-8 text-slate-600 mx-auto" />
          <p className="text-slate-300 font-medium">Aún no hay equipos inscritos.</p>
          <p className="text-sm text-slate-500">
            Ve primero a la pestaña <strong>Equipos</strong> para crear los equipos del torneo y
            luego vuelve aquí para asignarlos a sus grupos.
          </p>
        </div>
      ) : activeTab === 'matches' ? (
        /* ==================== ENFRENTAMIENTOS POR GRUPO ==================== */
        <div className="space-y-4">
          {/* Group & Status Filter Bar */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setSelectedGroupFilter('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer ${
                  selectedGroupFilter === 'all'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-950 text-slate-300 border border-slate-800 hover:bg-slate-800'
                }`}
              >
                Todos los grupos
              </button>
              {groupNames.map((gName) => (
                <button
                  key={gName}
                  type="button"
                  onClick={() => setSelectedGroupFilter(gName)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer ${
                    selectedGroupFilter === gName
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-950 text-slate-300 border border-slate-800 hover:bg-slate-800'
                  }`}
                >
                  {gName}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              {(
                [
                  ['all', 'Todos'],
                  ['pending', 'Pendientes'],
                  ['finished', 'Jugados'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    statusFilter === key
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Group Match Cards Grid */}
          <div
            className={`grid grid-cols-1 gap-5 ${
              visibleMatchGroups.length >= 2 ? 'lg:grid-cols-2' : 'max-w-3xl'
            }`}
          >
            {visibleMatchGroups.map((gName) => {
              const gTeams = teamsByGroup.get(gName) || [];
              const allGroupMatches = matchesByGroup.get(gName) || [];
              const finishedCount = allGroupMatches.filter((m) => m.status === 'finished').length;
              const filtered = allGroupMatches.filter((m) => {
                if (statusFilter === 'finished') return m.status === 'finished';
                if (statusFilter === 'pending') return m.status !== 'finished';
                return true;
              });

              return (
                <div
                  key={gName}
                  className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden flex flex-col"
                >
                  {/* Group Card Header */}
                  <div className="bg-emerald-600 px-4 py-3 flex items-center justify-between gap-2 text-white">
                    <div className="flex items-center gap-2">
                      <Layers className="w-4 h-4 shrink-0" />
                      <h3 className="font-display text-xl tracking-wider uppercase">{gName}</h3>
                    </div>
                    <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-black/20 tabular-nums">
                      {finishedCount} / {allGroupMatches.length} jugados
                    </span>
                  </div>

                  {/* Team Legend Strip */}
                  {gTeams.length > 0 && (
                    <div className="px-4 py-2.5 bg-slate-950/60 border-b border-slate-800 flex flex-wrap gap-1.5">
                      {gTeams.map((t, i) => (
                        <span
                          key={t.id}
                          className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2 py-0.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-200"
                        >
                          <span className="text-emerald-400 font-bold">{i + 1}.</span>
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: t.color }}
                          />
                          <span className="truncate max-w-[130px]">{t.name}</span>
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Match List */}
                  <div className="p-3.5 space-y-2 flex-1">
                    {filtered.length === 0 ? (
                      <div className="text-center py-6 text-xs text-slate-400">
                        {allGroupMatches.length === 0
                          ? 'Aún no hay partidos generados para este grupo.'
                          : 'No hay partidos con este filtro.'}
                      </div>
                    ) : (
                      filtered.map((m) => {
                        const home = m.home_team_id ? teamsMap.get(m.home_team_id) : null;
                        const away = m.away_team_id ? teamsMap.get(m.away_team_id) : null;
                        const court = m.court_id ? courtsMap.get(m.court_id) : null;
                        const isFinished = m.status === 'finished';
                        const isLive = m.status === 'in_progress';
                        const hs = m.home_score ?? 0;
                        const as = m.away_score ?? 0;

                        return (
                          <div
                            key={m.id}
                            className={`rounded-xl border px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                              isFinished
                                ? 'bg-slate-950/70 border-emerald-500/25'
                                : isLive
                                  ? 'bg-slate-950 border-amber-500/50'
                                  : 'bg-slate-950/50 border-slate-800'
                            }`}
                          >
                            {/* Status + Teams */}
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              {isFinished ? (
                                <CheckCircle2
                                  className="w-4 h-4 text-emerald-400 shrink-0"
                                  aria-label="Jugado"
                                />
                              ) : isLive ? (
                                <span
                                  className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse shrink-0"
                                  aria-label="En juego"
                                />
                              ) : (
                                <Clock
                                  className="w-4 h-4 text-slate-500 shrink-0"
                                  aria-label="Pendiente"
                                />
                              )}

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-xs sm:text-sm font-semibold">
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

                                <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px] text-slate-400">
                                  <span className="inline-flex items-center gap-1 tabular-nums">
                                    <CalendarDays className="w-3 h-3 text-slate-500" />
                                    {formatShortDayTime(m.scheduled_at)}
                                  </span>
                                  {court && (
                                    <span className="inline-flex items-center gap-1">
                                      <MapPin className="w-3 h-3 text-slate-500" />
                                      {court.name}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Score or Pending Pill */}
                            <div className="flex items-center justify-end shrink-0">
                              {isFinished || isLive ? (
                                <span
                                  className={`px-2.5 py-1 rounded-lg font-mono text-xs font-extrabold tabular-nums ${
                                    isFinished
                                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                                      : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                  }`}
                                >
                                  {hs} - {as}
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-lg bg-slate-800 text-slate-300 text-[11px] font-semibold">
                                  Pendiente
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* ==================== EQUIPOS POR GRUPO (POSTER) ==================== */
        <>
          {/* Unassigned Teams Pool */}
          {unassignedTeams.length > 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-amber-400 flex items-center gap-2">
                <Layers className="w-4 h-4" />
                Equipos sin grupo asignado ({unassignedTeams.length}) — haz clic en la letra del
                grupo
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {unassignedTeams.map((team) => (
                  <div
                    key={team.id}
                    className="bg-slate-950 border border-slate-800 rounded-lg p-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/40"
                        style={{ backgroundColor: team.color }}
                      />
                      <span className="font-medium text-sm text-slate-100 truncate">
                        {team.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {groupNames.map((gName) => {
                        const count = teamsByGroup.get(gName)?.length || 0;
                        const isFull = count >= maxPerGroup;
                        return (
                          <button
                            key={gName}
                            disabled={busyTeamId === team.id}
                            onClick={() => handleAssignTeam(team.id, gName)}
                            title={`Enviar a ${gName} (${count}/${maxPerGroup})`}
                            className={`px-2.5 py-1 rounded text-xs font-bold transition-colors cursor-pointer ${
                              isFull
                                ? 'bg-slate-800 text-slate-500 hover:bg-slate-700'
                                : 'bg-emerald-600/20 text-emerald-300 hover:bg-emerald-600 hover:text-white border border-emerald-500/30'
                            }`}
                          >
                            {gName.replace('Grupo ', '')}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Championship Groups Poster Board */}
          <div
            className="rounded-2xl sm:rounded-3xl p-4 sm:p-8 lg:p-10 shadow-2xl border border-purple-900/50 relative overflow-hidden"
            style={{
              background:
                'radial-gradient(circle at 50% 0%, #4c3375 0%, #372259 55%, #271642 100%)',
            }}
          >
            {/* Top Row: Group A — Center Title Ribbon — Group B */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-6 items-stretch">
              {firstGroup && renderGroupCard(firstGroup)}

              {/* Center Vertical Ribbon Banner (first on mobile) */}
              <div
                className="order-first md:order-none rounded-2xl md:rounded-t-none md:rounded-b-3xl md:-mt-10 px-5 py-6 sm:px-6 sm:py-8 flex flex-col items-center justify-center text-center shadow-xl border md:border-t-0"
                style={{
                  backgroundColor: 'rgba(30, 17, 52, 0.85)',
                  borderColor: 'rgba(255, 255, 255, 0.12)',
                }}
              >
                <div
                  className="w-12 h-12 rounded-2xl flex items-center justify-center mb-4"
                  style={{ backgroundColor: 'rgba(251, 191, 36, 0.15)' }}
                >
                  <Trophy className="w-6 h-6" style={{ color: '#fbbf24' }} />
                </div>
                <h3
                  className="text-xl sm:text-2xl font-black uppercase tracking-wider leading-tight"
                  style={{ color: '#ffffff' }}
                >
                  {tournament.name}
                </h3>
                <p
                  className="text-base sm:text-lg font-light uppercase tracking-[0.25em] mt-2"
                  style={{ color: '#e9d5ff' }}
                >
                  GRUPOS
                </p>
                <span
                  className="mt-4 text-[11px] font-medium px-3 py-1 rounded-full"
                  style={{
                    backgroundColor: 'rgba(255, 255, 255, 0.08)',
                    color: '#d8b4fe',
                  }}
                >
                  Top {tournament.qualifiers_per_group || 2} clasifican por grupo
                </span>
              </div>

              {secondGroup && renderGroupCard(secondGroup)}
            </div>

            {/* Extra Groups (C, D, E, F, G, H...) in 3-column grid */}
            {extraGroups.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-6">
                {extraGroups.map((gName) => renderGroupCard(gName))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
