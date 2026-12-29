import { Court, CourtBlackout, CreateMatchInput, Match, MatchStage, StandingRow, Team, Tournament } from '../types';
import { findMatchingBlackout } from './conflictService';

export interface GenerateFixtureOptions {
  mode: 'league' | 'groups' | 'knockout' | 'playoffs_from_groups';
  doubleRoundRobin?: boolean;
  startDate?: string; // ISO string or YYYY-MM-DDTHH:mm (fallback if playDates not provided)
  playDates?: string[]; // Exact playable dates in YYYY-MM-DD format
  dayStartHour?: number; // Start of afternoon shift (default 14 -> 14:00)
  dayEndHour?: number; // End of night shift (default 22 -> 22:00)
  slotGapMinutes?: number; // extra break between matches on same court
  matchesPerDayPerCourt?: number;
  nightStartHour?: number; // hour (0-23) considered "night", default 18
  qualifiersPerGroup?: number; // for playoffs_from_groups (default 2)
  clearExisting?: boolean;
  customPairings?: Array<{
    home_team_id: string | null;
    away_team_id: string | null;
    stage: MatchStage;
    bracket_slot: number;
  }>;
}

/** La llave empieza como máximo en octavos: más de 16 equipos dejaría fuera a alguno. */
export class BracketTooLargeError extends Error {
  constructor() {
    super(
      'La llave admite como máximo 16 equipos. Usa fase de grupos primero o reduce los clasificados por grupo.'
    );
  }
}

interface RawPairing {
  home_team_id: string | null;
  away_team_id: string | null;
  stage: MatchStage;
  group_name: string | null;
  round_number: number;
  bracket_slot: number | null;
}

/**
 * Standard circle method (Berger tables) for round-robin pairings.
 */
function generateRoundRobinPairings(
  teamIds: string[],
  stage: MatchStage,
  groupName: string | null,
  doubleRoundRobin: boolean
): RawPairing[] {
  if (teamIds.length < 2) return [];

  const list: (string | null)[] = [...teamIds];
  if (list.length % 2 !== 0) {
    list.push(null); // Bye
  }

  const n = list.length;
  const totalRounds = n - 1;
  const half = n / 2;
  const pairings: RawPairing[] = [];

  for (let round = 0; round < totalRounds; round++) {
    for (let i = 0; i < half; i++) {
      const t1 = list[i];
      const t2 = list[n - 1 - i];
      if (!t1 || !t2) continue;

      const swap = round % 2 === 1 && i === 0;
      pairings.push({
        home_team_id: swap ? t2 : t1,
        away_team_id: swap ? t1 : t2,
        stage,
        group_name: groupName,
        round_number: round + 1,
        bracket_slot: null,
      });
    }

    // Rotate all except index 0
    const last = list.pop()!;
    list.splice(1, 0, last);
  }

  if (doubleRoundRobin) {
    const returnLeg = pairings.map((p) => ({
      ...p,
      home_team_id: p.away_team_id,
      away_team_id: p.home_team_id,
      round_number: p.round_number + totalRounds,
    }));
    pairings.push(...returnLeg);
  }

  return pairings;
}

function stageForKnockoutSize(size: number): MatchStage {
  if (size <= 2) return 'final';
  if (size <= 4) return 'semifinal';
  if (size <= 8) return 'quarterfinal';
  return 'round_of_16';
}

function generateKnockoutPairings(teamIds: string[], startingRound = 1): RawPairing[] {
  if (teamIds.length < 2) return [];

  // Power of two bracket size: 2, 4, 8, 16
  let bracketSize = 2;
  while (bracketSize < teamIds.length) {
    bracketSize *= 2;
  }

  const stage = stageForKnockoutSize(bracketSize);
  const seeded: (string | null)[] = [...teamIds.slice(0, bracketSize)];
  while (seeded.length < bracketSize) {
    seeded.push(null);
  }

  // Orden estándar de cabezas de serie (8 equipos: 1v8, 4v5, 2v7, 3v6), de modo que
  // los dos mejores solo puedan cruzarse en la final.
  let order = [0];
  while (order.length < bracketSize) {
    const size = order.length * 2;
    order = order.flatMap((s) => [s, size - 1 - s]);
  }

  const pairings: RawPairing[] = [];
  const numMatches = bracketSize / 2;

  for (let i = 0; i < numMatches; i++) {
    pairings.push({
      home_team_id: seeded[order[i * 2]],
      away_team_id: seeded[order[i * 2 + 1]],
      stage,
      group_name: null,
      round_number: startingRound,
      bracket_slot: i + 1,
    });
  }

  return pairings;
}

