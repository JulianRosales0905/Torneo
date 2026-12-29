import React from 'react';
import { ChevronRight, GitBranch, Trophy, Undo2 } from 'lucide-react';
import { Court, Match, MatchStage, StandingsResponse, Team, Tournament } from '../types';
import { formatDateTime } from '../utils/formatters';
import { formatPenalties, getWinnerSide } from '../utils/matches';

interface KnockoutBracketProps {
  tournament: Tournament;
  matches: Match[];
  teams: Team[];
  courts: Court[];
  standings: StandingsResponse;
  onGeneratePlayoffs?: () => void;
  onAdvanceKnockout?: () => void;
  onRollbackKnockout?: () => void;
  generatingPlayoffs?: boolean;
  advancing?: boolean;
  rollingBack?: boolean;
}

interface SlotNode {
  team: Team | null;
  placeholder: string;
  score: number | null;
  isWinner?: boolean;
  isEliminated?: boolean;
}

const KNOCKOUT_STAGES: MatchStage[] = ['round_of_16', 'quarterfinal', 'semifinal', 'final'];

function TeamShield({
  node,
  size = 'md',
}: {
  node: SlotNode;
  size?: 'sm' | 'md' | 'lg';
}) {
  const dims =
    size === 'lg'
      ? 'w-28 h-12 text-sm'
      : size === 'sm'
      ? 'w-20 h-9 text-xs'
      : 'w-24 h-10 text-xs';

  const hasTeam = Boolean(node.team);
  const clipPath = 'polygon(12% 0%, 88% 0%, 100% 50%, 88% 100%, 12% 100%, 0% 50%)';

  return (
    <div
      className={`flex flex-col items-center gap-1 select-none transition-opacity ${
        node.isEliminated ? 'opacity-45' : 'opacity-100'
      }`}
    >
      <div className="relative flex items-center justify-center">
        <div
          className={`${dims} flex items-center justify-center font-extrabold tracking-wider shadow-lg transition-transform hover:scale-105`}
          style={{
            clipPath,
            backgroundColor: hasTeam ? node.team!.color : '#f8fafc',
            color: hasTeam ? '#ffffff' : '#94a3b8',
            boxShadow: node.isWinner
              ? '0 0 0 2px #fbbf24, 0 8px 18px rgba(0,0,0,0.4)'
              : '0 6px 14px rgba(0,0,0,0.35)',
          }}
        >
          {hasTeam ? (
            <span className="drop-shadow-xs px-2 truncate">
              {node.team!.short_name || node.team!.name.slice(0, 3).toUpperCase()}
            </span>
          ) : (
            <span className="text-lg font-black text-slate-400">?</span>
          )}
        </div>

        {node.score !== null && (
          <span
            className="absolute -right-2 -top-2 w-6 h-6 rounded-full flex items-center justify-center text-xs font-black shadow-md border-2"
            style={{
              backgroundColor: node.isWinner ? '#10b981' : '#0f172a',
              borderColor: node.isWinner ? '#fbbf24' : '#334155',
              color: '#ffffff',
            }}
          >
            {node.score}
          </span>
        )}
      </div>

      <span
        className="text-[11px] font-bold uppercase tracking-wide text-center max-w-[108px] truncate"
        style={{ color: hasTeam ? '#f8fafc' : '#cbd5e1' }}
        title={hasTeam ? node.team!.name : node.placeholder}
      >
        {hasTeam ? node.team!.name : node.placeholder}
      </span>
    </div>
  );
}

function MatchPair({
  top,
  bottom,
  side,
  meta,
}: {
  top: SlotNode;
  bottom: SlotNode;
  side: 'left' | 'right';
  meta?: string;
}) {
  const isLeft = side === 'left';
  return (
    <div className="relative flex items-center">
      {!isLeft && (
        <div className="flex items-center mr-1">
          <div className="w-5 h-px bg-white/55" />
          <div className="w-3 h-24 border-l border-t border-b border-white/55 rounded-l-xs" />
        </div>
      )}

      <div className="flex flex-col items-center gap-4 py-1">
        <TeamShield node={top} />
        {meta && (
          <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-black/30 text-sky-200 whitespace-nowrap">
            {meta}
          </span>
        )}
        <TeamShield node={bottom} />
      </div>

      {isLeft && (
        <div className="flex items-center ml-1">
          <div className="w-3 h-24 border-r border-t border-b border-white/55 rounded-r-xs" />
          <div className="w-5 h-px bg-white/55" />
        </div>
      )}
    </div>
  );
}

