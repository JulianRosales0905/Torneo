import React, { useMemo, useState } from 'react';
import { Layers, RotateCcw, Shuffle, Trophy, Users, X } from 'lucide-react';
import { api } from '../api/client';
import { Team, Tournament } from '../types';

interface GroupsViewProps {
  tournament: Tournament;
  teams: Team[];
  onRefresh: () => Promise<void>;
}

export const GroupsView: React.FC<GroupsViewProps> = ({ tournament, teams, onRefresh }) => {
  const [busyTeamId, setBusyTeamId] = useState<string | null>(null);
  const [sorting, setSorting] = useState(false);

  const numGroups = Math.max(2, tournament.num_groups || 2);
  const maxPerGroup = Math.max(2, tournament.teams_per_group || 4);

  const groupNames = useMemo(() => {
    const letters = 'ABCDEFGHIJKLMNOP';
    return Array.from({ length: numGroups }, (_, i) => `Grupo ${letters[i]}`);
  }, [numGroups]);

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
        <div className="flex-1 flex flex-col pb-3">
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
                    {team ? (team.short_name || team.name.slice(0, 3).toUpperCase()) : '?'}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const firstGroup = groupNames[0];
  const secondGroup = groupNames[1];
  const extraGroups = groupNames.slice(2);

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-display tracking-wider text-white">Asignación de Grupos</h2>
          <p className="text-sm text-slate-400">
            {numGroups} grupos · hasta {maxPerGroup} equipos por grupo · clasifican los{' '}
            {tournament.qualifiers_per_group || 2} primeros de cada grupo a eliminación directa.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {teams.some((t) => t.group_name) && (
            <button
              onClick={handleClearAll}
              disabled={sorting}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-sm font-medium cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Limpiar grupos
            </button>
          )}
          {teams.length >= 2 && (
            <button
              onClick={handleAutoSort}
              disabled={sorting}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
            >
              <Shuffle className="w-4 h-4" />
              {sorting ? 'Sorteando...' : 'Sortear automáticamente'}
            </button>
          )}
        </div>
      </div>

      {teams.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center space-y-2">
          <Users className="w-8 h-8 text-slate-600 mx-auto" />
          <p className="text-slate-300 font-medium">Aún no hay equipos inscritos.</p>
          <p className="text-sm text-slate-500">
            Ve primero a la pestaña <strong>Equipos</strong> para crear los equipos del torneo y luego vuelve aquí para asignarlos a sus grupos.
          </p>
        </div>
      ) : (
        <>
          {/* Unassigned Teams Pool */}
          {unassignedTeams.length > 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-amber-400 flex items-center gap-2">
                <Layers className="w-4 h-4" />
                Equipos sin grupo asignado ({unassignedTeams.length}) — haz clic en la letra del grupo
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
