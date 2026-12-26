import React, { useMemo, useState } from 'react';
import { Download, FileText, Printer, X } from 'lucide-react';
import { Court, Match, Player, Team, Tournament } from '../types';
import { formatDateTime } from '../utils/formatters';
import { byDate, toDateKey } from '../utils/matches';
import { buildPlanillasPdf, PlanillaKind, PlanillaPage } from '../utils/planillas';
import { useEscapeKey } from '../utils/useEscapeKey';
import { toast } from './Toaster';

interface PlanillasModalProps {
  tournament: Tournament;
  teams: Team[];
  matches: Match[];
  courts: Court[];
  players: Player[];
  initialTeamId?: string;
  initialMatchId?: string;
  onClose: () => void;
}

const dayOf = (m: Match) => (m.scheduled_at ? toDateKey(new Date(m.scheduled_at)) : 'none');

function dayLabel(key: string): string {
  if (key === 'none') return 'Partidos sin fecha';
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

export const PlanillasModal: React.FC<PlanillasModalProps> = ({
  tournament,
  teams,
  matches,
  courts,
  players,
  initialTeamId = 'all',
  initialMatchId,
  onClose,
}) => {
  useEscapeKey(true, onClose);
  const teamsMap = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);

  // Solo sirven partidos con al menos un equipo definido
  const usable = useMemo(
    () =>
      matches
        .filter((m) => m.home_team_id || m.away_team_id)
        .sort(byDate),
    [matches]
  );
  const days = useMemo(() => Array.from(new Set(usable.map(dayOf))), [usable]);

  const [kind, setKind] = useState<PlanillaKind>('match');
  const [teamId, setTeamId] = useState(initialTeamId);
  const [scope, setScope] = useState<string>(() => {
    if (initialMatchId) return `match:${initialMatchId}`;
    if (initialTeamId !== 'all') return usable.length > 0 ? 'all' : 'blank';
    const today = toDateKey(new Date());
    const nextDay = days.find((d) => d !== 'none' && d >= today) || days[0];
    return nextDay ? `day:${nextDay}` : 'blank';
  });
  // Por defecto pre-rellena los datos del partido (fecha, hora, cancha, equipos)
  const [prefill, setPrefill] = useState(true);
  const [busy, setBusy] = useState(false);

  const pages = useMemo<PlanillaPage[]>(() => {
    if (teamId === 'none') return [{}];
    const selectedTeams = teams.filter((t) => teamId === 'all' || t.id === teamId);
    if (kind === 'roster') return selectedTeams.map((team) => ({ team }));
    if (scope === 'blank') return [{}];

    const selected = usable.filter(
      (m) =>
        (scope === 'all' || scope === `match:${m.id}` || scope === `day:${dayOf(m)}`) &&
        (teamId === 'all' || m.home_team_id === teamId || m.away_team_id === teamId)
    );

    // En la Planilla de Juego van AMBOS equipos (Local y Visitante) en 1 sola hoja por partido
    return selected.map((match, idx) => {
      const homeTeam = teamsMap.get(match.home_team_id || '') || null;
      const awayTeam = teamsMap.get(match.away_team_id || '') || null;
      const court = courts.find((c) => c.id === match.court_id) || null;
      return prefill
        ? { homeTeam, awayTeam, match, court, matchNumber: idx + 1 }
        : { homeTeam, awayTeam };
    });
  }, [kind, scope, prefill, teamId, teams, teamsMap, usable, courts]);

  const withoutRoster = new Set(
    pages.flatMap(({ team, homeTeam, awayTeam }) =>
      [team, homeTeam, awayTeam]
        .filter((t): t is Team => Boolean(t))
        .filter((t) => !players.some((pl) => pl.team_id === t.id))
        .map((t) => t.id)
    )
  ).size;

  const run = async (action: 'download' | 'print') => {
    setBusy(true);
    try {
      const doc = await buildPlanillasPdf(kind, tournament, pages, players);
      const who = teamsMap.get(teamId)?.name || tournament.name;
      const file = `planilla-${kind === 'match' ? 'partido' : 'inscripcion'}-${who.replace(
        /[^\p{L}\p{N}]+/gu,
        '-'
      )}.pdf`;
      if (action === 'print') {
        doc.autoPrint();
        if (window.open(doc.output('bloburl').toString(), '_blank')) return;
        toast('El navegador bloqueó la ventana de impresión; se descargó el PDF.', 'error');
      }
      doc.save(file);
    } finally {
      setBusy(false);
    }
  };

  const fieldClass =
    'w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white';

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Planillas para imprimir"
        className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md max-h-[90dvh] overflow-y-auto shadow-2xl"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <h3 className="text-lg font-bold text-white flex items-center gap-2">
            <FileText className="w-5 h-5 text-emerald-400" />
            Planillas para imprimir
          </h3>
          <button
            onClick={onClose}
            aria-label="Cerrar"
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['match', 'De partido', 'Goles, tarjetas y firmas'],
                ['roster', 'De inscripción', 'Lista de jugadores'],
              ] as const
            ).map(([value, title, detail]) => (
              <button
                key={value}
                onClick={() => setKind(value)}
                aria-pressed={kind === value}
                className={`text-left rounded-xl border px-3 py-2.5 cursor-pointer ${
                  kind === value
                    ? 'border-emerald-500 bg-emerald-500/10'
                    : 'border-slate-700 bg-slate-950 hover:bg-slate-800'
                }`}
              >
                <span className="block text-sm font-bold text-slate-100">{title}</span>
                <span className="block text-xs text-slate-400">{detail}</span>
              </button>
            ))}
          </div>

          <label className="block text-xs font-medium text-slate-400 space-y-1">
            <span>Equipo</span>
            <select value={teamId} onChange={(e) => setTeamId(e.target.value)} className={fieldClass}>
              <option value="all">Todos los equipos</option>
              <option value="none">Sin equipo (todo en blanco)</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>

          {kind === 'match' && teamId !== 'none' && (
            <label className="block text-xs font-medium text-slate-400 space-y-1">
              <span>Partidos</span>
              <select value={scope} onChange={(e) => setScope(e.target.value)} className={fieldClass}>
                <option value="blank">Una hoja por equipo</option>
                {usable.length > 0 && <option value="all">Todos los partidos</option>}
                {days.length > 0 && (
                  <optgroup label="Por jornada">
                    {days.map((d) => (
                      <option key={d} value={`day:${d}`}>
                        {dayLabel(d)}
                      </option>
                    ))}
                  </optgroup>
                )}
                {usable.length > 0 && (
                  <optgroup label="Un solo partido">
                    {usable.map((m) => (
                      <option key={m.id} value={`match:${m.id}`}>
                        {teamsMap.get(m.home_team_id || '')?.name || 'Por definir'} vs{' '}
                        {teamsMap.get(m.away_team_id || '')?.name || 'Por definir'} (
                        {formatDateTime(m.scheduled_at)})
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </label>
          )}

          {kind === 'match' && teamId !== 'none' && scope !== 'blank' && (
            <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={prefill}
                onChange={(e) => setPrefill(e.target.checked)}
                className="w-4 h-4 accent-emerald-600"
              />
              Imprimir rival, fecha, cancha y fase
            </label>
          )}

          <p className="text-xs text-slate-400">
            {pages.length === 0
              ? 'No hay partidos de ese equipo en la selección.'
              : teamId === 'none' || (kind === 'match' && scope === 'blank')
              ? '1 hoja A4 en blanco, lista para imprimir o fotocopiar.'
              : kind === 'match'
              ? `${pages.length} ${pages.length === 1 ? 'hoja' : 'hojas'} A4 (Local y Visitante juntos por partido).`
              : `${pages.length} ${pages.length === 1 ? 'hoja' : 'hojas'} A4, una por equipo.`}
            {withoutRoster > 0 &&
              ` ${withoutRoster} ${
                withoutRoster === 1 ? 'equipo sale' : 'equipos salen'
              } con las filas en blanco para escribir los jugadores a mano.`}
          </p>
        </div>

        <div className="flex justify-end gap-3 px-5 py-4 border-t border-slate-800">
          <button
            onClick={() => run('print')}
            disabled={busy || pages.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-50 text-slate-100 text-sm font-medium cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Imprimir
          </button>
          <button
            onClick={() => run('download')}
            disabled={busy || pages.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-bold cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Descargar PDF
          </button>
        </div>
      </div>
    </div>
  );
};
