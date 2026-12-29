import React, { useMemo, useState } from 'react';
import { AlertTriangle, Calendar, Eraser, GitBranch, Sparkles, X } from 'lucide-react';
import { StandingsResponse, Team, Tournament } from '../types';
import { formatHour12h } from '../utils/formatters';
import { useEscapeKey } from '../utils/useEscapeKey';

export type PlayoffStartStage = 'round_of_16' | 'quarterfinal' | 'semifinal';

export interface CustomPlayoffPairing {
  home_team_id: string | null;
  away_team_id: string | null;
  stage: PlayoffStartStage;
  bracket_slot: number;
}

interface PlayoffsBuilderModalProps {
  tournament: Tournament;
  teams: Team[];
  standings: StandingsResponse;
  defaultDate: string;
  defaultHour: number;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: (payload: {
    date: string;
    hour: number;
    customPairings: CustomPlayoffPairing[];
  }) => void;
}

const STAGE_SLOT_COUNT: Record<PlayoffStartStage, number> = {
  round_of_16: 8,
  quarterfinal: 4,
  semifinal: 2,
};

const STAGE_TITLE: Record<PlayoffStartStage, string> = {
  round_of_16: 'Octavos de Final (8 llaves / 16 equipos)',
  quarterfinal: 'Cuartos de Final (4 llaves / 8 equipos)',
  semifinal: 'Semifinales (2 llaves / 4 equipos)',
};

const HOURS = Array.from({ length: 16 }, (_, i) => i + 7); // 7 AM - 10 PM

function buildSuggestedPairings(
  stage: PlayoffStartStage,
  standings: StandingsResponse,
  teams: Team[]
): { home: string; away: string }[] {
  const slotCount = STAGE_SLOT_COUNT[stage];
  const groupNames = Object.keys(standings.byGroup)
    .filter((k) => k !== 'Sin Grupo')
    .sort();

  const rowId = (gIdx: number, rankIdx: number) =>
    standings.byGroup[groupNames[gIdx]]?.[rankIdx]?.team_id || '';

  // 4 groups -> 16 teams (A vs D on left, B vs C on right)
  if (stage === 'round_of_16' && groupNames.length === 4) {
    return [
      { home: rowId(0, 0), away: rowId(3, 3) }, // 1A vs 4D
      { home: rowId(0, 1), away: rowId(3, 2) }, // 2A vs 3D
      { home: rowId(0, 2), away: rowId(3, 1) }, // 3A vs 2D
      { home: rowId(0, 3), away: rowId(3, 0) }, // 4A vs 1D
      { home: rowId(1, 0), away: rowId(2, 3) }, // 1B vs 4C
      { home: rowId(1, 1), away: rowId(2, 2) }, // 2B vs 3C
      { home: rowId(1, 2), away: rowId(2, 1) }, // 3B vs 2C
      { home: rowId(1, 3), away: rowId(2, 0) }, // 4B vs 1C
    ];
  }

  // 4 groups -> 8 teams (1A-2B, 1C-2D, 1B-2A, 1D-2C)
  if (stage === 'quarterfinal' && groupNames.length === 4) {
    return [
      { home: rowId(0, 0), away: rowId(1, 1) },
      { home: rowId(2, 0), away: rowId(3, 1) },
      { home: rowId(1, 0), away: rowId(0, 1) },
      { home: rowId(3, 0), away: rowId(2, 1) },
    ];
  }

  // 2 groups -> 4 teams (1A-2B, 1B-2A)
  if (stage === 'semifinal' && groupNames.length === 2) {
    return [
      { home: rowId(0, 0), away: rowId(1, 1) },
      { home: rowId(1, 0), away: rowId(0, 1) },
    ];
  }

  // Generic fallback: seed from overall standings or teams list
  const ordered =
    standings.overall.length > 0
      ? standings.overall.map((r) => r.team_id)
      : teams.map((t) => t.id);

  const pairs: { home: string; away: string }[] = [];
  for (let i = 0; i < slotCount; i++) {
    pairs.push({
      home: ordered[i] || '',
      away: ordered[slotCount * 2 - 1 - i] || '',
    });
  }
  return pairs;
}

