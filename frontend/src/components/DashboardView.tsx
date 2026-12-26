import React from 'react';
import { ArrowRight, Calendar, MapPin, Radio, Sparkles, Trophy, Users } from 'lucide-react';
import { Court, Match, StandingsResponse, Team, Tournament } from '../types';
import { formatDateTime, FORMAT_LABELS } from '../utils/formatters';
import { byDate, getWinnerSide } from '../utils/matches';

interface DashboardViewProps {
  tournament: Tournament;
  teams: Team[];
  courts: Court[];
  matches: Match[];
  standings: StandingsResponse;
  onNavigate: (tab: 'live' | 'standings' | 'matches' | 'courts' | 'teams') => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  tournament,
  teams,
  courts,
  matches,
  standings,
  onNavigate,
}) => {
  const teamsMap = new Map(teams.map((t) => [t.id, t]));
  const courtsMap = new Map(courts.map((c) => [c.id, c]));

  const finishedCount = matches.filter((m) => m.status === 'finished').length;
  const progressPct = matches.length > 0 ? Math.round((finishedCount / matches.length) * 100) : 0;
  const upcomingMatches = matches
    .filter((m) => m.status === 'scheduled')
    .sort(byDate)
    .slice(0, 5);
  const liveMatches = matches.filter((m) => m.status === 'in_progress');
  const isOverdue = (m: Match) =>
    m.scheduled_at !== null &&
    new Date(m.scheduled_at).getTime() + m.duration_minutes * 60_000 < Date.now();

  const finalMatch = matches.find((m) => m.stage === 'final');
  const finalWinner = finalMatch && getWinnerSide(finalMatch);
  const champion = finalWinner
    ? teamsMap.get(
        (finalWinner === 'home' ? finalMatch.home_team_id : finalMatch.away_team_id) || ''
      )
    : undefined;
  const topStandings = standings.overall.slice(0, 5);
  // Sin partidos jugados la tabla es solo orden alfabético: no hay líder todavía
  const leader = topStandings[0]?.played > 0 ? topStandings[0] : undefined;
  const activeCourts = courts.filter((c) => c.is_active).length;

  return (
    <div className="space-y-6">
      {/* Broadcast Hero Banner (UI UX Pro Max — Hero-Centric Vibrant Block) */}
      <div
        className="broadcast-hero rounded-2xl p-6 sm:p-8 border border-emerald-500/25 shadow-2xl relative overflow-hidden"
        style={{
          background:
            'linear-gradient(135deg, #064e3b 0%, #0f172a 58%, #1e1b4b 100%)',
        }}
      >
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wider bg-white/10 border border-white/15 text-emerald-200">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              {FORMAT_LABELS[tournament.format]}
            </div>
            <h2 className="text-4xl sm:text-5xl font-display tracking-wider text-white leading-none">
              {tournament.name}
            </h2>
            <p className="text-sm text-slate-200/90">
              {tournament.format === 'groups_playoffs'
                ? `${tournament.num_groups || 2} grupos × ${tournament.teams_per_group || 4} equipos · Clasifican Top ${tournament.qualifiers_per_group || 2} a eliminación directa (partido único)`
                : `Sistema de puntuación: ${tournament.points_win} pts victoria · ${tournament.points_draw} empate · ${tournament.points_loss} derrota`}
            </p>

            {/* Tournament Completion Bar */}
            <div className="pt-2 max-w-md space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-200">
                <span>Avance del torneo</span>
                <span className="font-bold tabular-nums">
                  {finishedCount} / {matches.length} partidos ({progressPct}%)
                </span>
              </div>
              <div className="h-2 rounded-full bg-black/35 overflow-hidden border border-white/10">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${progressPct}%`,
                    background: 'linear-gradient(90deg, #10b981 0%, #fbbf24 100%)',
                  }}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              onClick={() => onNavigate('matches')}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold shadow-lg shadow-emerald-950/40 transition-colors cursor-pointer"
            >
              <Calendar className="w-4 h-4" />
              Gestionar Partidos
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              onClick={() => onNavigate('standings')}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              <Trophy className="w-4 h-4 text-amber-300" />
              Ver Tabla y Llaves
            </button>
          </div>
        </div>
      </div>

      {/* En juego ahora */}
      {liveMatches.length > 0 && (
        <button
          onClick={() => onNavigate('live')}
          className="w-full text-left bg-amber-500/10 border border-amber-500/40 hover:border-amber-500/70 rounded-2xl p-4 sm:p-5 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2 text-sm font-bold text-amber-300">
            <Radio className="w-4 h-4" />
            En juego ahora
          </span>
          <span className="mt-3 grid grid-cols-1 lg:grid-cols-2 gap-2.5">
            {liveMatches.map((m) => (
              <span
                key={m.id}
                className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 bg-slate-900 rounded-xl px-4 py-3 text-sm font-semibold text-slate-100"
              >
                <span className="truncate text-right">
                  {teamsMap.get(m.home_team_id || '')?.name || 'Por definir'}
                </span>
                <span className="font-display text-2xl text-white tabular-nums">
                  {m.home_score ?? 0} - {m.away_score ?? 0}
                </span>
                <span className="truncate">
                  {teamsMap.get(m.away_team_id || '')?.name || 'Por definir'}
                </span>
              </span>
            ))}
          </span>
        </button>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          onClick={() => onNavigate('teams')}
          className="pro-card text-left bg-slate-900 border border-slate-800 hover:border-emerald-500/50 rounded-2xl p-4 sm:p-5 cursor-pointer"
        >
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold uppercase tracking-wider">
            <span>Equipos</span>
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 flex items-center justify-center">
              <Users className="w-4 h-4 text-emerald-400" />
            </div>
          </div>
          <p className="text-4xl font-display text-white mt-2 tabular-nums">{teams.length}</p>
        </button>

        <button
          onClick={() => onNavigate('matches')}
          className="pro-card text-left bg-slate-900 border border-slate-800 hover:border-sky-500/50 rounded-2xl p-4 sm:p-5 cursor-pointer"
        >
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold uppercase tracking-wider">
            <span>Partidos Jugados</span>
            <div className="w-8 h-8 rounded-lg bg-sky-500/15 flex items-center justify-center">
              <Calendar className="w-4 h-4 text-sky-400" />
            </div>
          </div>
          <p className="text-4xl font-display text-white mt-2 tabular-nums">
            {finishedCount}{' '}
            <span className="text-xl font-normal text-slate-500">/ {matches.length}</span>
          </p>
        </button>

        <button
          onClick={() => onNavigate('courts')}
          className="pro-card text-left bg-slate-900 border border-slate-800 hover:border-amber-500/50 rounded-2xl p-4 sm:p-5 cursor-pointer"
        >
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold uppercase tracking-wider">
            <span>Canchas Activas</span>
            <div className="w-8 h-8 rounded-lg bg-amber-500/15 flex items-center justify-center">
              <MapPin className="w-4 h-4 text-amber-400" />
            </div>
          </div>
          <p className="text-4xl font-display text-white mt-2 tabular-nums">
            {activeCourts}{' '}
            <span className="text-xl font-normal text-slate-500">/ {courts.length}</span>
          </p>
        </button>

        <button
          onClick={() => onNavigate('standings')}
          className="pro-card text-left bg-slate-900 border border-slate-800 hover:border-amber-400/50 rounded-2xl p-4 sm:p-5 cursor-pointer"
        >
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold uppercase tracking-wider">
            <span>{champion ? 'Campeón' : 'Líder Actual'}</span>
            <div className="w-8 h-8 rounded-lg bg-amber-500/15 flex items-center justify-center">
              <Trophy className="w-4 h-4 text-amber-400" />
            </div>
          </div>
          <p className="text-2xl font-display tracking-wide text-white mt-2 truncate">
            {champion?.name || leader?.team_name || 'Por definir'}
          </p>
          {!champion && leader && (
            <p className="text-xs font-semibold text-emerald-400 mt-0.5 tabular-nums">
              {leader.points} pts · DG {leader.goal_difference >= 0 ? '+' : ''}
              {leader.goal_difference}
            </p>
          )}
        </button>
      </div>

      {/* Two-column preview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top 5 Standings */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
            <h3 className="font-bold text-white flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-400" />
              Top 5 Posiciones
            </h3>
            <button
              onClick={() => onNavigate('standings')}
              className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer"
            >
              Ver tabla completa →
            </button>
          </div>
          <div className="divide-y divide-slate-800/70">
            {topStandings.length === 0 ? (
              <p className="p-6 text-sm text-slate-500 text-center">Sin equipos aún.</p>
            ) : (
              topStandings.map((r) => (
                <div
                  key={r.team_id}
                  className="px-5 py-3.5 flex items-center justify-between text-sm hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center shrink-0 ${
                        r.position === 1
                          ? 'bg-amber-500/20 text-amber-400'
                          : r.position === 2
                          ? 'bg-slate-400/20 text-slate-300'
                          : r.position === 3
                          ? 'bg-orange-500/20 text-orange-400'
                          : 'text-slate-400'
                      }`}
                    >
                      {r.position}
                    </span>
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: r.color }}
                    />
                    <span className="font-semibold text-slate-100 truncate">{r.team_name}</span>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-slate-400 tabular-nums shrink-0">
                    <span>{r.played} PJ</span>
                    <span>
                      DG {r.goal_difference >= 0 ? `+${r.goal_difference}` : r.goal_difference}
                    </span>
                    <span className="font-bold text-sm text-emerald-400 w-12 text-right">
                      {r.points} pts
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Upcoming Matches */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
            <h3 className="font-bold text-white flex items-center gap-2">
              <Calendar className="w-4 h-4 text-sky-400" />
              Próximos Partidos
            </h3>
            <button
              onClick={() => onNavigate('matches')}
              className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer"
            >
              Gestionar todos →
            </button>
          </div>
          <div className="divide-y divide-slate-800/70">
            {upcomingMatches.length === 0 ? (
              <p className="p-6 text-sm text-slate-500 text-center">
                No hay partidos pendientes programados.
              </p>
            ) : (
              upcomingMatches.map((m) => {
                const home = m.home_team_id ? teamsMap.get(m.home_team_id) : null;
                const away = m.away_team_id ? teamsMap.get(m.away_team_id) : null;
                const court = m.court_id ? courtsMap.get(m.court_id)?.name : 'Sin cancha';
                return (
                  <div
                    key={m.id}
                    className="px-5 py-3.5 space-y-1.5 hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                      {home && (
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: home.color }}
                        />
                      )}
                      <span>{home ? home.name : 'Por definir'}</span>
                      <span className="text-xs font-bold text-slate-500 px-1">VS</span>
                      {away && (
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: away.color }}
                        />
                      )}
                      <span>{away ? away.name : 'Por definir'}</span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-slate-400">
                      <span>{formatDateTime(m.scheduled_at)}</span>
                      <span>·</span>
                      <span>{court}</span>
                      {isOverdue(m) && (
                        <span className="ml-auto font-semibold text-amber-300">Falta resultado</span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
