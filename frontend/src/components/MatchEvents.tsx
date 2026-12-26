import React, { useEffect, useId, useMemo, useState } from 'react';
import { AlertCircle, ArrowRight, Minus, Plus, UserPlus, Users, X } from 'lucide-react';
import { api } from '../api/client';
import { Match, MatchEvent, MatchEventType, Player, Team } from '../types';
import { EVENT_LABELS } from '../utils/matches';
import { sortRoster } from '../utils/planillas';

export const EventIcon: React.FC<{ type: MatchEventType }> = ({ type }) =>
  type === 'yellow_card' || type === 'red_card' ? (
    <span
      className={`inline-block w-2.5 h-3.5 rounded-[2px] shrink-0 ${
        type === 'yellow_card' ? 'bg-amber-400' : 'bg-rose-600'
      }`}
    />
  ) : (
    <span
      className={`inline-block w-3 h-3 rounded-full border-[3px] shrink-0 ${
        type === 'goal' ? 'border-emerald-500' : 'border-rose-500'
      }`}
    />
  );

interface MatchEventsProps {
  match: Match;
  home: Team | null | undefined;
  away: Team | null | undefined;
  events: MatchEvent[]; // todos los del torneo (se usan para sugerir nombres)
  players: Player[]; // jugadores inscritos en el torneo
  onChanged: () => Promise<void>;
  onEnsureTeamScore?: (side: 'home' | 'away', minScore: number) => void;
  onManageRoster?: (team: Team) => void;
  onGoToTeams?: () => void;
  hideTitle?: boolean;
}

/**
 * Transcripción rápida de planilla: goles y tarjetas por jugador.
 * Muestra el plantel de cada equipo en formato tabla compacta (Goles - N +, TA, TR)
 * y permite agregar jugadores adicionales o autogoles sin fricción.
 */