/**
 * Assigns dates, times and active courts automatically to generated pairings
 * while ensuring no court or team plays twice at the exact same slot.
 */
function assignScheduleAndCourts(
  tournament: Tournament,
  pairings: RawPairing[],
  teams: Team[],
  activeCourts: Court[],
  options: GenerateFixtureOptions,
  blackouts: CourtBlackout[] = [],
  occupied: Match[] = []
): CreateMatchInput[] {
  const duration = tournament.match_duration_minutes || 60;
  const gap = options.slotGapMinutes ?? 15;
  const stepMs = (duration + gap) * 60_000;
  const dayStartHour = options.dayStartHour ?? 15;
  const dayEndHour = options.dayEndHour ?? 22;
  const nightStartHour = options.nightStartHour ?? 18;

  // Build ordered list of playable calendar dates
  const explicitDates = (options.playDates || [])
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();

  const startBase = options.startDate ? new Date(options.startDate) : null;
  const hasValidStart = startBase !== null && !Number.isNaN(startBase.getTime());
  const hasScheduleConfig = explicitDates.length > 0 || hasValidStart;

  const teamsMap = new Map(teams.map((t) => [t.id, t]));

  const hhmmToMin = (hhmm: string): number => {
    const [h, m] = hhmm.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };

  const isSlotAllowedForTeam = (team: Team | undefined, dt: Date): boolean => {
    if (!team) return true;
    const slotMin = dt.getHours() * 60 + dt.getMinutes();
    const rules = Array.isArray(team.schedule_rules) ? team.schedule_rules : [];

    if (rules.length > 0) {
      const dayOfWeek = dt.getDay();
      const pad = (n: number) => String(n).padStart(2, '0');
      const dateStr = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;

      for (const rule of rules) {
        if (rule.specific_date && rule.specific_date !== dateStr) continue;
        if (!rule.specific_date && rule.day_of_week !== null && rule.day_of_week !== dayOfWeek) {
          continue;
        }
        const mode = rule.preference;
        const startMin = rule.time_limit ? hhmmToMin(rule.time_limit) : null;
        const endMin = rule.end_time ? hhmmToMin(rule.end_time) : null;

        if ((mode === 'night' || mode === 'from') && startMin !== null && slotMin < startMin) {
          return false;
        }
        if ((mode === 'afternoon' || mode === 'until') && startMin !== null && slotMin > startMin) {
          return false;
        }
        if (mode === 'between' && startMin !== null && endMin !== null) {
          if (slotMin < startMin || slotMin > endMin) return false;
        }
        if (mode === 'exact' && startMin !== null) {
          if (Math.abs(slotMin - startMin) > 15) return false;
        }
        if (mode === 'unavailable') {
          if (startMin === null || endMin === null) return false;
          const matchEndMin = slotMin + duration;
          if (slotMin < endMin && startMin < matchEndMin) return false;
        }
      }
      return true;
    }

    if (team.time_preference === 'any') return true;
    if (team.time_preference === 'night') {
      const minMin = team.time_limit ? hhmmToMin(team.time_limit) : nightStartHour * 60;
      return slotMin >= minMin;
    }
    if (team.time_preference === 'afternoon') {
      if (team.time_limit) {
        return slotMin <= hhmmToMin(team.time_limit);
      }
      return slotMin < nightStartHour * 60;
    }
    return true;
  };

  const hasConstraint = (p: RawPairing): boolean => {
    const h = p.home_team_id ? teamsMap.get(p.home_team_id) : undefined;
    const a = p.away_team_id ? teamsMap.get(p.away_team_id) : undefined;
    return Boolean(
      (h && (h.time_preference !== 'any' || (h.schedule_rules?.length || 0) > 0)) ||
        (a && (a.time_preference !== 'any' || (a.schedule_rules?.length || 0) > 0))
    );
  };

  const buildDaySlots = (year: number, monthIdx: number, dayNum: number): Date[] => {
    const slots: Date[] = [];
    const cursor = new Date(year, monthIdx, dayNum, dayStartHour, 0, 0, 0);
    const endLimit = new Date(year, monthIdx, dayNum, dayEndHour, 0, 0, 0).getTime();

    while (cursor.getTime() <= endLimit) {
      slots.push(new Date(cursor.getTime()));
      cursor.setTime(cursor.getTime() + stepMs);
    }
    return slots;
  };

  const getDateList = (): { y: number; m: number; d: number }[] => {
    if (explicitDates.length > 0) {
      return explicitDates.map((s) => {
        const [y, m, d] = s.split('-').map(Number);
        return { y, m: m - 1, d };
      });
    }
    if (hasValidStart && startBase) {
      return Array.from({ length: 60 }, (_, offset) => {
        const dt = new Date(startBase.getTime());
        dt.setDate(dt.getDate() + offset);
        return { y: dt.getFullYear(), m: dt.getMonth(), d: dt.getDate() };
      });
    }
    return [];
  };

  const playableDays = getDateList();

  const countAllowedSlotsForPairing = (p: RawPairing): number => {
    if (!hasScheduleConfig || playableDays.length === 0) return 999;
    const homeTeam = p.home_team_id ? teamsMap.get(p.home_team_id) : undefined;
    const awayTeam = p.away_team_id ? teamsMap.get(p.away_team_id) : undefined;
    let count = 0;
    for (const dayObj of playableDays) {
      const slots = buildDaySlots(dayObj.y, dayObj.m, dayObj.d);
      for (const dt of slots) {
        if (isSlotAllowedForTeam(homeTeam, dt) && isSlotAllowedForTeam(awayTeam, dt)) {
          count++;
        }
      }
    }
    return count;
  };

  // Classic CSP heuristic: schedule the MOST CONSTRAINED matches first
  // (e.g. Bravo Motos vs Yerba Brava which only fits on Sunday 3-4 PM),
  // then break ties by round_number so Fecha 1/2/3 stay well-ordered.
  const sorted = [...pairings].sort((a, b) => {
    const cA = hasConstraint(a) ? 0 : 1;
    const cB = hasConstraint(b) ? 0 : 1;
    if (cA !== cB) return cA - cB;
    if (cA === 0) {
      const slotsA = countAllowedSlotsForPairing(a);
      const slotsB = countAllowedSlotsForPairing(b);
      if (slotsA !== slotsB) return slotsA - slotsB;
    }
    return a.round_number - b.round_number;
  });

  const usedCourtSlots = new Set<string>();
  const usedTeamSlots = new Set<string>();
  const usedTeamDays = new Set<string>(); // prevents a team from playing twice on the same day when avoidable
  const matchesCountPerDay = new Array<number>(playableDays.length).fill(0);
  const targetPerDay =
    playableDays.length > 0 ? Math.ceil(sorted.length / playableDays.length) : sorted.length;
  let fallbackCourtIdx = 0;

  // Partidos que ya existen (otros torneos o fases que se conservan) y ocupan cancha/equipo
  const busy = occupied
    .filter((m) => m.scheduled_at && m.status !== 'postponed')
    .map((m) => {
      const start = new Date(m.scheduled_at!).getTime();
      return { m, start, end: start + Math.max(15, m.duration_minutes || 60) * 60_000 };
    });

  const clashesWithExisting = (p: RawPairing, courtId: string | null, dt: Date): boolean => {
    const start = dt.getTime();
    const end = start + duration * 60_000;
    return busy.some(
      (b) =>
        start < b.end &&
        b.start < end &&
        ((courtId !== null && b.m.court_id === courtId) ||
          [p.home_team_id, p.away_team_id].some(
            (id) => id !== null && (id === b.m.home_team_id || id === b.m.away_team_id)
          ))
    );
  };

  const findSlot = (
    p: RawPairing
  ): { courtId: string | null; scheduledAt: string | null } => {
    if (!hasScheduleConfig || playableDays.length === 0) {
      const courtId =
        activeCourts.length > 0
          ? activeCourts[fallbackCourtIdx++ % activeCourts.length].id
          : null;
      return { courtId, scheduledAt: null };
    }

    const homeTeam = p.home_team_id ? teamsMap.get(p.home_team_id) : undefined;
    const awayTeam = p.away_team_id ? teamsMap.get(p.away_team_id) : undefined;
    const courtsToTry: (Court | null)[] = activeCourts.length > 0 ? activeCourts : [null];

    // Map round_number -> preferred day index so Fecha 1 -> Day 0, Fecha 2 -> Day 1, Fecha 3 -> Day 2
    const preferredDayIdx = (Math.max(1, p.round_number) - 1) % playableDays.length;

    // Order candidate days: preferred day first (if under cap), then remaining days sorted by fewest matches
    const dayIndices = Array.from({ length: playableDays.length }, (_, i) => i).sort((a, b) => {
      const aPreferred = a === preferredDayIdx && matchesCountPerDay[a] < targetPerDay ? 0 : 1;
      const bPreferred = b === preferredDayIdx && matchesCountPerDay[b] < targetPerDay ? 0 : 1;
      if (aPreferred !== bPreferred) return aPreferred - bPreferred;
      return matchesCountPerDay[a] - matchesCountPerDay[b];
    });

    // Two passes:
    // Pass 0: avoid scheduling a team twice on the same day AND keep days balanced
    // Pass 1: relax same-day team constraint if strict availability rules require it
    for (let pass = 0; pass < 2; pass++) {
      for (const dayIdx of dayIndices) {
        if (pass === 0) {
          const homePlayedToday =
            p.home_team_id && usedTeamDays.has(`${p.home_team_id}|${dayIdx}`);
          const awayPlayedToday =
            p.away_team_id && usedTeamDays.has(`${p.away_team_id}|${dayIdx}`);
          if (homePlayedToday || awayPlayedToday) continue;
        }

        const dayObj = playableDays[dayIdx];
        const allDaySlots = buildDaySlots(dayObj.y, dayObj.m, dayObj.d);
        const candidateDates = allDaySlots.filter(
          (dt) => isSlotAllowedForTeam(homeTeam, dt) && isSlotAllowedForTeam(awayTeam, dt)
        );

        for (const dt of candidateDates) {
          const iso = dt.toISOString();
          const homeBusy = p.home_team_id && usedTeamSlots.has(`${p.home_team_id}|${iso}`);
          const awayBusy = p.away_team_id && usedTeamSlots.has(`${p.away_team_id}|${iso}`);
          if (homeBusy || awayBusy) continue;

          for (const court of courtsToTry) {
            const courtKey = `${court?.id || 'nocourt'}|${iso}`;
            if (usedCourtSlots.has(courtKey)) continue;
            if (findMatchingBlackout(court?.id || null, dt, duration, blackouts)) continue;
            if (clashesWithExisting(p, court?.id || null, dt)) continue;

            usedCourtSlots.add(courtKey);
            if (p.home_team_id) {
              usedTeamSlots.add(`${p.home_team_id}|${iso}`);
              usedTeamDays.add(`${p.home_team_id}|${dayIdx}`);
            }
            if (p.away_team_id) {
              usedTeamSlots.add(`${p.away_team_id}|${iso}`);
              usedTeamDays.add(`${p.away_team_id}|${dayIdx}`);
            }
            matchesCountPerDay[dayIdx] += 1;
            return { courtId: court?.id || null, scheduledAt: iso };
          }
        }
      }
    }

    // Fallback if all strict slots are full: pick least-loaded day
    const leastDayIdx = dayIndices[0] ?? 0;
    const fallbackDay = playableDays[leastDayIdx];
    const fallbackDt = new Date(fallbackDay.y, fallbackDay.m, fallbackDay.d, dayStartHour, 0, 0, 0);
    matchesCountPerDay[leastDayIdx] += 1;
    return { courtId: activeCourts[0]?.id || null, scheduledAt: fallbackDt.toISOString() };
  };

  return sorted.map((p) => {
    // Pase directo (sin rival): no se juega, así que no ocupa cancha ni horario
    const isBye = p.bracket_slot !== null && (!p.home_team_id || !p.away_team_id);
    const { courtId, scheduledAt } = isBye ? { courtId: null, scheduledAt: null } : findSlot(p);

    return {
      tournament_id: tournament.id,
      home_team_id: p.home_team_id,
      away_team_id: p.away_team_id,
      court_id: courtId,
      scheduled_at: scheduledAt,
      duration_minutes: duration,
      stage: p.stage,
      group_name: p.group_name,
      round_number: p.round_number,
      bracket_slot: p.bracket_slot,
      home_score: null,
      away_score: null,
      status: 'scheduled',
      notes: '',
    };
  });
}