function matchToNodes(
  m: Match | undefined,
  teamsMap: Map<string, Team>,
  fallbackHome: string,
  fallbackAway: string
): { home: SlotNode; away: SlotNode; winner: Team | null } {
  if (!m) {
    return {
      home: { team: null, placeholder: fallbackHome, score: null },
      away: { team: null, placeholder: fallbackAway, score: null },
      winner: null,
    };
  }

  const homeTeam = m.home_team_id ? teamsMap.get(m.home_team_id) || null : null;
  const awayTeam = m.away_team_id ? teamsMap.get(m.away_team_id) || null : null;

  // Sin rival en la llave = pase directo a la siguiente ronda
  const homeBye = Boolean(homeTeam && !awayTeam);
  const awayBye = Boolean(awayTeam && !homeTeam);
  const winnerSide = getWinnerSide(m);
  const homeWon = homeBye || winnerSide === 'home';
  const awayWon = awayBye || winnerSide === 'away';

  return {
    home: {
      team: homeTeam,
      placeholder: awayBye ? 'Pase directo' : fallbackHome,
      score: m.home_score,
      isWinner: homeWon,
      isEliminated: awayWon,
    },
    away: {
      team: awayTeam,
      placeholder: homeBye ? 'Pase directo' : fallbackAway,
      score: m.away_score,
      isWinner: awayWon,
      isEliminated: homeWon,
    },
    winner: homeWon ? homeTeam : awayWon ? awayTeam : null,
  };
}