export const MatchEvents: React.FC<MatchEventsProps> = ({
  match,
  home,
  away,
  events,
  players,
  onChanged,
  onEnsureTeamScore,
  onManageRoster,
  onGoToTeams,
  hideTitle = false,
}) => {
  const listId = useId();
  const [activeSide, setActiveSide] = useState<'home' | 'away'>('home');
  const [customName, setCustomName] = useState('');
  const [customType, setCustomType] = useState<MatchEventType>('goal');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  useEffect(() => {
    setActiveSide('home');
    setCustomName('');
  }, [match.id]);

  if (!home || !away) return null;

  const activeTeam = activeSide === 'home' ? home : away;
  const activeTeamId = activeTeam.id;

  const matchEvents = useMemo(
    () =>
      events
        .filter((e) => e.match_id === match.id)
        .sort((a, b) => (a.minute ?? 999) - (b.minute ?? 999)),
    [events, match.id]
  );

  // Goals credited to each side: team's own 'goal' + opponent's 'own_goal'
  const homeAssignedGoals = matchEvents.filter(
    (e) =>
      (e.team_id === home.id && e.type === 'goal') ||
      (e.team_id === away.id && e.type === 'own_goal')
  ).length;
  const awayAssignedGoals = matchEvents.filter(
    (e) =>
      (e.team_id === away.id && e.type === 'goal') ||
      (e.team_id === home.id && e.type === 'own_goal')
  ).length;

  const roster = useMemo(
    () => sortRoster(players.filter((p) => p.team_id === activeTeamId)),
    [players, activeTeamId]
  );

  // Also include any player names that have events in this match for this team but aren't in roster
  const extraPlayers = useMemo(() => {
    const rosterNames = new Set(roster.map((p) => p.name.toLowerCase()));
    const names = new Set<string>();
    for (const e of matchEvents) {
      if (e.team_id === activeTeamId && !rosterNames.has(e.player_name.toLowerCase())) {
        names.add(e.player_name);
      }
    }
    return Array.from(names).map((name) => ({
      id: `extra-${name}`,
      name,
      number: null as number | null,
      isExtra: true,
    }));
  }, [roster, matchEvents, activeTeamId]);

  const rows = [
    ...roster.map((p) => ({ id: p.id, name: p.name, number: p.number, isExtra: false })),
    ...extraPlayers,
  ];

  const suggestions = useMemo(
    () =>
      Array.from(
        new Set([
          ...roster.map((p) => p.name),
          ...events.filter((e) => e.team_id === activeTeamId).map((e) => e.player_name),
        ])
      ).sort(),
    [roster, events, activeTeamId]
  );

  const eventsForPlayer = (playerName: string, type: MatchEventType) =>
    matchEvents.filter(
      (e) =>
        e.team_id === activeTeamId &&
        e.type === type &&
        e.player_name.toLowerCase() === playerName.toLowerCase()
    );

  const addEvent = async (playerName: string, type: MatchEventType, key: string) => {
    const clean = playerName.trim();
    if (clean.length < 2 || busyKey) return;
    setBusyKey(key);
    try {
      await api.createEvent({
        match_id: match.id,
        team_id: activeTeamId,
        type,
        player_name: clean,
        minute: null,
      });

      // Smart score sync: bump score only if assigned goals now exceed current score
      if (onEnsureTeamScore) {
        if (type === 'goal') {
          const nextAssigned = (activeSide === 'home' ? homeAssignedGoals : awayAssignedGoals) + 1;
          onEnsureTeamScore(activeSide, nextAssigned);
        } else if (type === 'own_goal') {
          const oppSide = activeSide === 'home' ? 'away' : 'home';
          const nextOppAssigned =
            (oppSide === 'home' ? homeAssignedGoals : awayAssignedGoals) + 1;
          onEnsureTeamScore(oppSide, nextOppAssigned);
        }
      }

      await onChanged();
    } finally {
      setBusyKey(null);
    }
  };

  const removeLastEvent = async (playerName: string, type: MatchEventType, key: string) => {
    if (busyKey) return;
    const list = eventsForPlayer(playerName, type);
    const target = list[list.length - 1];
    if (!target) return;
    setBusyKey(key);
    try {
      await api.deleteEvent(target.id);
      await onChanged();
    } finally {
      setBusyKey(null);
    }
  };

  const removeById = async (id: string) => {
    if (busyKey) return;
    setBusyKey(id);
    try {
      await api.deleteEvent(id);
      await onChanged();
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddCustom = async () => {
    if (customName.trim().length < 2) return;
    const name = customName.trim();
    setCustomName('');
    await addEvent(name, customType, `custom-${name}`);
  };

  const homeScore = match.home_score ?? 0;
  const awayScore = match.away_score ?? 0;
  const ownGoals = matchEvents.filter(
    (e) => e.team_id === activeTeamId && e.type === 'own_goal'
  );

  return (
    <div className="space-y-3">
      {!hideTitle && (
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-300">Goleadores y tarjetas (Planilla)</span>
        </div>
      )}

      {/* Team Tabs (Local vs Visitante) */}
      <div className="grid grid-cols-2 gap-1.5 bg-slate-900 p-1 rounded-xl border border-slate-800">
        <button
          type="button"
          onClick={() => setActiveSide('home')}
          className={`flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
            activeSide === 'home'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'text-slate-300 hover:bg-slate-800'
          }`}
        >
          <span className="flex items-center gap-1.5 min-w-0">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/40"
              style={{ backgroundColor: home.color || '#10b981' }}
            />
            <span className="truncate">{home.name}</span>
          </span>
          <span
            className={`text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0 ${
              activeSide === 'home'
                ? 'bg-black/20 text-white'
                : homeAssignedGoals === homeScore && homeScore > 0
                  ? 'bg-emerald-500/20 text-emerald-400'
                  : 'bg-slate-800 text-slate-400'
            }`}
          >
            {homeAssignedGoals}/{homeScore}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSide('away')}
          className={`flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
            activeSide === 'away'
              ? 'bg-sky-600 text-white shadow-sm'
              : 'text-slate-300 hover:bg-slate-800'
          }`}
        >
          <span className="flex items-center gap-1.5 min-w-0">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/40"
              style={{ backgroundColor: away.color || '#0ea5e9' }}
            />
            <span className="truncate">{away.name}</span>
          </span>
          <span
            className={`text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0 ${
              activeSide === 'away'
                ? 'bg-black/20 text-white'
                : awayAssignedGoals === awayScore && awayScore > 0
                  ? 'bg-emerald-500/20 text-emerald-400'
                  : 'bg-slate-800 text-slate-400'
            }`}
          >
            {awayAssignedGoals}/{awayScore}
          </span>
        </button>
      </div>

      {/* Planilla Table of Players */}
      {rows.length > 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden">
          <div className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-2 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800 bg-slate-900">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span>Jugador</span>
              {onManageRoster && (
                <button
                  type="button"
                  onClick={() => onManageRoster(activeTeam)}
                  className="inline-flex items-center gap-1 text-[10px] font-semibold normal-case text-emerald-400 hover:text-emerald-300 cursor-pointer shrink-0"
                >
                  <Users className="w-3 h-3" />
                  Editar plantel
                </button>
              )}
            </div>
            <span className="text-center w-[84px]">Goles</span>
            <span className="text-center w-9" title="Tarjeta Amarilla">
              TA
            </span>
            <span className="text-center w-9" title="Tarjeta Roja">
              TR
            </span>
          </div>

          <div className="divide-y divide-slate-800/80 max-h-64 overflow-y-auto">
            {rows.map((p) => {
              const goals = eventsForPlayer(p.name, 'goal').length;
              const yellows = eventsForPlayer(p.name, 'yellow_card').length;
              const reds = eventsForPlayer(p.name, 'red_card').length;
              const isBusy = busyKey !== null;

              return (
                <div
                  key={p.id}
                  className={`grid grid-cols-[1fr_auto_auto_auto] items-center gap-2 px-2.5 py-1.5 text-xs transition-colors ${
                    goals > 0 || yellows > 0 || reds > 0 ? 'bg-slate-800/35' : ''
                  }`}
                >
                  {/* Number + Player Name */}
                  <div className="flex items-center gap-1.5 min-w-0">
                    {p.number !== null && (
                      <span className="w-6 text-center text-[11px] font-bold text-emerald-400 bg-slate-950 border border-slate-800 rounded px-1 py-0.5 tabular-nums shrink-0">
                        {p.number}
                      </span>
                    )}
                    <span className="font-medium text-slate-100 truncate">{p.name}</span>
                  </div>

                  {/* Goals - N + */}
                  <div className="flex items-center justify-center gap-1 w-[84px]">
                    <button
                      type="button"
                      disabled={isBusy || goals === 0}
                      onClick={() => removeLastEvent(p.name, 'goal', `g-del-${p.id}`)}
                      aria-label={`Quitar gol a ${p.name}`}
                      className="w-6 h-7 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-slate-200 flex items-center justify-center cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span
                      className={`w-6 text-center font-mono font-bold tabular-nums ${
                        goals > 0 ? 'text-emerald-400' : 'text-slate-500'
                      }`}
                    >
                      {goals}
                    </span>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => addEvent(p.name, 'goal', `g-add-${p.id}`)}
                      aria-label={`Sumar gol a ${p.name}`}
                      className="w-6 h-7 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>

                  {/* Yellow Card (TA) */}
                  <div className="flex items-center justify-center w-9">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        yellows >= 2
                          ? removeLastEvent(p.name, 'yellow_card', `y-del-${p.id}`)
                          : addEvent(p.name, 'yellow_card', `y-add-${p.id}`)
                      }
                      onContextMenu={(e) => {
                        if (yellows > 0) {
                          e.preventDefault();
                          removeLastEvent(p.name, 'yellow_card', `y-del-${p.id}`);
                        }
                      }}
                      title={
                        yellows === 0
                          ? 'Agregar tarjeta amarilla'
                          : yellows === 1
                            ? 'Tiene 1 amarilla (clic agrega 2ª, clic derecho quita)'
                            : 'Tiene 2 amarillas (clic quita 1)'
                      }
                      className={`w-8 h-7 rounded-md text-[11px] font-bold flex items-center justify-center gap-0.5 border transition-colors cursor-pointer ${
                        yellows > 0
                          ? 'bg-amber-400/20 border-amber-400/60 text-amber-300'
                          : 'bg-slate-950/60 border-slate-800 text-slate-500 hover:border-amber-400/40 hover:text-amber-300'
                      }`}
                    >
                      <span className="inline-block w-2 h-3 rounded-[1px] bg-amber-400" />
                      {yellows > 0 && <span className="tabular-nums">{yellows}</span>}
                    </button>
                  </div>

                  {/* Red Card (TR) */}
                  <div className="flex items-center justify-center w-9">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        reds > 0
                          ? removeLastEvent(p.name, 'red_card', `r-del-${p.id}`)
                          : addEvent(p.name, 'red_card', `r-add-${p.id}`)
                      }
                      title={reds > 0 ? 'Quitar tarjeta roja' : 'Agregar tarjeta roja'}
                      className={`w-8 h-7 rounded-md text-[11px] font-bold flex items-center justify-center gap-0.5 border transition-colors cursor-pointer ${
                        reds > 0
                          ? 'bg-rose-500/20 border-rose-500/60 text-rose-400'
                          : 'bg-slate-950/60 border-slate-800 text-slate-500 hover:border-rose-500/40 hover:text-rose-400'
                      }`}
                    >
                      <span className="inline-block w-2 h-3 rounded-[1px] bg-rose-600" />
                      {reds > 0 && <span className="tabular-nums">{reds}</span>}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs space-y-0.5">
              <p className="font-bold text-slate-100">
                Todavía no registras los jugadores de {activeTeam.name}
              </p>
              <p className="text-slate-300">
                Registra primero el plantel para poder marcar los goles y tarjetas de cada jugador
                con un solo toque.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pl-6">
            {onManageRoster && (
              <button
                type="button"
                onClick={() => onManageRoster(activeTeam)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-sm cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" />
                Registrar jugadores ahora
              </button>
            )}
            {onGoToTeams && (
              <button
                type="button"
                onClick={onGoToTeams}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Ir a Equipos
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Own goals chips (if any) */}
      {ownGoals.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {ownGoals.map((e) => (
            <span
              key={e.id}
              className="inline-flex items-center gap-1.5 text-[11px] bg-rose-500/15 border border-rose-500/30 text-rose-300 rounded-lg px-2 py-1"
            >
              <EventIcon type="own_goal" />
              Autogol: {e.player_name}
              <button
                type="button"
                onClick={() => removeById(e.id)}
                className="hover:text-white cursor-pointer"
                aria-label="Quitar autogol"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Quick Add Extra Player / Own Goal */}
      <div
        className="flex flex-wrap sm:flex-nowrap items-center gap-1.5"
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            handleAddCustom();
          }
        }}
      >
        <input
          list={listId}
          value={customName}
          maxLength={60}
          onChange={(e) => setCustomName(e.target.value)}
          placeholder="Otro jugador no inscrito..."
          aria-label="Nombre de otro jugador"
          className="flex-1 min-w-[130px] bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
        />
        <datalist id={listId}>
          {suggestions.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <select
          value={customType}
          onChange={(e) => setCustomType(e.target.value as MatchEventType)}
          aria-label="Tipo de evento"
          className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white"
        >
          {Object.entries(EVENT_LABELS).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={customName.trim().length < 2 || busyKey !== null}
          onClick={handleAddCustom}
          aria-label="Registrar evento"
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-bold shrink-0 cursor-pointer"
        >
          <UserPlus className="w-3.5 h-3.5" />
          Agregar
        </button>
      </div>
    </div>
  );
};