export function buildFixtureMatches(
  tournament: Tournament,
  teams: Team[],
  courts: Court[],
  options: GenerateFixtureOptions,
  standingsByGroup?: Record<string, StandingRow[]>,
  blackouts: CourtBlackout[] = [],
  occupied: Match[] = []
): CreateMatchInput[] {
  const activeCourts = courts.filter((c) => c.is_active);
  let pairings: RawPairing[] = [];

  if (options.mode === 'league') {
    pairings = generateRoundRobinPairings(
      teams.map((t) => t.id),
      'league',
      null,
      Boolean(options.doubleRoundRobin)
    );
  } else if (options.mode === 'groups') {
    const groups = new Map<string, Team[]>();
    for (const team of teams) {
      const g = team.group_name?.trim() || 'Grupo A';
      const arr = groups.get(g) || [];
      arr.push(team);
      groups.set(g, arr);
    }

    for (const [groupName, groupTeams] of Array.from(groups.entries()).sort((a, b) =>
      a[0].localeCompare(b[0])
    )) {
      const gp = generateRoundRobinPairings(
        groupTeams.map((t) => t.id),
        'group',
        groupName,
        Boolean(options.doubleRoundRobin)
      );
      pairings.push(...gp);
    }
  } else if (options.mode === 'knockout') {
    pairings = generateKnockoutPairings(teams.map((t) => t.id), 1);
  } else if (options.mode === 'playoffs_from_groups') {
    if (options.customPairings && options.customPairings.length > 0) {
      pairings = options.customPairings.map((cp, idx) => ({
        home_team_id: cp.home_team_id || null,
        away_team_id: cp.away_team_id || null,
        stage: cp.stage,
        group_name: null,
        round_number: 1,
        bracket_slot: cp.bracket_slot || idx + 1,
      }));
    } else {
    const qualifiersPerGroup = Math.max(1, options.qualifiersPerGroup ?? 2);
    const groupNames = Object.keys(standingsByGroup || {}).sort();
    const qualifiedIds: string[] = [];

    if (groupNames.length === 4 && qualifiersPerGroup >= 4) {
      // 4 grupos donde clasifican TODOS (16 equipos -> Octavos de Final):
      // Lado izquierdo: Grupo A vs Grupo D (1°A vs 4°D, 2°A vs 3°D, 3°A vs 2°D, 4°A vs 1°D)
      // Lado derecho:   Grupo B vs Grupo C (1°B vs 4°C, 2°B vs 3°C, 3°B vs 2°C, 4°B vs 1°C)
      const row = (g: number, rank: number) => standingsByGroup![groupNames[g]]?.[rank];
      const crossings: [StandingRow | undefined, StandingRow | undefined][] = [
        // Grupo A (0) vs Grupo D (3)
        [row(0, 0), row(3, 3)],
        [row(0, 1), row(3, 2)],
        [row(0, 2), row(3, 1)],
        [row(0, 3), row(3, 0)],
        // Grupo B (1) vs Grupo C (2)
        [row(1, 0), row(2, 3)],
        [row(1, 1), row(2, 2)],
        [row(1, 2), row(2, 1)],
        [row(1, 3), row(2, 0)],
      ];
      crossings.forEach(([home, away], idx) => {
        if (!home && !away) return;
        pairings.push({
          home_team_id: home?.team_id || null,
          away_team_id: away?.team_id || null,
          stage: 'round_of_16',
          group_name: null,
          round_number: 1,
          bracket_slot: idx + 1,
        });
      });
    } else if ([2, 4, 8].includes(groupNames.length) && qualifiersPerGroup === 2) {
      // Cruce clásico: 1A-2B, 1C-2D... en un lado de la llave y 1B-2A, 1D-2C... en el
      // otro, para que dos equipos del mismo grupo solo se reencuentren en la final.
      const row = (g: number, rank: number) => standingsByGroup![groupNames[g]]?.[rank];
      const firstHalf = groupNames.map((_, g) => g).filter((g) => g % 2 === 0);
      const crossings = [
        ...firstHalf.map((g) => [row(g, 0), row(g + 1, 1)]),
        ...firstHalf.map((g) => [row(g + 1, 0), row(g, 1)]),
      ];
      crossings.forEach(([home, away], idx) => {
        if (!home && !away) return;
        pairings.push({
          home_team_id: home?.team_id || null,
          away_team_id: away?.team_id || null,
          stage: stageForKnockoutSize(groupNames.length * 2),
          group_name: null,
          round_number: 1,
          bracket_slot: idx + 1,
        });
      });
    } else if (groupNames.length === 3) {
      // 3 groups -> 3 group winners + 1 best runner-up = 4 teams -> Direct Semifinals
      const sortStanding = (a: StandingRow, b: StandingRow) => {
        if (b.points !== a.points) return b.points - a.points;
        if (b.goal_difference !== a.goal_difference) return b.goal_difference - a.goal_difference;
        if (b.goals_for !== a.goals_for) return b.goals_for - a.goals_for;
        if (b.won !== a.won) return b.won - a.won;
        return a.team_name.localeCompare(b.team_name);
      };

      const winners = groupNames
        .map((g) => standingsByGroup![g]?.[0])
        .filter((r): r is StandingRow => Boolean(r))
        .sort(sortStanding);

      const runnersUp = groupNames
        .map((g) => standingsByGroup![g]?.[1])
        .filter((r): r is StandingRow => Boolean(r))
        .sort(sortStanding);

      const first1 = winners[0] || null;
      const first2 = winners[1] || null;
      const first3 = winners[2] || null;
      const bestSecond = runnersUp[0] || null;

      // Avoid same-group rematch in Semifinal 1 (Mejor 1° vs Mejor 2°)
      let sf1: [StandingRow | null, StandingRow | null] = [first1, bestSecond];
      let sf2: [StandingRow | null, StandingRow | null] = [first2, first3];

      if (first1 && bestSecond && first1.group_name === bestSecond.group_name) {
        sf1 = [first2, bestSecond];
        sf2 = [first1, first3];
      }

      [sf1, sf2].forEach(([home, away], idx) => {
        if (home || away) {
          pairings.push({
            home_team_id: home?.team_id || null,
            away_team_id: away?.team_id || null,
            stage: 'semifinal',
            group_name: null,
            round_number: 1,
            bracket_slot: idx + 1,
          });
        }
      });
    } else {
      // Siembra por puesto: primero todos los líderes, luego los segundos, etc.
      for (let rank = 0; rank < qualifiersPerGroup; rank++) {
        for (const g of groupNames) {
          const r = standingsByGroup![g]?.[rank];
          if (r) qualifiedIds.push(r.team_id);
        }
      }
      pairings = generateKnockoutPairings(qualifiedIds, 1);

      // Evita que dos equipos del mismo grupo se crucen en la primera ronda
      const groupOf = new Map(teams.map((t) => [t.id, t.group_name]));
      const sameGroup = (h: string | null, a: string | null) =>
        Boolean(h && a && groupOf.get(h) === groupOf.get(a));
      for (const p of pairings) {
        if (!sameGroup(p.home_team_id, p.away_team_id)) continue;
        const other = pairings.find(
          (o) =>
            o !== p &&
            o.away_team_id &&
            !sameGroup(p.home_team_id, o.away_team_id) &&
            !sameGroup(o.home_team_id, p.away_team_id)
        );
        if (other) {
          [p.away_team_id, other.away_team_id] = [other.away_team_id, p.away_team_id];
        }
      }
    }
    }
  }

  if (pairings.some((p) => p.bracket_slot !== null) && pairings.length > 8) {
    throw new BracketTooLargeError();
  }

  return assignScheduleAndCourts(
    tournament,
    pairings,
    teams,
    activeCourts,
    options,
    blackouts,
    occupied
  );
}
