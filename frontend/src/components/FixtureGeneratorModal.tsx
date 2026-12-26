import React, { useState } from 'react';
import { Calendar, Plus, Sparkles, X } from 'lucide-react';
import { api } from '../api/client';
import { Match, Tournament } from '../types';
import { formatHour12h } from '../utils/formatters';
import { isKnockout, nextWeekendDays, suggestNextRoundDate } from '../utils/matches';
import { useEscapeKey } from '../utils/useEscapeKey';
import { toast } from './Toaster';

interface FixtureGeneratorModalProps {
  tournament: Tournament;
  matches: Match[];
  onClose: () => void;
  onGenerated: () => Promise<void>;
}


function formatDateChip(yyyyMmDd: string): string {
  const [y, m, d] = yyyyMmDd.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (Number.isNaN(dt.getTime())) return yyyyMmDd;
  return dt.toLocaleDateString('es-ES', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  });
}

export const FixtureGeneratorModal: React.FC<FixtureGeneratorModalProps> = ({
  tournament,
  matches,
  onClose,
  onGenerated,
}) => {
  const defaultMode =
    tournament.format === 'groups_playoffs'
      ? 'groups'
      : tournament.format === 'knockout'
      ? 'knockout'
      : 'league';

  /** Fechas sugeridas: fines de semana desde el inicio del torneo (o desde hoy si ya empezó). */
  const datesForMode = (
    m: 'league' | 'groups' | 'knockout' | 'playoffs_from_groups'
  ): string[] => {
    if (m === 'playoffs_from_groups') {
      return [suggestNextRoundDate(matches.filter((x) => !isKnockout(x)))];
    }
    const today = new Date();
    const start = tournament.start_date ? new Date(`${tournament.start_date}T00:00:00`) : today;
    return nextWeekendDays(start > today ? start : today, m === 'groups' ? 3 : m === 'league' ? 4 : 1);
  };

  const [mode, setMode] = useState<'league' | 'groups' | 'knockout' | 'playoffs_from_groups'>(
    defaultMode
  );
  const [doubleRoundRobin, setDoubleRoundRobin] = useState(false);
  const [playDates, setPlayDates] = useState<string[]>(() => datesForMode(defaultMode));
  const [newDate, setNewDate] = useState('');
  const [dayStartHour, setDayStartHour] = useState(15);
  const [nightStartHour, setNightStartHour] = useState(18);
  const [dayEndHour, setDayEndHour] = useState(22);
  const [slotGapMinutes, setSlotGapMinutes] = useState(15);
  const [qualifiersPerGroup, setQualifiersPerGroup] = useState(
    tournament.qualifiers_per_group || 2
  );
  const [clearExisting, setClearExisting] = useState(true);
  const [useAi, setUseAi] = useState(true);
  const [aiInstructions, setAiInstructions] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aiFeedback, setAiFeedback] = useState<{ usedAi?: boolean; text: string } | null>(null);

  useEscapeKey(!loading, onClose);

  const handleAddDate = () => {
    if (!newDate) return;
    if (!playDates.includes(newDate)) {
      setPlayDates((prev) => [...prev, newDate].sort());
    }
    setNewDate('');
  };

  const handleRemoveDate = (d: string) => {
    setPlayDates((prev) => prev.filter((item) => item !== d));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (playDates.length === 0) {
      setError('Agrega al menos un día de juego.');
      return;
    }
    if (dayStartHour >= dayEndHour) {
      setError('La hora de fin debe ser mayor a la hora de inicio.');
      return;
    }

    const replacedResults = matches.filter(
      (m) =>
        (m.status === 'finished' || m.status === 'in_progress') &&
        (mode !== 'playoffs_from_groups' || isKnockout(m))
    ).length;
    if (
      clearExisting &&
      replacedResults > 0 &&
      !confirm(
        `Se borrarán ${replacedResults} partido(s) que ya tienen resultado o están en juego. Esta acción no se puede deshacer. ¿Continuar?`
      )
    ) {
      return;
    }

    setError(null);
    setAiFeedback(null);
    setLoading(true);
    try {
      const res = await api.generateFixture(tournament.id, {
        mode,
        doubleRoundRobin,
        playDates,
        dayStartHour,
        dayEndHour,
        nightStartHour,
        slotGapMinutes,
        qualifiersPerGroup,
        clearExisting,
        useAi,
        aiInstructions: aiInstructions.trim(),
      });
      await onGenerated();
      toast(`${res.count} partidos creados`);
      if (res.conflictCount) {
        toast(
          `${res.conflictCount} partido(s) quedaron con choque de horario. Agrega más días o canchas, o muévelos a mano.`,
          'error'
        );
      }
      if (res.aiWarning) {
        setAiFeedback({ usedAi: false, text: res.aiWarning });
      } else if (res.usedAi && res.aiSummary) {
        setAiFeedback({ usedAi: true, text: res.aiSummary });
      } else {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al generar cruces');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <h3 className="text-lg font-semibold text-white flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-emerald-400" />
            Generador Automático de Cruces
          </h3>
          <button onClick={onClose} aria-label="Cerrar" className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm px-4 py-3 rounded-lg">
              {error}
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1.5">
              Tipo de cruces a generar
            </label>
            <select
              value={mode}
              onChange={(e) => {
                const nextMode = e.target.value as typeof mode;
                setMode(nextMode);
                setPlayDates(datesForMode(nextMode));
              }}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
            >
              <option value="league">Liga — Todos contra todos</option>
              <option value="groups">Fase de Grupos — Todos contra todos por grupo</option>
              <option value="knockout">Eliminación Directa — Llaves (Octavos/Cuartos/Semis)</option>
              <option value="playoffs_from_groups">
                Playoffs desde tabla de Grupos (1°A vs 2°B, etc.)
              </option>
            </select>
          </div>

          {mode === 'groups' && (
            <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-3.5 py-2.5 text-xs text-emerald-300">
              Todos contra todos dentro de cada grupo: con{' '}
              <strong>{tournament.teams_per_group || 4} equipos por grupo</strong>, cada equipo jugará{' '}
              <strong>
                {((tournament.teams_per_group || 4) - 1) * (doubleRoundRobin ? 2 : 1)} partidos
              </strong>{' '}
              ({doubleRoundRobin ? 'ida y vuelta' : 'solo ida'} contra los demás de su grupo).
            </div>
          )}

          {(mode === 'league' || mode === 'groups') && (
            <label className="flex items-center gap-2.5 text-sm text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={doubleRoundRobin}
                onChange={(e) => setDoubleRoundRobin(e.target.checked)}
                className="rounded border-slate-700 bg-slate-950 text-emerald-500"
              />
              Ida y vuelta (doble ronda)
            </label>
          )}

          {mode === 'playoffs_from_groups' && (
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1.5">
                Clasificados por grupo
              </label>
              <input
                type="number"
                min={1}
                max={4}
                value={qualifiersPerGroup}
                onChange={(e) => setQualifiersPerGroup(Number(e.target.value))}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
              />
            </div>
          )}

          {/* Playable Dates */}
          <div className="space-y-2">
            <label className="block text-sm font-medium text-slate-300">
              Días de juego del torneo ({playDates.length})
            </label>
            <div className="flex flex-wrap gap-2">
              {playDates.map((d) => (
                <span
                  key={d}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-medium"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  {formatDateChip(d)}
                  <button
                    type="button"
                    onClick={() => handleRemoveDate(d)}
                    className="hover:text-rose-400 cursor-pointer"
                    title="Quitar día"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-sm text-white"
              />
              <button
                type="button"
                onClick={handleAddDate}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Agregar día
              </button>
            </div>
          </div>

          {/* Afternoon & Night Schedule Window */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Inicio tarde
              </label>
              <select
                value={dayStartHour}
                onChange={(e) => setDayStartHour(Number(e.target.value))}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-2 text-sm text-white"
              >
                {[12, 13, 14, 15, 16, 17].map((h) => (
                  <option key={h} value={h}>
                    {formatHour12h(h)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Inicio noche
              </label>
              <select
                value={nightStartHour}
                onChange={(e) => setNightStartHour(Number(e.target.value))}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-2 text-sm text-white"
              >
                {[17, 18, 19, 20].map((h) => (
                  <option key={h} value={h}>
                    {formatHour12h(h)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Fin jornada
              </label>
              <select
                value={dayEndHour}
                onChange={(e) => setDayEndHour(Number(e.target.value))}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-2 text-sm text-white"
              >
                {[20, 21, 22, 23].map((h) => (
                  <option key={h} value={h}>
                    {formatHour12h(h)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Descanso (m)
              </label>
              <input
                type="number"
                min={0}
                max={120}
                value={slotGapMinutes}
                onChange={(e) => setSlotGapMinutes(Number(e.target.value))}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-sm text-white"
              />
            </div>
          </div>

          <p className="text-[11px] text-slate-400">
            Se programarán partidos en la{' '}
            <strong>
              tarde ({formatHour12h(dayStartHour)} – {formatHour12h(nightStartHour - 1, 59)})
            </strong>{' '}
            y en la{' '}
            <strong>
              noche ({formatHour12h(nightStartHour)} – {formatHour12h(dayEndHour)})
            </strong>{' '}
            únicamente en los días seleccionados, respetando las excepciones de cada equipo y los bloqueos de canchas.
          </p>

          {/* Gemini AI Scheduling Section */}
          <div className="bg-indigo-500/10 border border-indigo-500/30 rounded-xl p-3.5 space-y-2.5">
            <label className="flex items-center gap-2.5 text-sm font-semibold text-indigo-300 cursor-pointer">
              <input
                type="checkbox"
                checked={useAi}
                onChange={(e) => setUseAi(e.target.checked)}
                className="rounded border-slate-700 bg-slate-950 text-emerald-500"
              />
              <Sparkles className="w-4 h-4 text-amber-400" />
              Optimizar horarios con Gemini IA
            </label>
            {useAi && (
              <div className="space-y-1.5">
                <textarea
                  rows={5}
                  value={aiInstructions}
                  onChange={(e) => setAiInstructions(e.target.value)}
                  placeholder='Pega aquí el JSON copiado desde "Equipos" o escribe instrucciones en español (ej: Thiago FC solo juega de 6 PM a 7 PM)... Si lo dejas vacío, Gemini lee automáticamente los datos desde Supabase.'
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-white"
                />
                {aiInstructions.trim().length > 0 && (
                  <div className="flex items-center justify-between text-[11px] text-indigo-300">
                    <span>Gemini usará prioritariamente el JSON / instrucciones pegadas aquí.</span>
                    <button
                      type="button"
                      onClick={() => setAiInstructions('')}
                      className="text-slate-400 hover:text-white underline cursor-pointer"
                    >
                      Limpiar
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {aiFeedback && (
            <div
              className={`rounded-lg px-3.5 py-2.5 text-xs space-y-2 ${
                aiFeedback.usedAi
                  ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-300'
                  : 'bg-amber-500/15 border border-amber-500/30 text-amber-300'
              }`}
            >
              <p>
                <strong>{aiFeedback.usedAi ? 'Gemini IA:' : 'Aviso (se usó respaldo automático):'}</strong>{' '}
                {aiFeedback.text}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1 rounded bg-emerald-600 text-white font-semibold cursor-pointer"
              >
                Ver calendario generado
              </button>
            </div>
          )}

          <label className="flex items-center gap-2.5 text-sm text-amber-300 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={clearExisting}
              onChange={(e) => setClearExisting(e.target.checked)}
              className="rounded border-slate-700 bg-slate-950 text-emerald-500"
            />
            {mode === 'playoffs_from_groups'
              ? 'Reemplazar llaves eliminatorias previas (mantiene fase de grupos)'
              : 'Reemplazar partidos existentes de este torneo'}
          </label>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
            >
              {loading ? 'Generando...' : 'Generar Cruces'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
