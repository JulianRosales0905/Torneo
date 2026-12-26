import { Match, StandingRow, Team, Tournament } from '../types';

export interface StandingsResult {
  overall: StandingRow[];
  byGroup: Record<string, StandingRow[]>;
}

export function calculateStandings(
  tournament: Tournament,
  teams: Team[],
  matches: Match[]
): StandingsResult {
  const tableMap = new Map<string, StandingRow>();

  for (const team of teams) {
    tableMap.set(team.id, {
      position: 0,
      team_id: team.id,
      team_name: team.name,
      short_name: team.short_name || team.name.slice(0, 3).toUpperCase(),
      color: team.color,
      group_name: team.group_name,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      goals_for: 0,
      goals_against: 0,
      goal_difference: 0,
      points: 0,
      form: [],
    });
  }

  // Only count finished league/group matches, sorted chronologically for form
  const relevantMatches = matches
    .filter(
      (m) =>
        m.status === 'finished' &&
        (m.stage === 'league' || m.stage === 'group') &&
        m.home_team_id &&
        m.away_team_id &&
        m.home_score !== null &&
        m.away_score !== null
    )
    .sort((a, b) => {
      if (a.scheduled_at && b.scheduled_at) {
        return a.scheduled_at.localeCompare(b.scheduled_at);
      }
      return a.round_number - b.round_number;
    });

  for (const m of relevantMatches) {
    const home = tableMap.get(m.home_team_id!);
    const away = tableMap.get(m.away_team_id!);
    if (!home || !away) continue;

    const hs = m.home_score!;
    const as = m.away_score!;

    home.played += 1;
    away.played += 1;
    home.goals_for += hs;
    home.goals_against += as;
    away.goals_for += as;
    away.goals_against += hs;

    if (hs > as) {
      home.won += 1;
      home.points += tournament.points_win;
      home.form.push('W');
      away.lost += 1;
      away.points += tournament.points_loss;
      away.form.push('L');
    } else if (hs < as) {
      away.won += 1;
      away.points += tournament.points_win;
      away.form.push('W');
      home.lost += 1;
      home.points += tournament.points_loss;
      home.form.push('L');
    } else {
      home.drawn += 1;
      away.drawn += 1;
      home.points += tournament.points_draw;
      away.points += tournament.points_draw;
      home.form.push('D');
      away.form.push('D');
    }
  }

  for (const row of tableMap.values()) {
    row.goal_difference = row.goals_for - row.goals_against;
    row.form = row.form.slice(-5);
  }

  const sortRows = (rows: StandingRow[]): StandingRow[] => {
    const sorted = [...rows].sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.goal_difference !== a.goal_difference) return b.goal_difference - a.goal_difference;
      if (b.goals_for !== a.goals_for) return b.goals_for - a.goals_for;
      if (b.won !== a.won) return b.won - a.won;
      return a.team_name.localeCompare(b.team_name);
    });
    return sorted.map((row, idx) => ({ ...row, position: idx + 1 }));
  };

  const allRows = Array.from(tableMap.values());
  const overall = sortRows(allRows);

  const byGroup: Record<string, StandingRow[]> = {};
  const hasGroups = allRows.some((r) => Boolean(r.group_name));
  if (hasGroups) {
    const groupBuckets = new Map<string, StandingRow[]>();
    for (const row of allRows) {
      const key = row.group_name || 'Sin Grupo';
      const bucket = groupBuckets.get(key) || [];
      bucket.push(row);
      groupBuckets.set(key, bucket);
    }
    for (const key of Array.from(groupBuckets.keys()).sort()) {
      byGroup[key] = sortRows(groupBuckets.get(key)!);
    }
  }

  return { overall, byGroup };
}