export const PlayoffsBuilderModal: React.FC<PlayoffsBuilderModalProps> = ({
  tournament,
  teams,
  standings,
  defaultDate,
  defaultHour,
  busy,
  error,
  onClose,
  onConfirm,
}) => {
  useEscapeKey(true, onClose);

  const groupKeys = useMemo(
    () =>
      Object.keys(standings.byGroup)
        .filter((k) => k !== 'Sin Grupo')
        .sort(),
    [standings.byGroup]
  );

  const initialStage: PlayoffStartStage = useMemo(() => {
    const projected =
      groupKeys.length > 0
        ? groupKeys.length * (tournament.qualifiers_per_group || 2)
        : teams.length;
    if (projected > 8) return 'round_of_16';
    if (projected > 4) return 'quarterfinal';
    return 'semifinal';
  }, [groupKeys.length, tournament.qualifiers_per_group, teams.length]);

  const [stage, setStage] = useState<PlayoffStartStage>(initialStage);
  const [date, setDate] = useState(defaultDate);
  const [hour, setHour] = useState(defaultHour);
  const [slots, setSlots] = useState<{ home: string; away: string }[]>(() =>
    buildSuggestedPairings(initialStage, standings, teams)
  );
  const [localError, setLocalError] = useState<string | null>(null);

  const handleStageChange = (nextStage: PlayoffStartStage) => {
    setStage(nextStage);
    setSlots(buildSuggestedPairings(nextStage, standings, teams));
    setLocalError(null);
  };

  const handleResetSuggested = () => {
    setSlots(buildSuggestedPairings(stage, standings, teams));
    setLocalError(null);
  };

  const handleClearAll = () => {
    setSlots(Array.from({ length: STAGE_SLOT_COUNT[stage] }, () => ({ home: '', away: '' })));
    setLocalError(null);
  };

  const updateSlot = (idx: number, side: 'home' | 'away', teamId: string) => {
    setSlots((prev) => prev.map((s, i) => (i === idx ? { ...s, [side]: teamId } : s)));
    setLocalError(null);
  };

  // Grouped team options with current group rank labels (e.g. "1° Nexo fc")
  const groupedTeamOptions = useMemo(() => {
    const groups: { label: string; options: { id: string; label: string }[] }[] = [];
    const seen = new Set<string>();

    for (const gKey of groupKeys) {
      const rows = standings.byGroup[gKey] || [];
      groups.push({
        label: gKey,
        options: rows.map((r, idx) => {
          seen.add(r.team_id);
          return {
            id: r.team_id,
            label: `${idx + 1}° ${gKey.replace('Grupo ', '')} — ${r.team_name} (${r.points} pts)`,
          };
        }),
      });
    }

    const rest = teams.filter((t) => !seen.has(t.id));
    if (rest.length > 0) {
      groups.push({
        label: 'Otros equipos',
        options: rest.map((t) => ({ id: t.id, label: t.name })),
      });
    }

    return groups;
  }, [groupKeys, standings.byGroup, teams]);

  // Detect duplicate team usage across slots
  const usageCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of slots) {
      if (s.home) map.set(s.home, (map.get(s.home) || 0) + 1);
      if (s.away) map.set(s.away, (map.get(s.away) || 0) + 1);
    }
    return map;
  }, [slots]);

  const duplicateTeamIds = useMemo(() => {
    const dups = new Set<string>();
    for (const [id, count] of usageCounts) {
      if (count > 1) dups.add(id);
    }
    return dups;
  }, [usageCounts]);

  const teamsMap = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const half = slots.length / 2;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (duplicateTeamIds.size > 0) {
      const names = Array.from(duplicateTeamIds)
        .map((id) => teamsMap.get(id)?.name || 'Equipo')
        .join(', ');
      setLocalError(`Hay equipos repetidos en las llaves: ${names}. Corrige antes de guardar.`);
      return;
    }

    const validPairs = slots.filter((s) => s.home || s.away);
    if (validPairs.length === 0) {
      setLocalError('Selecciona al menos un enfrentamiento para crear las llaves.');
      return;
    }

    const customPairings: CustomPlayoffPairing[] = slots.map((s, idx) => ({
      home_team_id: s.home || null,
      away_team_id: s.away || null,
      stage,
      bracket_slot: idx + 1,
    }));

    onConfirm({ date, hour, customPairings });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <form
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        aria-label="Armar cruces de eliminatoria"
        className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-3xl max-h-[92dvh] flex flex-col shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-800">
          <div>
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <GitBranch className="w-5 h-5 text-emerald-400" />
              Armar Cruces de Eliminatoria
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Elige exactamente qué equipo se enfrenta contra cuál en cada llave (ej. 1°A vs 2°D).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
          {(error || localError) && (
            <div className="bg-rose-500/10 border border-rose-500/35 text-rose-300 text-xs sm:text-sm px-3.5 py-2.5 rounded-xl flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{localError || error}</span>
            </div>
          )}

          {/* Top Controls: Stage, Date, Hour */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-950/70 border border-slate-800 rounded-xl p-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                Ronda inicial
              </label>
              <select
                value={stage}
                onChange={(e) => handleStageChange(e.target.value as PlayoffStartStage)}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs font-semibold text-white"
              >
                <option value="round_of_16">{STAGE_TITLE.round_of_16}</option>
                <option value="quarterfinal">{STAGE_TITLE.quarterfinal}</option>
                <option value="semifinal">{STAGE_TITLE.semifinal}</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                Fecha de la ronda
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                Hora de inicio
              </label>
              <select
                value={hour}
                onChange={(e) => setHour(Number(e.target.value))}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white"
              >
                {HOURS.map((h) => (
                  <option key={h} value={h}>
                    {formatHour12h(h, 0)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Quick Actions Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-slate-400">
              Equipos asignados:{' '}
              <strong className="text-emerald-400 tabular-nums">{usageCounts.size}</strong> /{' '}
              <span className="tabular-nums">{slots.length * 2}</span>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetSuggested}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                Sugerir automático
              </button>
              <button
                type="button"
                onClick={handleClearAll}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
              >
                <Eraser className="w-3.5 h-3.5" />
                Limpiar todo
              </button>
            </div>
          </div>

          {/* Matchup Editor Grid (Left Bracket vs Right Bracket) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              { title: 'Lado Izquierdo de la Llave', start: 0, end: half },
              { title: 'Lado Derecho de la Llave', start: half, end: slots.length },
            ].map((side) => (
              <div key={side.title} className="space-y-2.5">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 px-1">
                  {side.title}
                </h4>
                {slots.slice(side.start, side.end).map((slot, localIdx) => {
                  const idx = side.start + localIdx;
                  const homeDup = Boolean(slot.home && duplicateTeamIds.has(slot.home));
                  const awayDup = Boolean(slot.away && duplicateTeamIds.has(slot.away));

                  return (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between text-[11px] font-bold text-slate-400">
                        <span>Llave {idx + 1}</span>
                        {(homeDup || awayDup) && (
                          <span className="text-rose-400">Equipo repetido</span>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <select
                          value={slot.home}
                          onChange={(e) => updateSlot(idx, 'home', e.target.value)}
                          aria-label={`Llave ${idx + 1} equipo local`}
                          className={`w-full bg-slate-900 border rounded-lg px-2.5 py-2 text-xs text-white ${
                            homeDup ? 'border-rose-500' : 'border-slate-700'
                          }`}
                        >
                          <option value="">— Seleccionar equipo 1 —</option>
                          {groupedTeamOptions.map((grp) => (
                            <optgroup key={grp.label} label={grp.label}>
                              {grp.options.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.label}
                                  {usageCounts.has(opt.id) && slot.home !== opt.id ? ' ✓' : ''}
                                </option>
                              ))}
                            </optgroup>
                          ))}
                        </select>

                        <div className="text-center text-[10px] font-extrabold uppercase tracking-widest text-slate-500">
                          VS
                        </div>

                        <select
                          value={slot.away}
                          onChange={(e) => updateSlot(idx, 'away', e.target.value)}
                          aria-label={`Llave ${idx + 1} equipo visitante`}
                          className={`w-full bg-slate-900 border rounded-lg px-2.5 py-2 text-xs text-white ${
                            awayDup ? 'border-rose-500' : 'border-slate-700'
                          }`}
                        >
                          <option value="">— Seleccionar equipo 2 (o pase directo) —</option>
                          {groupedTeamOptions.map((grp) => (
                            <optgroup key={grp.label} label={grp.label}>
                              {grp.options.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.label}
                                  {usageCounts.has(opt.id) && slot.away !== opt.id ? ' ✓' : ''}
                                </option>
                              ))}
                            </optgroup>
                          ))}
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-t border-slate-800">
          <span className="text-[11px] text-slate-400 inline-flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5" />
            Los horarios y canchas se asignan automáticamente y luego puedes editarlos.
          </span>
          <div className="flex items-center gap-2.5 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs sm:text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy || duplicateTeamIds.size > 0}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs sm:text-sm font-bold shadow cursor-pointer"
            >
              {busy ? 'Creando llaves...' : 'Crear Llaves'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
