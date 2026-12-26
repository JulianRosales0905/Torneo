import React, { useId, useState } from 'react';
import { Plus, X } from 'lucide-react';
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
  hideTitle?: boolean;
}

/** Goleadores y tarjetas de un partido. No modifica el marcador. */
export const MatchEvents: React.FC<MatchEventsProps> = ({
  match,
  home,
  away,
  events,
  players,
  onChanged,
  hideTitle = false,
}) => {
  const listId = useId();
  const [type, setType] = useState<MatchEventType>('goal');
  const [teamId, setTeamId] = useState(home?.id || '');
  const [player, setPlayer] = useState('');
  const [minute, setMinute] = useState('');
  const [saving, setSaving] = useState(false);

  if (!home || !away) return null;

  const own = events
    .filter((e) => e.match_id === match.id)
    .sort((a, b) => (a.minute ?? 999) - (b.minute ?? 999));
  const roster = sortRoster(players.filter((p) => p.team_id === teamId));
  const suggestions = Array.from(
    new Set([
      ...roster.map((p) => p.name),
      ...events.filter((e) => e.team_id === teamId).map((e) => e.player_name),
    ])
  ).sort();

  const totalGoals = (match.home_score ?? 0) + (match.away_score ?? 0);
  const recordedGoals = own.filter((e) => e.type === 'goal' || e.type === 'own_goal').length;

  const add = async (name = player) => {
    if (name.trim().length < 2 || saving) return;
    setSaving(true);
    try {
      await api.createEvent({
        match_id: match.id,
        team_id: teamId,
        type,
        player_name: name.trim(),
        minute: minute === '' ? null : Number(minute),
      });
      setPlayer('');
      setMinute('');
      await onChanged();
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    await api.deleteEvent(id);
    await onChanged();
  };

  const inputClass = 'bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white';

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between text-xs">
        {!hideTitle && (
          <span className="font-semibold text-slate-300">Goleadores y tarjetas</span>
        )}
        {totalGoals > 0 && (
          <span className="text-slate-400 tabular-nums">
            {recordedGoals} de {totalGoals} goles con autor
          </span>
        )}
      </div>

      {own.length > 0 && (
        <ul className="space-y-1">
          {own.map((e) => (
            <li
              key={e.id}
              className="flex items-center gap-2 text-xs text-slate-200 bg-slate-950/60 rounded-lg px-2.5 py-1.5"
            >
              <EventIcon type={e.type} />
              <span className="font-semibold truncate">{e.player_name}</span>
              <span className="text-slate-400 truncate">
                {EVENT_LABELS[e.type]} · {(e.team_id === home.id ? home : away).name}
                {e.minute !== null && ` · ${e.minute}'`}
              </span>
              <button
                type="button"
                onClick={() => remove(e.id)}
                aria-label={`Quitar ${EVENT_LABELS[e.type]} de ${e.player_name}`}
                className="ml-auto p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="grid grid-cols-2 gap-2">
        <select
          value={type}
          onChange={(e) => setType(e.target.value as MatchEventType)}
          aria-label="Tipo de evento"
          className={inputClass}
        >
          {Object.entries(EVENT_LABELS).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
        <select
          value={teamId}
          onChange={(e) => setTeamId(e.target.value)}
          aria-label="Equipo del jugador"
          className={`${inputClass} min-w-0`}
        >
          <option value={home.id}>{home.name}</option>
          <option value={away.id}>{away.name}</option>
        </select>
      </div>
      {roster.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] text-slate-400">
            Toca un jugador para registrar: {EVENT_LABELS[type]}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {roster.map((p) => (
              <button
                key={p.id}
                type="button"
                disabled={saving}
                onClick={() => add(p.name)}
                className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-100 text-xs font-medium cursor-pointer"
              >
                {p.number !== null && (
                  <span className="font-bold text-emerald-400 tabular-nums">{p.number}</span>
                )}
                {p.name}
              </button>
            ))}
          </div>
        </div>
      )}
      <div
        className="flex gap-2"
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            add();
          }
        }}
      >
        <input
          list={listId}
          value={player}
          maxLength={60}
          onChange={(e) => setPlayer(e.target.value)}
          placeholder={roster.length > 0 ? 'Otro jugador' : 'Jugador'}
          aria-label="Nombre del jugador"
          className={`${inputClass} flex-1 min-w-0`}
        />
        <datalist id={listId}>
          {suggestions.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={240}
          value={minute}
          onChange={(e) => setMinute(e.target.value)}
          placeholder="Min"
          aria-label="Minuto (opcional)"
          className={`${inputClass} w-16`}
        />
        <button
          type="button"
          onClick={() => add()}
          disabled={saving || player.trim().length < 2}
          className="inline-flex items-center gap-1 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Agregar
        </button>
      </div>
    </div>
  );
};
