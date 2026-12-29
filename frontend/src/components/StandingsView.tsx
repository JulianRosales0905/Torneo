import React, { useState } from 'react';
import { Download, GitBranch, RotateCcw, Share2, Trophy } from 'lucide-react';
import { api } from '../api/client';
import { Court, Match, MatchStage, StandingRow, StandingsResponse, Team, Tournament } from '../types';
import { isKnockout, suggestAfterRound, suggestNextRoundDate } from '../utils/matches';
import { downloadStandingsCsv, shareStandings } from '../utils/shareStandings';
import { KnockoutBracket } from './KnockoutBracket';
import { CustomPlayoffPairing, PlayoffsBuilderModal } from './PlayoffsBuilderModal';
import { ScheduleRoundModal } from './ScheduleRoundModal';
import { toast } from './Toaster';

interface StandingsViewProps {
  tournament: Tournament;
  standings: StandingsResponse;
  matches: Match[];
  teams: Team[];
  courts: Court[];
  onRefresh: () => Promise<void>;
}

const KNOCKOUT_STAGES: MatchStage[] = ['round_of_16', 'quarterfinal', 'semifinal', 'third_place', 'final'];

function StandingsTable({
  rows,
  title,
  qualifiersCount = 0,
  bestSecondIds,
  compact = false,
}: {
  rows: StandingRow[];
  title?: string;
  qualifiersCount?: number;
  bestSecondIds?: Set<string>;
  /** Dos tablas por fila: menos espacio entre columnas */
  compact?: boolean;
}) {
  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
      {title && (
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between bg-slate-900/80">
          <h3 className="font-semibold text-slate-100 flex items-center gap-2">
            <Trophy className="w-4 h-4 text-emerald-400" />
            {title}
          </h3>
          <span className="text-xs text-slate-400">{rows.length} equipos</span>
        </div>
      )}
      <div className="overflow-x-auto">
        <table
          className={`w-full text-sm text-left ${
            compact ? 'xl:[&_th]:px-1.5 xl:[&_td]:px-1.5 xl:[&_.short-name]:hidden' : ''
          }`}
        >
          <thead className="text-xs uppercase text-slate-400 bg-slate-950/60 border-b border-slate-800">
            <tr>
              <th className="px-4 py-3 w-12 text-center">#</th>
              <th className="px-4 py-3">Equipo</th>
              <th className="px-3 py-3 text-center" title="Partidos Jugados">PJ</th>
              <th className="px-3 py-3 text-center" title="Ganados">PG</th>
              <th className="px-3 py-3 text-center" title="Empatados">PE</th>
              <th className="px-3 py-3 text-center" title="Perdidos">PP</th>
              <th className="px-3 py-3 text-center" title="Goles a Favor">GF</th>
              <th className="px-3 py-3 text-center" title="Goles en Contra">GC</th>
              <th className="px-3 py-3 text-center" title="Diferencia de Goles">DG</th>
              <th className="px-4 py-3 text-center font-bold text-emerald-400">PTS</th>
              <th className="px-4 py-3 text-center hidden md:table-cell">Últimos 5</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={11} className="px-4 py-8 text-center text-slate-500">
                  No hay equipos registrados en este torneo todavía.
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const qualifies = qualifiersCount > 0 && row.position <= qualifiersCount;
                const isBestSecond = Boolean(!qualifies && bestSecondIds?.has(row.team_id));
                return (
                <tr
                  key={row.team_id}
                  className={`hover:bg-slate-800/40 transition-colors ${
                    qualifies
                      ? 'bg-emerald-500/5 border-l-2 border-l-emerald-500'
                      : isBestSecond
                      ? 'bg-sky-500/5 border-l-2 border-l-sky-400'
                      : ''
                  }`}
                >
                  <td className="px-4 py-3 text-center font-semibold">
                    {row.position === 1 ? (
                      <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-amber-500/20 text-amber-400 text-xs font-bold">
                        1
                      </span>
                    ) : row.position === 2 ? (
                      <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-400/20 text-slate-300 text-xs font-bold">
                        2
                      </span>
                    ) : row.position === 3 ? (
                      <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-orange-500/20 text-orange-400 text-xs font-bold">
                        3
                      </span>
                    ) : (
                      <span className="text-slate-400">{row.position}</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: row.color }}
                      />
                      <span className="font-medium text-slate-100">{row.team_name}</span>
                      <span className="short-name text-xs text-slate-500 font-mono">{row.short_name}</span>
                      {qualifies && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400">
                          Clasifica
                        </span>
                      )}
                      {isBestSecond && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-400">
                          Mejor 2°
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-center text-slate-300">{row.played}</td>
                  <td className="px-3 py-3 text-center text-emerald-400">{row.won}</td>
                  <td className="px-3 py-3 text-center text-slate-400">{row.drawn}</td>
                  <td className="px-3 py-3 text-center text-rose-400">{row.lost}</td>
                  <td className="px-3 py-3 text-center text-slate-300">{row.goals_for}</td>
                  <td className="px-3 py-3 text-center text-slate-300">{row.goals_against}</td>
                  <td
                    className={`px-3 py-3 text-center font-medium ${
                      row.goal_difference > 0
                        ? 'text-emerald-400'
                        : row.goal_difference < 0
                        ? 'text-rose-400'
                        : 'text-slate-400'
                    }`}
                  >
                    {row.goal_difference > 0 ? `+${row.goal_difference}` : row.goal_difference}
                  </td>
                  <td className="px-4 py-3 text-center font-bold text-base text-white">
                    {row.points}
                  </td>
                  <td className="px-4 py-3 hidden md:table-cell">
                    <div className="flex items-center justify-center gap-1">
                      {row.form.length === 0 ? (
                        <span className="text-xs text-slate-600">-</span>
                      ) : (
                        row.form.map((f, i) => (
                          <span
                            key={i}
                            className={`w-5 h-5 rounded text-[10px] font-bold flex items-center justify-center ${
                              f === 'W'
                                ? 'bg-emerald-500/20 text-emerald-400'
                                : f === 'D'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-rose-500/20 text-rose-400'
                            }`}
                          >
                            {f === 'W' ? 'G' : f === 'D' ? 'E' : 'P'}
                          </span>
                        ))
                      )}
                    </div>
                  </td>
                </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export const StandingsView: React.FC<StandingsViewProps> = ({
  tournament,
  standings,
  matches,
  teams,
  courts,
  onRefresh,
}) => {
  const [advancing, setAdvancing] = useState(false);
  const [generatingPlayoffs, setGeneratingPlayoffs] = useState(false);
  const [rollingBack, setRollingBack] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [roundModal, setRoundModal] = useState<'playoffs' | 'advance' | null>(null);

  const hasAnyScoresOrProgress = matches.some(
    (m) => m.home_score !== null || m.away_score !== null || m.status !== 'scheduled'
  );

  const qualifiersCount =
    tournament.format === 'groups_playoffs' ? tournament.qualifiers_per_group || 2 : 0;

  const groupKeys = Object.keys(standings.byGroup);
  const knockoutMatches = matches.filter((m) => KNOCKOUT_STAGES.includes(m.stage));
  const stagesPresent = KNOCKOUT_STAGES.filter((st) =>
    knockoutMatches.some((m) => m.stage === st)
  );

  // For 3 groups -> 3 group winners + 1 best runner-up -> Direct Semifinals
  const isThreeGroupsDirectSemis = groupKeys.length === 3 && tournament.format === 'groups_playoffs';
  const secondPlaceRanking: StandingRow[] = isThreeGroupsDirectSemis
    ? groupKeys
        .map((k) => standings.byGroup[k]?.[1])
        .filter((r): r is StandingRow => Boolean(r))
        .sort((a, b) => {
          if (b.points !== a.points) return b.points - a.points;
          if (b.goal_difference !== a.goal_difference)
            return b.goal_difference - a.goal_difference;
          if (b.goals_for !== a.goals_for) return b.goals_for - a.goals_for;
          if (b.won !== a.won) return b.won - a.won;
          return a.team_name.localeCompare(b.team_name);
        })
        .map((r, i) => ({ ...r, position: i + 1 }))
    : [];
  const bestSecondIds = new Set(secondPlaceRanking.slice(0, 1).map((r) => r.team_id));

  const latestStage = (['semifinal', 'quarterfinal', 'round_of_16'] as const).find((st) =>
    knockoutMatches.some((m) => m.stage === st)
  );

  const suggestion =
    roundModal === 'advance'
      ? suggestAfterRound(knockoutMatches.filter((m) => m.stage === latestStage))
      : { date: suggestNextRoundDate(matches), hour: 15 };

  const openRoundModal = (kind: 'playoffs' | 'advance') => {
    const pending = matches.filter((m) => !isKnockout(m) && m.status !== 'finished').length;
    if (
      kind === 'playoffs' &&
      pending > 0 &&
      !confirm(
        `Faltan ${pending} partido(s) por finalizar en la fase de grupos, así que los clasificados podrían cambiar. ¿Generar las llaves de todas formas?`
      )
    ) {
      return;
    }
    setError(null);
    setRoundModal(kind);
  };

  const handleAdvanceKnockout = async (date: string, hour: number, thirdPlace: boolean) => {
    setError(null);
    setAdvancing(true);
    try {
      const [y, mo, d] = date.split('-').map(Number);
      await api.advanceKnockout(tournament.id, {
        scheduledAt: new Date(y, mo - 1, d, hour).toISOString(),
        thirdPlace,
      });
      setRoundModal(null);
      toast('Siguiente ronda creada');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo avanzar la llave');
    } finally {
      setAdvancing(false);
    }
  };

  const handleGeneratePlayoffs = async (
    date: string,
    hour: number,
    customPairings?: CustomPlayoffPairing[]
  ) => {
    setError(null);
    setGeneratingPlayoffs(true);
    try {
      await api.generateFixture(tournament.id, {
        mode: 'playoffs_from_groups',
        qualifiersPerGroup: qualifiersCount || 2,
        playDates: [date],
        dayStartHour: hour,
        dayEndHour: Math.max(22, hour),
        nightStartHour: 18,
        clearExisting: true,
        customPairings,
      });
      setRoundModal(null);
      toast('Llaves generadas');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron generar los playoffs');
    } finally {
      setGeneratingPlayoffs(false);
    }
  };

  const handleRollbackKnockout = async () => {
    if (
      !confirm(
        '¿Regresar un paso atrás y deshacer la última ronda eliminatoria? Tus partidos y tabla de la fase de grupos NO se borrarán.'
      )
    ) {
      return;
    }
    setError(null);
    setRollingBack(true);
    try {
      await api.rollbackKnockout(tournament.id, false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo deshacer la ronda eliminatoria');
    } finally {
      setRollingBack(false);
    }
  };

  const handleResetScores = async () => {
    if (
      !confirm(
        '¿Reiniciar todos los marcadores de este torneo para dejar la Tabla de Posiciones en 0?\n\nTus equipos, grupos, canchas, pagos y horarios de la fase de grupos NO se borrarán. Los goleadores y tarjetas registrados sí se borrarán.'
      )
    ) {
      return;
    }
    setError(null);
    setResetting(true);
    try {
      await api.resetScores(tournament.id, true);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron reiniciar los marcadores');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-3xl font-display tracking-wider text-white">Tabla de Posiciones y Llaves</h2>
          <p className="text-sm text-slate-400">
            Sistema de puntos: Victoria {tournament.points_win} pts · Empate {tournament.points_draw} pts · Derrota {tournament.points_loss} pts
            {qualifiersCount > 0 &&
              (isThreeGroupsDirectSemis
                ? ' · Clasifican los 3 líderes de grupo + el Mejor 2° directo a Semifinales (partido único)'
                : ` · Clasifican los ${qualifiersCount} primeros de cada grupo a eliminación directa (partido único)`)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {standings.overall.length > 0 && (
            <>
              <button
                onClick={() => shareStandings(tournament, standings)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs sm:text-sm font-medium transition-colors cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                Compartir
              </button>
              <button
                onClick={() => downloadStandingsCsv(tournament, standings)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs sm:text-sm font-medium transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Excel (CSV)
              </button>
            </>
          )}
          {(hasAnyScoresOrProgress || stagesPresent.length > 0) && (
            <button
              onClick={handleResetScores}
              disabled={resetting}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-rose-500/20 border border-slate-700 hover:border-rose-500/40 text-slate-300 hover:text-rose-300 disabled:opacity-50 text-xs sm:text-sm font-medium transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              {resetting ? 'Reiniciando...' : 'Reiniciar Marcadores'}
            </button>
          )}
          {groupKeys.length > 0 && stagesPresent.length === 0 && (
            <button
              onClick={() => openRoundModal('playoffs')}
              disabled={generatingPlayoffs}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
            >
              <GitBranch className="w-4 h-4" />
              {generatingPlayoffs
                ? 'Generando llaves...'
                : isThreeGroupsDirectSemis
                ? 'Generar Semifinales (3 Líderes + Mejor 2°)'
                : `Generar Playoffs (Top ${qualifiersCount || 2} por grupo)`}
            </button>
          )}
        </div>
      </div>

      {error && !roundModal && (
        <div className="bg-rose-500/10 border border-rose-500/30 text-rose-300 px-4 py-3 rounded-lg text-sm">
          {error}
        </div>
      )}

      {/* Standings by Group or Overall */}
      {groupKeys.length > 0 ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {groupKeys.map((gName) => (
              <StandingsTable
                key={gName}
                title={gName}
                rows={standings.byGroup[gName]}
                qualifiersCount={isThreeGroupsDirectSemis ? 1 : qualifiersCount}
                bestSecondIds={bestSecondIds}
                compact
              />
            ))}
          </div>

          {isThreeGroupsDirectSemis && secondPlaceRanking.length > 0 && (
            <StandingsTable
              title="Ranking de Segundos Lugares (Clasifica el Mejor 2° a Semifinales)"
              rows={secondPlaceRanking}
              qualifiersCount={1}
            />
          )}
        </div>
      ) : (
        <StandingsTable
          title={`Clasificación General — ${tournament.name}`}
          rows={standings.overall}
        />
      )}

      {/* Knockout Bracket Section ("Camino a la Copa") */}
      {(stagesPresent.length > 0 ||
        tournament.format === 'groups_playoffs' ||
        tournament.format === 'knockout') && (
        <KnockoutBracket
          tournament={tournament}
          matches={matches}
          teams={teams}
          courts={courts}
          standings={standings}
          onGeneratePlayoffs={() => openRoundModal('playoffs')}
          onAdvanceKnockout={() => openRoundModal('advance')}
          onRollbackKnockout={handleRollbackKnockout}
          generatingPlayoffs={generatingPlayoffs}
          advancing={advancing}
          rollingBack={rollingBack}
        />
      )}

      {roundModal === 'playoffs' && (
        <PlayoffsBuilderModal
          tournament={tournament}
          teams={teams}
          standings={standings}
          defaultDate={suggestion.date}
          defaultHour={suggestion.hour}
          busy={generatingPlayoffs}
          error={error}
          onClose={() => {
            setRoundModal(null);
            setError(null);
          }}
          onConfirm={({ date, hour, customPairings }) =>
            handleGeneratePlayoffs(date, hour, customPairings)
          }
        />
      )}

      {roundModal === 'advance' && (
        <ScheduleRoundModal
          title="Crear siguiente ronda"
          defaultDate={suggestion.date}
          defaultHour={suggestion.hour}
          offerThirdPlace={latestStage === 'semifinal'}
          busy={advancing}
          error={error}
          onClose={() => {
            setRoundModal(null);
            setError(null);
          }}
          onConfirm={({ date, hour, thirdPlace }) =>
            handleAdvanceKnockout(date, hour, thirdPlace)
          }
        />
      )}
    </div>
  );
};
