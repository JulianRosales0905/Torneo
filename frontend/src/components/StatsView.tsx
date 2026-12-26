import React, { useMemo } from 'react';
import { BarChart3, Goal, ShieldCheck, Swords, Trophy } from 'lucide-react';
import { Match, MatchEvent, Team, Tournament } from '../types';
import { formatDateTime } from '../utils/formatters';

interface StatsViewProps {
  tournament: Tournament;
  matches: Match[];
  teams: Team[];
  events: MatchEvent[];
  eventsEnabled: boolean;
}

interface TeamStats {
  team: Team;
  played: number;
  scored: number;
  conceded: number;
  cleanSheets: number;
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
      <h3 className="px-5 py-4 border-b border-slate-800 font-bold text-white">{title}</h3>
      {children}
    </section>
  );
}

const Empty: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="p-6 text-sm text-slate-400 text-center">{children}</p>
);

export const StatsView: React.FC<StatsViewProps> = ({
  tournament,
  matches,
  teams,
  events,
  eventsEnabled,
}) => {
  const teamsMap = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);

  const stats = useMemo(() => {
    const played = matches.filter(
      (m) =>
        m.status === 'finished' &&
        m.home_score !== null &&
        m.away_score !== null &&
        m.home_team_id &&
        m.away_team_id
    );
    const byTeam = new Map<string, TeamStats>(
      teams.map((team) => [team.id, { team, played: 0, scored: 0, conceded: 0, cleanSheets: 0 }])
    );
    const add = (id: string, scored: number, conceded: number) => {
      const s = byTeam.get(id);
      if (!s) return;
      s.played += 1;
      s.scored += scored;
      s.conceded += conceded;
      if (conceded === 0) s.cleanSheets += 1;
    };
    let goals = 0;
    let biggest: Match | null = null;
    const margin = (m: Match) => Math.abs(m.home_score! - m.away_score!);
    for (const m of played) {
      goals += m.home_score! + m.away_score!;
      add(m.home_team_id!, m.home_score!, m.away_score!);
      add(m.away_team_id!, m.away_score!, m.home_score!);
      if (margin(m) > (biggest ? margin(biggest) : 0)) biggest = m;
    }
    const active = Array.from(byTeam.values()).filter((s) => s.played > 0);
    // Por promedio: los equipos pueden llevar distinta cantidad de partidos
    const attack = [...active].sort(
      (a, b) => b.scored / b.played - a.scored / a.played || b.scored - a.scored
    );
    const defense = [...active].sort(
      (a, b) =>
        a.conceded / a.played - b.conceded / b.played ||
        b.cleanSheets - a.cleanSheets ||
        b.played - a.played
    );
    return { played: played.length, goals, biggest: biggest as Match | null, attack, defense };
  }, [matches, teams]);

  const { scorers, cards } = useMemo(() => {
    interface Player {
      name: string;
      team: Team | undefined;
      goals: number;
      yellow: number;
      red: number;
    }
    const players = new Map<string, Player>();
    for (const e of events) {
      const key = `${e.team_id}|${e.player_name.trim().toLocaleLowerCase('es')}`;
      const p = players.get(key) || {
        name: e.player_name,
        team: teamsMap.get(e.team_id),
        goals: 0,
        yellow: 0,
        red: 0,
      };
      if (e.type === 'goal') p.goals += 1;
      if (e.type === 'yellow_card') p.yellow += 1;
      if (e.type === 'red_card') p.red += 1;
      players.set(key, p);
    }
    const all = Array.from(players.values());
    return {
      scorers: all
        .filter((p) => p.goals > 0)
        .sort((a, b) => b.goals - a.goals || a.name.localeCompare(b.name)),
      cards: all
        .filter((p) => p.yellow + p.red > 0)
        .sort((a, b) => b.red - a.red || b.yellow - a.yellow || a.name.localeCompare(b.name)),
    };
  }, [events, teamsMap]);

  const biggest = stats.biggest;
  const biggestHome = biggest ? teamsMap.get(biggest.home_team_id!) : null;
  const biggestAway = biggest ? teamsMap.get(biggest.away_team_id!) : null;
  const best = stats.attack[0];
  const wall = stats.defense[0];

  const tiles = [
    {
      label: 'Goles',
      icon: <Goal className="w-4 h-4 text-emerald-400" />,
      value: String(stats.goals),
      detail: stats.played
        ? `${(stats.goals / stats.played).toFixed(1)} por partido`
        : 'Sin partidos finalizados',
    },
    {
      label: 'Mejor ataque',
      icon: <Swords className="w-4 h-4 text-amber-400" />,
      value: best?.team.name || '—',
      detail: best ? `${(best.scored / best.played).toFixed(1)} goles por partido` : 'Sin datos',
    },
    {
      label: 'Mejor defensa',
      icon: <ShieldCheck className="w-4 h-4 text-sky-400" />,
      value: wall?.team.name || '—',
      detail: wall
        ? `${(wall.conceded / wall.played).toFixed(1)} recibidos por partido`
        : 'Sin datos',
    },
    {
      label: 'Mayor goleada',
      icon: <Trophy className="w-4 h-4 text-amber-400" />,
      value: biggest ? `${biggest.home_score} - ${biggest.away_score}` : '—',
      detail:
        biggest && biggestHome && biggestAway
          ? `${biggestHome.name} vs ${biggestAway.name} · ${formatDateTime(biggest.scheduled_at)}`
          : 'Sin datos',
    },
  ];

  const disabledNote = (
    <Empty>
      Para activar goleadores y tarjetas, ejecuta{' '}
      <strong>supabase/migration_events_penalties.sql</strong> en el SQL Editor de Supabase.
    </Empty>
  );

  const playerCell = (name: string, team: Team | undefined) => (
    <div className="flex items-center gap-2.5 min-w-0">
      <span
        className="w-3 h-3 rounded-full shrink-0"
        style={{ backgroundColor: team?.color || '#475569' }}
      />
      <div className="min-w-0">
        <p className="font-semibold text-slate-100 truncate">{name}</p>
        <p className="text-xs text-slate-400 truncate">{team?.name}</p>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-3xl font-display tracking-wider text-white flex items-center gap-2.5">
          <BarChart3 className="w-6 h-6 text-emerald-400" />
          Estadísticas
        </h2>
        <p className="text-sm text-slate-400">
          {tournament.name} · {stats.played}{' '}
          {stats.played === 1 ? 'partido finalizado' : 'partidos finalizados'}, todas las fases
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {tiles.map((t) => (
          <div key={t.label} className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between text-slate-400 text-xs font-semibold uppercase tracking-wider">
              {t.label}
              {t.icon}
            </div>
            <p className="text-2xl font-display tracking-wide text-white mt-2 truncate" title={t.value}>
              {t.value}
            </p>
            <p className="text-xs text-slate-400 mt-0.5">{t.detail}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <Panel title="Tabla de goleadores">
          {!eventsEnabled ? (
            disabledNote
          ) : scorers.length === 0 ? (
            <Empty>Agrega los goleadores de cada partido desde la pestaña Marcador.</Empty>
          ) : (
            <ol className="divide-y divide-slate-800/70">
              {scorers.slice(0, 15).map((p) => (
                <li
                  key={`${p.team?.id}-${p.name}`}
                  className="px-5 py-2.5 flex items-center gap-3 text-sm"
                >
                  {/* Los empatados comparten puesto */}
                  <span className="w-5 text-center font-bold text-slate-400 tabular-nums">
                    {scorers.findIndex((s) => s.goals === p.goals) + 1}
                  </span>
                  <div className="flex-1 min-w-0">{playerCell(p.name, p.team)}</div>
                  <span className="font-display text-2xl text-emerald-400 tabular-nums">
                    {p.goals}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Panel>

        <Panel title="Tarjetas">
          {!eventsEnabled ? (
            disabledNote
          ) : cards.length === 0 ? (
            <Empty>No hay tarjetas registradas.</Empty>
          ) : (
            <ul className="divide-y divide-slate-800/70">
              {cards.slice(0, 15).map((p) => (
                <li
                  key={`${p.team?.id}-${p.name}`}
                  className="px-5 py-2.5 flex items-center gap-4 text-sm"
                >
                  <div className="flex-1 min-w-0">{playerCell(p.name, p.team)}</div>
                  <span
                    className="inline-flex items-center gap-1.5 font-bold text-slate-200 tabular-nums"
                    aria-label={`${p.yellow} amarillas`}
                  >
                    <span className="w-2.5 h-3.5 rounded-[2px] bg-amber-400" /> {p.yellow}
                  </span>
                  <span
                    className="inline-flex items-center gap-1.5 font-bold text-slate-200 tabular-nums"
                    aria-label={`${p.red} rojas`}
                  >
                    <span className="w-2.5 h-3.5 rounded-[2px] bg-rose-600" /> {p.red}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="Rendimiento por equipo">
        {stats.attack.length === 0 ? (
          <Empty>Aparecerá cuando finalice el primer partido.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs uppercase text-slate-400 bg-slate-950/60">
                <tr>
                  <th className="px-5 py-3 text-left">Equipo</th>
                  <th className="px-3 py-3 text-center">PJ</th>
                  <th className="px-3 py-3 text-center">Goles / partido</th>
                  <th className="px-3 py-3 text-center">Recibidos / partido</th>
                  <th className="px-3 py-3 text-center">Vallas invictas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {stats.attack.map((s) => (
                  <tr key={s.team.id}>
                    <td className="px-5 py-3 font-medium text-slate-100">
                      <span
                        className="inline-block w-3 h-3 rounded-full mr-2.5 align-middle"
                        style={{ backgroundColor: s.team.color }}
                      />
                      {s.team.name}
                    </td>
                    <td className="px-3 py-3 text-center text-slate-300">{s.played}</td>
                    <td className="px-3 py-3 text-center text-slate-100 font-semibold">
                      {(s.scored / s.played).toFixed(1)}
                    </td>
                    <td className="px-3 py-3 text-center text-slate-300">
                      {(s.conceded / s.played).toFixed(1)}
                    </td>
                    <td className="px-3 py-3 text-center text-slate-300">{s.cleanSheets}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
};