export const KnockoutBracket: React.FC<KnockoutBracketProps> = ({
  tournament,
  matches,
  teams,
  courts,
  standings,
  onGeneratePlayoffs,
  onAdvanceKnockout,
  onRollbackKnockout,
  generatingPlayoffs = false,
  advancing = false,
  rollingBack = false,
}) => {
  const teamsMap = new Map(teams.map((t) => [t.id, t]));
  const courtsMap = new Map(courts.map((c) => [c.id, c]));

  const koMatches = matches.filter((m) => KNOCKOUT_STAGES.includes(m.stage));
  const byStage = (stage: MatchStage) =>
    koMatches
      .filter((m) => m.stage === stage)
      .sort((a, b) => (a.bracket_slot ?? 0) - (b.bracket_slot ?? 0));

  const r16 = byStage('round_of_16');
  const qf = byStage('quarterfinal');
  const sf = byStage('semifinal');
  const fin = byStage('final');

  const groupKeys = Object.keys(standings.byGroup)
    .filter((k) => k !== 'Sin Grupo')
    .sort();
  const hasRealKnockout = koMatches.length > 0;
  const hasFinal = fin.length > 0;

  // Determine bracket size: 4 (semis -> final), 8 (qf -> sf -> final), or 16 (r16 -> qf -> sf -> final)
  let bracketSize: 4 | 8 | 16 = 4;
  if (r16.length > 0) bracketSize = 16;
  else if (qf.length > 0) bracketSize = 8;
  else if (sf.length > 0) bracketSize = 4;
  else if (groupKeys.length > 0) {
    // 3 groups -> 3 winners + 1 best runner-up = 4 teams (Direct Semifinals)
    const projected =
      groupKeys.length === 3
        ? 4
        : groupKeys.length * (tournament.qualifiers_per_group || 2);
    bracketSize = projected > 8 ? 16 : projected > 4 ? 8 : 4;
  }

  const finalMatch = fin[0];
  const finalNodes = matchToNodes(finalMatch, teamsMap, 'Finalista 1', 'Finalista 2');
  const champion = finalNodes.winner;

  const thirdMatch = matches.find((m) => m.stage === 'third_place');
  const thirdNodes = matchToNodes(thirdMatch, teamsMap, 'Por definir', 'Por definir');

  const formatMeta = (m?: Match) => {
    const penalties = m && formatPenalties(m);
    if (penalties) return penalties;
    if (!m) return undefined;
    const parts: string[] = [];
    if (m.scheduled_at) parts.push(formatDateTime(m.scheduled_at));
    if (m.court_id && courtsMap.has(m.court_id)) parts.push(courtsMap.get(m.court_id)!.name);
    return parts.length > 0 ? parts.join(' · ') : undefined;
  };

  // Projected placeholders when playoffs haven't been generated yet (e.g. 1A vs 2B, 1B vs 2A)
  const getProjected = (groupIdx: number, rankIdx: number, fallback: string): SlotNode => {
    const gKey = groupKeys[groupIdx];
    if (!gKey) return { team: null, placeholder: fallback, score: null };
    const row = standings.byGroup[gKey]?.[rankIdx];
    const team = row ? teamsMap.get(row.team_id) || null : null;
    return {
      team,
      placeholder: `${rankIdx + 1}° ${gKey}`,
      score: null,
    };
  };

  // Build 8-team layout (2 QFs left, 2 QFs right)
  const qfNodes = Array.from({ length: 4 }, (_, i) =>
    matchToNodes(qf[i], teamsMap, `Clasificado ${i * 2 + 1}`, `Clasificado ${i * 2 + 2}`)
  );

  // Projected 3-group Direct Semifinals (3 winners + 1 best runner-up)
  const sortStandingRows = <
    T extends { points: number; goal_difference: number; goals_for: number; team_name: string }
  >(
    a: T,
    b: T
  ) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.goal_difference !== a.goal_difference) return b.goal_difference - a.goal_difference;
    if (b.goals_for !== a.goals_for) return b.goals_for - a.goals_for;
    return a.team_name.localeCompare(b.team_name);
  };

  let projectedSfLeft = {
    home: getProjected(0, 0, '1° Grupo A'),
    away: getProjected(1, 1, '2° Grupo B'),
    winner: null as Team | null,
  };
  let projectedSfRight = {
    home: getProjected(1, 0, '1° Grupo B'),
    away: getProjected(0, 1, '2° Grupo A'),
    winner: null as Team | null,
  };

  if (groupKeys.length === 3) {
    const winners = groupKeys
      .map((k) => standings.byGroup[k]?.[0])
      .filter((r): r is NonNullable<typeof r> => Boolean(r))
      .sort(sortStandingRows);
    const runnersUp = groupKeys
      .map((k) => standings.byGroup[k]?.[1])
      .filter((r): r is NonNullable<typeof r> => Boolean(r))
      .sort(sortStandingRows);

    const w1 = winners[0];
    const w2 = winners[1];
    const w3 = winners[2];
    const best2 = runnersUp[0];

    const toNode = (row: typeof w1 | undefined, label: string): SlotNode => ({
      team: row ? teamsMap.get(row.team_id) || null : null,
      placeholder: label,
      score: null,
    });

    const sameGroup = Boolean(w1 && best2 && w1.group_name === best2.group_name);
    projectedSfLeft = {
      home: toNode(sameGroup ? w2 : w1, sameGroup ? '2° Mejor 1°' : 'Mejor 1°'),
      away: toNode(best2, 'Mejor 2°'),
      winner: null,
    };
    projectedSfRight = {
      home: toNode(sameGroup ? w1 : w2, sameGroup ? 'Mejor 1°' : '2° Mejor 1°'),
      away: toNode(w3, '3° Mejor 1°'),
      winner: null,
    };
  }

  // Build 4-team layout (Left SF -> Final <- Right SF)
  const sfLeft =
    hasRealKnockout || bracketSize >= 8
      ? matchToNodes(
          sf[0],
          teamsMap,
          bracketSize >= 8 ? 'Ganador CF 1' : 'Mejor 1°',
          bracketSize >= 8 ? 'Ganador CF 2' : 'Mejor 2°'
        )
      : projectedSfLeft;

  const sfRight =
    hasRealKnockout || bracketSize >= 8
      ? matchToNodes(
          sf[1],
          teamsMap,
          bracketSize >= 8 ? 'Ganador CF 3' : '2° Mejor 1°',
          bracketSize >= 8 ? 'Ganador CF 4' : '3° Mejor 1°'
        )
      : projectedSfRight;

  // Build 16-team layout (4 R16 left: A vs D, 4 R16 right: B vs C)
  const projectedR16Pairs: [number, number, number, number, string, string][] = [
    // Grupo A (0) vs Grupo D (3)
    [0, 0, 3, 3, '1° Grupo A', '4° Grupo D'],
    [0, 1, 3, 2, '2° Grupo A', '3° Grupo D'],
    [0, 2, 3, 1, '3° Grupo A', '2° Grupo D'],
    [0, 3, 3, 0, '4° Grupo A', '1° Grupo D'],
    // Grupo B (1) vs Grupo C (2)
    [1, 0, 2, 3, '1° Grupo B', '4° Grupo C'],
    [1, 1, 2, 2, '2° Grupo B', '3° Grupo C'],
    [1, 2, 2, 1, '3° Grupo B', '2° Grupo C'],
    [1, 3, 2, 0, '4° Grupo B', '1° Grupo C'],
  ];

  const r16Nodes = Array.from({ length: 8 }, (_, i) => {
    if (!hasRealKnockout && groupKeys.length === 4 && bracketSize === 16) {
      const [gHome, rHome, gAway, rAway, fHome, fAway] = projectedR16Pairs[i];
      return {
        home: getProjected(gHome, rHome, fHome),
        away: getProjected(gAway, rAway, fAway),
        winner: null as Team | null,
      };
    }
    return matchToNodes(r16[i], teamsMap, `Eq. ${i * 2 + 1}`, `Eq. ${i * 2 + 2}`);
  });

  return (
    <div
      className="rounded-2xl overflow-hidden border border-sky-900/60 shadow-2xl"
      style={{
        background:
          'linear-gradient(180deg, #0b4f5c 0%, #0a3455 45%, #071e46 100%)',
      }}
    >
      {/* Top Broadcast Header */}
      <div className="px-6 py-5 border-b border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3
            className="text-xl sm:text-2xl font-black uppercase tracking-widest flex items-center gap-2.5"
            style={{ color: '#ffffff' }}
          >
            <Trophy className="w-6 h-6 text-amber-400" />
            Camino a la Copa
          </h3>
          <p className="text-xs mt-0.5" style={{ color: '#bae6fd' }}>
            {hasRealKnockout
              ? 'Eliminación directa a partido único · El que pierde queda eliminado'
              : 'Vista previa de los cruces según la tabla actual de grupos'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!hasRealKnockout && groupKeys.length > 0 && onGeneratePlayoffs && (
            <button
              onClick={onGeneratePlayoffs}
              disabled={generatingPlayoffs}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold uppercase tracking-wider shadow-lg cursor-pointer"
            >
              <GitBranch className="w-4 h-4" />
              {generatingPlayoffs ? 'Generando...' : 'Generar Playoffs'}
            </button>
          )}
          {hasRealKnockout && onRollbackKnockout && (
            <button
              onClick={onRollbackKnockout}
              disabled={rollingBack}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/25 hover:bg-white/10 disabled:opacity-50 text-xs font-bold uppercase tracking-wider shadow cursor-pointer"
              style={{ color: '#f8fafc' }}
            >
              <Undo2 className="w-4 h-4" />
              {rollingBack ? 'Regresando...' : 'Regresar atrás'}
            </button>
          )}
          {hasRealKnockout && !hasFinal && onAdvanceKnockout && (
            <button
              onClick={onAdvanceKnockout}
              disabled={advancing}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold uppercase tracking-wider shadow-lg cursor-pointer"
            >
              {advancing ? 'Avanzando...' : 'Avanzar a siguiente ronda'}
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Symmetrical Bracket Canvas */}
      <div className="p-4 sm:p-8 overflow-x-auto no-scrollbar">
        <div className="lg:hidden text-center text-[11px] text-sky-200/80 mb-3 font-medium">
          ← Desliza horizontalmente para ver toda la llave →
        </div>
        <div className="min-w-[680px] flex items-center justify-center gap-4">
          {/* ===== LEFT SIDE ===== */}
          {bracketSize === 16 && (
            <div className="flex flex-col justify-around gap-6">
              <div className="text-[10px] font-bold uppercase tracking-widest text-center text-sky-200/80">
                Octavos
              </div>
              {r16Nodes.slice(0, 4).map((n, idx) => (
                <MatchPair
                  key={`r16-l-${idx}`}
                  top={n.home}
                  bottom={n.away}
                  side="left"
                  meta={formatMeta(r16[idx])}
                />
              ))}
            </div>
          )}

          {bracketSize >= 8 && (
            <div className="flex flex-col justify-around gap-12">
              <div className="text-[10px] font-bold uppercase tracking-widest text-center text-sky-200/80">
                Cuartos
              </div>
              {qfNodes.slice(0, 2).map((n, idx) => (
                <MatchPair
                  key={`qf-l-${idx}`}
                  top={n.home}
                  bottom={n.away}
                  side="left"
                  meta={formatMeta(qf[idx])}
                />
              ))}
            </div>
          )}

          {/* Left Semifinal */}
          <div className="flex flex-col items-center gap-3">
            <div className="text-[10px] font-bold uppercase tracking-widest text-sky-200/80">
              Semifinal 1
            </div>
            <MatchPair
              top={sfLeft.home}
              bottom={sfLeft.away}
              side="left"
              meta={formatMeta(sf[0])}
            />
          </div>

          {/* ===== CENTER: FINAL & CHAMPION ===== */}
          <div className="flex flex-col items-center justify-center px-3 py-4 rounded-2xl bg-black/25 border border-white/15 min-w-[230px] gap-4">
            <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-widest text-amber-300">
              <Trophy className="w-4 h-4 text-amber-400" />
              Gran Final
            </div>

            <div className="flex items-center justify-center gap-3">
              <TeamShield
                node={
                  hasFinal
                    ? finalNodes.home
                    : {
                        team: sfLeft.winner,
                        placeholder: 'Ganador SF 1',
                        score: null,
                      }
                }
                size="md"
              />
              <span className="text-xs font-black text-amber-300">VS</span>
              <TeamShield
                node={
                  hasFinal
                    ? finalNodes.away
                    : {
                        team: sfRight.winner,
                        placeholder: 'Ganador SF 2',
                        score: null,
                      }
                }
                size="md"
              />
            </div>

            {formatMeta(finalMatch) && (
              <span className="text-[10px] font-medium px-2.5 py-0.5 rounded-full bg-white/10 text-sky-100">
                {formatMeta(finalMatch)}
              </span>
            )}

            {champion && (
              <div className="mt-1 px-4 py-2 rounded-xl bg-amber-400/20 border border-amber-400/50 text-center">
                <div className="text-[10px] font-bold uppercase tracking-widest text-amber-300">
                  Campeón
                </div>
                <div className="text-sm font-black" style={{ color: '#ffffff' }}>
                  {champion.name}
                </div>
              </div>
            )}

            {thirdMatch && (
              <div className="w-full pt-4 border-t border-white/15 flex flex-col items-center gap-2.5">
                <div
                  className="text-[10px] font-bold uppercase tracking-widest"
                  style={{ color: '#bae6fd' }}
                >
                  Tercer puesto
                </div>
                <div className="flex items-center justify-center gap-3">
                  <TeamShield node={thirdNodes.home} size="sm" />
                  <span className="text-xs font-black" style={{ color: '#bae6fd' }}>
                    VS
                  </span>
                  <TeamShield node={thirdNodes.away} size="sm" />
                </div>
                {formatMeta(thirdMatch) && (
                  <span className="text-[10px] font-medium" style={{ color: '#e0f2fe' }}>
                    {formatMeta(thirdMatch)}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Right Semifinal */}
          <div className="flex flex-col items-center gap-3">
            <div className="text-[10px] font-bold uppercase tracking-widest text-sky-200/80">
              Semifinal 2
            </div>
            <MatchPair
              top={sfRight.home}
              bottom={sfRight.away}
              side="right"
              meta={formatMeta(sf[1])}
            />
          </div>

          {/* ===== RIGHT SIDE ===== */}
          {bracketSize >= 8 && (
            <div className="flex flex-col justify-around gap-12">
              <div className="text-[10px] font-bold uppercase tracking-widest text-center text-sky-200/80">
                Cuartos
              </div>
              {qfNodes.slice(2, 4).map((n, idx) => (
                <MatchPair
                  key={`qf-r-${idx}`}
                  top={n.home}
                  bottom={n.away}
                  side="right"
                  meta={formatMeta(qf[idx + 2])}
                />
              ))}
            </div>
          )}

          {bracketSize === 16 && (
            <div className="flex flex-col justify-around gap-6">
              <div className="text-[10px] font-bold uppercase tracking-widest text-center text-sky-200/80">
                Octavos
              </div>
              {r16Nodes.slice(4, 8).map((n, idx) => (
                <MatchPair
                  key={`r16-r-${idx}`}
                  top={n.home}
                  bottom={n.away}
                  side="right"
                  meta={formatMeta(r16[idx + 4])}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Footer Banner */}
      <div className="px-6 py-3 border-t border-white/10 text-center">
        <span className="text-xs font-extrabold uppercase tracking-[0.25em] text-white/80">
          #{tournament.name.replace(/\s+/g, '')}
        </span>
      </div>
    </div>
  );
};
